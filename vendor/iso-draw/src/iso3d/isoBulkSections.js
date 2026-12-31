import { pushIsoHistory } from './isoRouteModel.js';
import { applyNodeSupport } from './isoSupportModel.js';
import { applyManualSectionToSegment, catalogRowMatchesIsoType } from './isoCatalogBinding.js';
import { normalizeSchedule, parseNps, resolveCatalogPipe } from './solvers/engine/props/catalogBridge.js';
import { checkEffectiveWall } from './solvers/validation/preSolveChecks.js';

const positive = value => Number.isFinite(value) && value>0;
const number = field => Number(field?.value ?? field);
const matches = (entered, catalogued) => entered==null || Math.abs(entered-catalogued)<1e-6;
const goodRows = rows => rows.filter(row=>!row.catalogIdentityConflict && row.id);
const odOf = piece => piece.meta?.pipe?.od_mm ?? piece.meta?.od_mm ?? piece.diameter ?? null;
const wallOf = piece => piece.meta?.pipe?.wall_mm ?? piece.meta?.wall_mm ?? piece.thickness ?? null;

function matchPipe(piece, pipeRows) {
  const m=piece.meta??{}, nps=parseNps(m.nps ?? m.sizeNps), od=odOf(piece), wall=wallOf(piece);
  const schedule=normalizeSchedule(m.schedule);
  if (!schedule || (!positive(nps) && !positive(od))) return null;
  const candidates=pipeRows.filter(row=>catalogRowMatchesIsoType('PIPE',row) &&
    normalizeSchedule(row.schedule)===schedule && (nps==null || parseNps(row.nps)===nps) &&
    matches(od,number(row.odMm??row.dimensions?.odMm)) && matches(wall,number(row.wallMm??row.dimensions?.wallMm)));
  const sizes=[...new Set(candidates.map(row=>parseNps(row.nps)))];
  if (sizes.length!==1) return null;
  const section=resolveCatalogPipe(sizes[0],schedule,{pipeRows:candidates});
  return section.missing ? null : section;
}

function matchReducer(piece, reducerRows, pipeRows) {
  const m=piece.meta??{}, basis=m.catalogFittingBasis??{};
  const [run,end]=String(m.nps??'').split(/[x×]/i);
  const large=parseNps(m.largeNps??basis.runNps??run), small=parseNps(m.smallNps??m.outletNps??basis.branchNps??end);
  const schedule=normalizeSchedule(m.schedule), outlet=normalizeSchedule(m.outletSchedule??m.smallSchedule??m.schedule);
  const subtype=String(m.subtype??m.reducerType??'').trim().toUpperCase();
  const sourceRow=reducerRows.find(row=>row.id===m.catalogRowId);
  const matchesDeclared = row => {
    if (normalizeSchedule(row.largeSchedule??row.schedule)!==schedule && schedule) return false;
    if (normalizeSchedule(row.smallSchedule)!==outlet && outlet) return false;
    return (large==null || parseNps(row.largeNps)===large) && (small==null || parseNps(row.smallNps)===small) &&
      (!subtype || String(row.reducerType??row.subtype).toUpperCase()===subtype);
  };
  const candidates=sourceRow ? [sourceRow].filter(matchesDeclared)
    : large && small && schedule && outlet ? reducerRows.filter(matchesDeclared) : [];
  if (!candidates.length) return null;
  const row=candidates[0];
  const endPipe=resolveCatalogPipe(row.smallNps,row.smallSchedule,{pipeRows});
  const runPipe=resolveCatalogPipe(row.largeNps,row.largeSchedule,{pipeRows});
  if (endPipe.missing || runPipe.missing || !matches(odOf(piece),runPipe.odMm) ||
    !matches(wallOf(piece),runPipe.wallMm) || !matches(m.outletOdMm,endPipe.odMm) ||
    !matches(m.outletWallMm,endPipe.wallMm)) return null;
  return {endPipe,row};
}

export function isoBulkSpringNodes(doc) {
  return doc.nodes.filter(node=>node.meta?.unresolvedSourceSpring?.direction==='Z' && !(node.meta.springs?.z>0));
}

export function planIsoBulkSections(doc, request, catalog) {
  const pipeRows=goodRows(catalog.pipeRows??[]), reducerRows=goodRows(catalog.reducerRows??[]);
  const rows=[], skipped=[], owners=new Map(), updates=new Map();
  for (const piece of doc.segments) {
    const owner=piece.meta?.sourceComponentId ?? piece.id;
    if (!owners.has(owner)) owners.set(owner,[]);
    owners.get(owner).push(piece);
  }
  for (const pieces of owners.values()) {
    const pipe = request.pipe && pieces.some(p=>p.type==='PIPE' && (odOf(p)==null || wallOf(p)==null));
    const reducer = request.reducer && pieces.some(p=>p.type==='REDUCER' && (p.meta?.outletOdMm==null || p.meta?.outletWallMm==null));
    if (!pipe && !reducer) continue;
    const skip=detail=>skipped.push(...pieces.map(({id})=>({id,detail})));
    if (pieces.some(p=>p.meta?.manualLock || p.meta?.rigid || p.meta?.arc || p.type!==(pipe?'PIPE':'REDUCER'))) {
      skip('Locked or incompatible members on this source piece.');
      continue;
    }
    if (pipe) {
      const sections=pieces.map(piece=>matchPipe(piece,pipeRows)), section=sections[0];
      if (!section || sections.some(s=>!s || s.odMm!==section.odMm || s.wallMm!==section.wallMm || s.schedule!==section.schedule)) {
        skip('No consistent exact PipeSpec match for the declared section.');
        continue;
      }
      const {odMm,wallMm,schedule}=section;
      if (pieces.some(p=>checkEffectiveWall({odMm,wallMm,corrosionMm:p.meta?.corrosionMm,millTolerancePct:p.meta?.millTolerance}).length)) {
        skip('The matched section would have an invalid effective wall.');
        continue;
      }
      for (const piece of pieces) {
        if (odOf(piece)!=null && wallOf(piece)!=null) continue;
        const plan=applyManualSectionToSegment({segments:[piece],nodes:[]},piece.id,{odMm,wallMm,schedule},{cascade:false});
        if (!plan.ok) { skipped.push({id:piece.id,detail:plan.error}); continue; }
        updates.set(piece.id,plan.doc.segments[0]);
        rows.push({id:piece.id,detail:odMm+' × '+wallMm+' mm · '+(section.sourceId??section.candidateIds.join(', '))});
      }
      continue;
    }
    const [piece]=pieces, match=pieces.length===1 && matchReducer(piece,reducerRows,pipeRows);
    if (!match) { skip('Exact reducer inlet and outlet sizes and schedules are required.'); continue; }
    const {odMm,wallMm}=match.endPipe;
    updates.set(piece.id,{...piece,meta:{...piece.meta,outletOdMm:piece.meta?.outletOdMm??odMm,outletWallMm:piece.meta?.outletWallMm??wallMm}});
    rows.push({id:piece.id,detail:'Reducer outlet '+odMm+' × '+wallMm+' mm · '+match.row.id});
  }
  let current={...doc,segments:doc.segments.map(piece=>updates.get(piece.id)??piece)};
  const stiffness=Number(request.springStiffness);
  for (const node of isoBulkSpringNodes(doc).filter(node=>request.springIds?.includes(node.id))) {
    const source=node.meta.unresolvedSourceSpring.id;
    const supportLabel=doc.sourceMap?.graph.supports.find(item=>item.id===source)?.componentId??source.replace(/:SUPPORT$/,'');
    const result=positive(stiffness) && applyNodeSupport(current,node.id,{preset:'SPRING',stiffnessNPerMm:stiffness,supportLabel});
    if (!result?.ok) { skipped.push({id:source,detail:result?.error??'Enter verified positive spring stiffness (N/mm).'}); continue; }
    current=result.doc;
    rows.push({id:source,detail:node.id+' · spring '+stiffness+' N/mm'});
  }
  if (!rows.length) return {error:'No selected sections or springs can be filled with these inputs.',rows,skipped};
  return {doc:{...current,history:pushIsoHistory(doc).history},rows,skipped};
}
