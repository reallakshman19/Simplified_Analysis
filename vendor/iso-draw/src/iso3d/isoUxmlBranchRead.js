import { isoTeeMassMeta } from './isoTeeAssembly.js';
import { classifyIsoBranchPorts } from './isoBranchPorts.js';
import { classifyTeeMainBranch } from './isoTopology.js';
import { isoPieceRating } from './isoDesignations.js';
import { describeIsoOutletAttachment } from './isoOutletFitting.js';
import { ISO_OUTLET_ATTACHMENT } from './isoUxmlBranchWrite.js';
import { readIsoSourceBranchCatalog } from './isoSourceBranchCatalog.js';
import { extractExternalProcessMeta } from './isoUxmlAttrHelper.js';

const roles=['EP1','EP2','BP'];
const section=(od,wall)=>Number.isFinite(od)&&Number.isFinite(wall)&&od>0&&wall>0&&2*wall<od;
const xyz=node=>[node.x,node.y,node.z];
const relative=(a,b)=>xyz(a).map((v,i)=>v-xyz(b)[i]);
const pipeSection=seg=>[seg.diameter,seg.thickness,String(seg.meta?.schedule??'').trim().toUpperCase().replace(/^SCH\s*/,''),
  String(isoPieceRating(seg)??'').trim().toUpperCase().replace(/^(CL(?:ASS)?)\s*/,'')];

export function importIsoTeeAssembly({component:c,source:s,sourceParts,anchorById,ensureNode,nodes,pushSeg,od,wall,material,baseMeta,units}) {
  const anchors=new Map((c.anchorIds??[]).map(id=>[String(anchorById.get(id)?.role??'').toUpperCase(),id]));
  if (!anchors.get('CP')) return false;
  const centerId=ensureNode(anchors.get('CP')), center=nodes.find(node=>node.id===centerId);
  const ids=roles.map(role=>ensureNode(anchors.get(role)??(role==='EP1'?s.startAnchorId:role==='EP2'?s.endAnchorId:null)));
  const ends=ids.map(id=>nodes.find(node=>node.id===id));
  if (!center || !ends[0] || !ends[1]) return false;
  const d=c.derived?.dimensions??{}, e=c.derived?.engineeringGeometry??{};
  const bOd=e.branchOdMm??d.branchOdMm, bWall=e.branchWallThicknessMm??d.branchWallMm;
  const ports=ends.every(Boolean)&&classifyIsoBranchPorts(ends.map(node=>relative(node,center)));
  const exact=ports?.branch===2 && section(od,wall) && section(bOd,bWall) && baseMeta.sectionBasis!=='preliminary';
  const generated=c.rawAttributes?.SOURCE==='pipetools-iso3d', mass=generated?baseMeta.massKg:baseMeta.massKg??baseMeta.weightKg;
  center.meta={...center.meta,fittingKind:'WELDING_TEE',teeComponentId:c.id,...(exact?readIsoSourceBranchCatalog(c):{})};
  const branchPart=sourceParts.find(part=>part.type==='TEE_BRANCH' && [part.startAnchorId,part.endAnchorId].includes(anchors.get('BP')));
  for (let i=0;i<roles.length;i++) {
    if (!ends[i]) continue;
    const branch=i===2, dMm=branch?bOd??od:od, tMm=branch?bWall??wall:wall;
    const properties=c.derived?.pipeToolsTeePortProperties?.[roles[i]];
    const arm=properties?extractExternalProcessMeta(properties,units):{meta:baseMeta,material};
    const meta={...isoTeeMassMeta(arm.meta,c.id,mass,roles[i]),sourceComponentId:c.id,
      sourceSegmentId:branch?branchPart?.id??s.id:s.id,teeRole:branch?'branch':'run',teePortRole:roles[i],
      teeSectionVerified:exact,rigid:generated?arm.meta.rigid===true:true,c2eMm:Math.hypot(...relative(ends[i],center)),
      sourceLineRef:properties?.rawAttributes?.['PIPELINE-REFERENCE']??baseMeta.sourceLineRef,
      sectionBasis:arm.meta.sectionBasis??baseMeta.sectionBasis,
      schedule:properties?.normalized?.schedule || (branch?c.normalized?.branchSchedule:null) || baseMeta.schedule};
    pushSeg(i===0?ids[i]:centerId,i===0?centerId:ids[i],'TEE',dMm,tMm,arm.material,meta);
  }
  return true;
}

export function importIsoOutletAttachments(doc,g,anchorToNode) {
  const warnings=[];
  const anchorById=new Map(g.anchors.map(a=>[a.id,a]));
  const pieces=new Map(doc.segments.map(seg=>[seg.meta?.sourceSegmentId,seg]));
  const nodeMap=new Map(doc.nodes.map(node=>[node.id,node])), updated=new Map();
  for (const c of g.components??[]) {
    const a=c.derived?.[ISO_OUTLET_ATTACHMENT];
    if (a?.version!==1) continue;
    const host=pieces.get(a.hostSegmentId), branch=pieces.get(a.branchSegmentId);
    const tap=c.anchorIds?.find(id=>anchorById.get(id)?.role==='OLET_HEADER_TAP');
    const node=nodeMap.get(anchorToNode(tap)??null);
    const massKg=c.derived?.dimensions?.weightKg??null;
    if (!node || updated.has(node.id) || !host || !branch || host.meta?.sourceComponentId!==a.hostComponentId ||
        branch.meta?.sourceComponentId!==a.branchComponentId || !section(a.branchOdMm,a.branchWallMm) ||
        a.branchOdMm!==branch.diameter || a.branchWallMm!==branch.thickness ||
        c.normalized?.subtype!=='WELDOLET' || !['BW','BUTTWELD'].includes(a.connection) ||
        !Number.isFinite(a.heightMm) || a.heightMm<=0 || (massKg!=null && !(Number.isFinite(massKg)&&massKg>=0))) {
      warnings.push(c.id+': outlet host, section or body data needs verification.');
      continue;
    }
    const ports=classifyTeeMainBranch(doc,node.id);
    const f={verified:true,kind:'WELDOLET',subtype:'WELDOLET',sourceComponentId:c.id,
      catalogRowId:c.rawAttributes?.['CATALOGUE-RECORD-ID']??null,hostSegmentId:host.id,branchSegmentId:branch.id,
      headerSegmentIds:ports.ok?ports.main.map(s=>s.id):[],hostStationMm:a.hostStationMm,axis:a.axis,
      connection:a.connection,heightMm:a.heightMm,headerNps:a.headerNps,branchNps:a.branchNps,schedule:a.schedule,
      rating:a.rating,headerSection:pipeSection(host),branchSection:pipeSection(branch),massKg,
      ...(typeof a.verificationReference==='string'?{verificationReference:a.verificationReference}:{})};
    if (describeIsoOutletAttachment(doc,node,f)) updated.set(node.id,{fittingKind:'OLET',branchFitting:f,...readIsoSourceBranchCatalog(c)});
    else warnings.push(c.id+': source outlet does not match the declared host station and branch axis.');
  }
  return {...doc,nodes:doc.nodes.map(n=>updated.has(n.id)?{...n,meta:{...n.meta,...updated.get(n.id)}}:n),
    ...(warnings.length?{importWarnings:[...(doc.importWarnings??[]),...warnings]}:{})};
}
