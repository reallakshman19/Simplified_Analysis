import {physicalRackRoute,rackPhysicalLineSettings} from './physicalRoute.js';
import {summarizeRackResults} from '../frame/resultMeaning.js';
import {supportExtrema} from '../frame/supportExtrema.js';
import {rackScheduleRows} from '../frame/staticResults.js';
import {rackBaseSettings,selectRackLineCase,rackLineCaseSpec} from './caseSelection.js';
import {mergeRackBoundary} from './supportOwnership.js';
import {solveRackCaseSet,transferRackReactions} from './rackCases.js';
import { clearanceModel,minimumClearance,rackEnvelopeWidth } from './clearance.js';
import { MM_PER_FT, UNIT_CONTRACTS } from '../units.js';
import { projectRackLineToCanonical } from '../adapters/rackToCanonical.js';
import {solveCommonStatic,isPhysicalMethod} from '../flexibility/staticDispatch.js';
import { solvePipeRackKernel } from './loopOrder.js';
import { solveRackLayoutKernel } from './rackLayout.js';

export function buildRackProjectGeometry(project = {}, assets = {}) {
  const lines = project.lines || [];
  const g = project.globalSettings || {};
  const ss = project.structuralSettings || {};
  const bays = Array.isArray(g.bays) && g.bays.length
    ? g.bays
    : [{ id: 'B1', spanFt: g.anchorDistanceFt ?? 200, centerFraction: 0.5 }];

  if (!lines.length || bays.some((b) => !(Number(b.spanFt) > 0))) {
    return {lines,g,ss,bayResults:[],geometries:{},warnings:['Rack needs >=1 line and positive bay spans.'],invalid:true};
  }

  const maxSpan = Math.max(...bays.map((b) => Number(b.spanFt)));
  const layout = solveRackLayoutKernel(lines, { ...g, anchorDistanceFt: maxSpan }, ss, assets);
  const warnings = [...(layout.diagnostics || []).map((d) => d.message)];
  const clearance = Number(ss.rackSpacingMargin ?? 75);
  const bayResults = [];
  const geometries = {};
  const actual=new Set();
  for(const line of lines){
    const route=physicalRackRoute(line);if(!route)continue;actual.add(line.id);
    if(route.error){warnings.push(line.id+': '+route.error);continue;}
    geometries[line.id]=route.geometry;
    warnings.push(line.id+': actual physical route used once in global coordinates; bay layout remains schematic.',...route.warnings.map(w=>line.id+': '+w));
  }
  const schematic=lines.filter(l=>!actual.has(l.id));

  let startMm = 0;
  for (const bay of bays) {
    const baySpanFt = Number(bay.spanFt);
    const loopRes = schematic.length?solvePipeRackKernel(schematic, { ...g, anchorDistanceFt: baySpanFt }, g.methodology ?? 'GUIDED_CANTILEVER', {}, assets):{lines:[],diagnostics:[],sortedLineIds:[]};
    warnings.push(...(loopRes.diagnostics??[]).map(d=>d.message));
    const bayLines = [];
    for (const item of loopRes.lines) {
      const pos = layout.layout.find((p) => p.id === item.id && !p.isFutureSlot);
      if (!pos){warnings.push(item.id+' / '+bay.id+': no rack position; bay geometry unavailable.');continue;}
      if(!Number.isFinite(item.dimensions.H_ft)||!Number.isFinite(item.dimensions.W_ft)){warnings.push(item.id+' / '+bay.id+': loop geometry unresolved; enter explicit height (zero for straight run) and width.');continue;}
      const wMm = item.dimensions.W_ft * MM_PER_FT;
      const hMm = item.dimensions.H_ft * MM_PER_FT;
      const geom = projectRackLineToCanonical(item, {
        bay: { ...bay, spanFt: baySpanFt, startMm },
        x_mm: pos.x_mm, y_mm: pos.y_mm, widthMm: wMm, heightMm: hMm,
        globalSettings: g, assets,
      });
      if (!geom){warnings.push(item.id+' / '+bay.id+': pipe section unavailable; bay geometry not generated.');continue;}
      warnings.push(...(geom.warnings??[]).map(w=>item.id+' / '+bay.id+': '+w));
      bayLines.push({ id: item.id, bayId: bay.id, tier: pos.tier, widthMm: wMm, heightMm: hMm, baselineMm: pos.x_mm, elevationMm: pos.y_mm, requiredLengthFt: item.dimensions.L_req_ft });
      const target = geometries[item.id] ??= { unit: 'mm', nodes: [], segments: [],warnings:[] };target.warnings.push(...(geom.warnings??[]));
      const existingEnd = target.nodes.at(-1);
      if (!existingEnd) {
        target.nodes.push(...geom.nodes);
        target.segments.push(...geom.segments);
      } else {
        const first=geom.nodes[0],gap=Math.hypot(first.x-existingEnd.x,first.y-existingEnd.y,first.z-existingEnd.z);
        if(gap>1e-6){warnings.push(item.id+' / '+bay.id+': noncontiguous bay; kept as separate anchored span, no fabricated connecting member.');target.nodes.push(...geom.nodes);target.segments.push(...geom.segments);target.discontinuous=true;}
        else{const merged=mergeRackBoundary(existingEnd,first);target.nodes[target.nodes.length-1]=merged.node;target.warnings.push(...merged.warnings);warnings.push(...merged.warnings.map(w=>item.id+': '+w));target.nodes.push(...geom.nodes.slice(1));target.segments.push({ ...geom.segments[0], startNodeId: existingEnd.id }, ...geom.segments.slice(1));}
      }
    }
    bayResults.push({ id: bay.id, spanFt: baySpanFt, startMm, endMm: startMm + baySpanFt * MM_PER_FT, lines: bayLines, sortedLineIds: loopRes.sortedLineIds });
    startMm += baySpanFt * MM_PER_FT;
  }

  return {lines,g,ss,layout,warnings,clearance,bayResults,geometries,actualLineIds:[...actual]};
}

// Single source resolver used by both linked workspaces, including selected-line fallback.
export function resolveRackLineInput(project={},assets={},caseId='BASE'){
 const line=project.lines?.find(l=>l.id===project.selectedLineId)??project.lines?.[0],id=line?.id;
 const built=buildRackProjectGeometry(project,assets),geometry=built.geometries[id]??null,selected=selectRackLineCase(project,id,caseId,assets),spec=rackLineCaseSpec(project,id,geometry,assets);
 return {id,geometry,settings:selected.settings,caseId:selected.caseId,definition:selected.definition,spec,warnings:[...new Set([...built.warnings,...selected.warnings,...spec.warnings])],error:geometry?null:built.warnings.join(' ')||'Selected rack line unavailable.'};
}
export function solveRackProjectKernel(project={},assets={}){
  const {lines,g,ss,layout,warnings,clearance,bayResults,geometries,invalid,actualLineIds=[]}=buildRackProjectGeometry(project,assets);
  if(invalid)return {methodId:'RACK_MULTI_BAY_SPATIAL_PROJECT',status:'UNDEFINED',warnings,results:{bayResults:[],frameResults:{},supportGroups:{},clearancePairs:[]}};
  const baseSettings=rackBaseSettings(g,assets);
  const caseSet=(actualLineIds.length||g.rackCases?.length||g.rackRanges?.length||g.rackNozzlesJson||g.nozzleDefinitions?.length||baseSettings.nozzleDefinitions?.length)?solveRackCaseSet(geometries,{...baseSettings,nozzleDefinitions:baseSettings.nozzleDefinitions??g.nozzleDefinitions},g.rackCases??[],{clearanceSubdivisions:g.clearanceSubdivisions??8,ranges:g.rackRanges??[],nozzlesJson:g.rackNozzlesJson,project,assets,expectedLineIds:lines.map(l=>l.id)}):null;
  const frameResults = {},coldFrameResults={},failedLines=[];
  const supportGroups = {};
  for (const [id, model] of Object.entries(geometries)) {
    const settings=rackPhysicalLineSettings(lines.find(l=>l.id===id),baseSettings);
    let res;try{const base=caseSet?.lineCalculations?.[id]?.results?.cases?.BASE;res=base?base.frame:solveCommonStatic(model,settings);if(!res?.results?.nodeResults)throw Error(res?.warnings?.join('; ')||base?.warnings?.join('; ')||'Base static solution unavailable.');}catch(e){failedLines.push(id);warnings.push(id+': '+e.message);continue;}
    if(g.compareColdState===true){try{coldFrameResults[id]=solveCommonStatic(model,{...settings,thermalEnabled:false});}catch(e){warnings.push(id+' cold: '+e.message);}}
    frameResults[id] = res;
    warnings.push(...(res.warnings ?? []).map(message => `${id}: ${message}`));
    transferRackReactions(model,res,id,supportGroups);
     if(actualLineIds.includes(id))for(const n of model.nodes??[]){const f=res.results.nodeResults?.[n.id]?.reaction;if(!n.meta?.rackGroup&&f?.some(v=>Math.abs(v)>1e-6))warnings.push(id+' / '+n.id+': reaction belongs to an unmapped physical support; not assigned to a rack bent.');}
  }

  const clearancePairs=[],ids=Object.keys(geometries),samples=g.clearanceSubdivisions??8;
  if(!Number.isInteger(samples)||samples<1||samples>64)throw Error('Clearance subdivisions must be 1–64.');
  const models=Object.fromEntries(ids.map(id=>[id,{static:clearanceModel(geometries[id],null,samples,frameResults[id]?.results?.clearanceBasis),operating:(frameResults[id]?.status==='CALCULATED'||frameResults[id]?.methodId==='PHYSICAL_FORCE_FLEXIBILITY_3D'&&frameResults[id]?.results?.nodeResults)?clearanceModel(geometries[id],frameResults[id],samples):null,cold:(coldFrameResults[id]?.status==='CALCULATED'||coldFrameResults[id]?.methodId==='PHYSICAL_FORCE_FLEXIBILITY_3D'&&coldFrameResults[id]?.results?.nodeResults)?clearanceModel(geometries[id],coldFrameResults[id],samples):null}]));
  for(const [id,m] of Object.entries(models))for(const v of Object.values(m))if(v)warnings.push(...v.warnings.map(w=>id+': '+w));
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
    const a=ids[i],b=ids[j],states={};
    for(const key of ['static','operating','cold'])if(models[a][key]&&models[b][key])states[key]=minimumClearance(models[a][key],models[b][key]);
    const valid=Object.entries(states).filter(([,v])=>v&&Number.isFinite(v.clearanceMm));
    const governing=valid.reduce((best,x)=>!best||x[1].clearanceMm<best[1].clearanceMm?x:best,null);
    const min=governing?.[1].clearanceMm??null;
    clearancePairs.push({a,b,minimumClearanceMm:min,criticalSegments:governing?.[1].criticalSegments??null,governingState:governing?.[0]??null,states,requestedClearanceMm:clearance,basis:isPhysicalMethod(baseSettings)?'PHYSICAL_ARC_AND_SAMPLED_INTEGRATED_CENTERLINE':'PHYSICAL_ARC_CAPSULE_AND_SAMPLED_SOLVED_MESH_ENVELOPES'});
    if(min!==null&&min<clearance)warnings.push(a+'/'+b+': '+governing[0]+' clearance '+min.toFixed(1)+' mm < '+clearance+' mm.');
    if(!states.operating)warnings.push(a+'/'+b+': operating displacement clearance unavailable.');
  }
  const envelope=rackEnvelopeWidth(layout.layout,ss);
  if(envelope.requiredCenteredWidthMm>layout.width_mm+1e-6)warnings.push('Conservative centered flange/insulation envelope requires '+envelope.requiredCenteredWidthMm.toFixed(1)+' mm versus legacy width '+layout.width_mm.toFixed(1)+' mm.');
  warnings.push(isPhysicalMethod(baseSettings)?'Physical displacement clearance sampled from integrated strain fields; not a conservative continuous minimum, partial input states remain partial.':'Clearance uses physical arc, tapered pipe/insulation and explicit body envelope capsules; displaced positions sampled from solved mesh. Not a swept-motion or detailed solid collision check. Body envelopes require source dimensions.');

  if(caseSet)warnings.push(...caseSet.warnings);
  const resultMeaning=summarizeRackResults(lines.map(l=>l.id),geometries,frameResults,supportGroups);
  const totalMassKg=resultMeaning.mass.knownMassKg,totalSupportForceN=resultMeaning.support.knownForceN,maxResidual=resultMeaning.residual.value;
  if(resultMeaning.mass.state!=='COMPLETE')warnings.push('Rack mass is incomplete; numeric value is the known applied subtotal, not total physical mass.');
  if(resultMeaning.support.state!=='COMPLETE')warnings.push('Rack reactions are incomplete; only mapped known support contributions are reported.');
  const status = Object.keys(frameResults).length === lines.length && !failedLines.length && Object.values(frameResults).every(r=>r.status==='CALCULATED') && !Object.values(geometries).some(g=>g.discontinuous||g.warnings?.some(w=>w.startsWith('Support station')||w.includes('differing explicit end restraints'))) && bayResults.every(b=>b.lines.length===lines.length-actualLineIds.length) && layout.status !== 'NOT_QUALIFIED' ? 'CALCULATED'
    : Object.keys(frameResults).length ? 'PARTIAL' : 'UNDEFINED';

  return {
    methodId: isPhysicalMethod(baseSettings)?'RACK_MULTI_BAY_PHYSICAL_FLEXIBILITY':'RACK_MULTI_BAY_SPATIAL_PROJECT',
    engineeringLevel: 'LINEAR_ELASTIC_FRAME',
    unitSystem: UNIT_CONTRACTS.METRIC_FRAME,
    status,
    warnings: [...new Set(warnings)],
    residualMetrics: { freeResidualMax: maxResidual },
    formulaIds: ['PIPERACK_LOOP_ORDER',isPhysicalMethod(baseSettings)?'PHYSICAL_FORCE_FLEXIBILITY_3D':'EULER_BERNOULLI_3D_12X12','RACK_BENT_LOAD_TRANSFER'],
    results: { layout,bayResults,geometries,actualLineIds,baseSettings,frameResults,coldFrameResults,supportGroups,signedSupportExtrema:supportExtrema(rackScheduleRows({supportGroups,caseSet,status})),clearancePairs,envelope,failedLines,totalMassKg,totalSupportForceN,resultMeaning,caseSet },
  };
}
