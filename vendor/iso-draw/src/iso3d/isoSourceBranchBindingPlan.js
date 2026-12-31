import { extractSpecBindingFromRow } from './isoCatalogBinding.js';
import { isoCatalogComponentMass } from './isoCatalogDimensions.js';
import { planIsoWeldOutlet } from './isoOutletFitting.js';
import { isoTeeSizeRow, isoTeeTakeouts } from './isoTeeAssembly.js';
import { toIsoPipingAdapterUxmlXml,fromIsoUxmlXml } from './isoUxmlCodec.js';

const near=(a,b,tolerance=.01)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tolerance;
const sameMass=(a,b)=>a==null&&b==null || near(a,b);

export function planIsoSourceBranchBinding(doc,item,row,{pipeRows=[],verifiedSource}={}) {
  const node=item.node, sourceId=item.sourceId;
  const original=sourceId && doc.sourceMap?.graph.components.find(c=>c.id===sourceId);
  if (!original || !row?.id || String(row.id).length>240) return {error:'Choose a catalogue row for one existing source fitting.'};
  let property;
  if (item.type==='TEE' && String(row.subtype??'').startsWith('TEE')) {
    row=isoTeeSizeRow(row);
    const byId=new Map(doc.segments.map(s=>[s.id,s]));
    const members=item.pieceIds.map(id=>byId.get(id));
    const {run,branch}=isoTeeTakeouts(row), spec=extractSpecBindingFromRow(row,{pipeRows});
    if (!spec.ok || !run || !branch || members.length!==3) return {error:'Choose a tee with verified run and branch dimensions.'};
    const p=spec.patch, branchOd=p.outletOdMm??p.odMm, branchWall=p.outletWallMm??p.wallMm;
    const matches=members.every(s=>{
      const isBranch=s.meta.teePortRole==='BP';
      return near(s.diameter,isBranch?branchOd:p.odMm,1) && near(s.thickness,isBranch?branchWall:p.wallMm,.1) &&
        near(s.meta.c2eMm,isBranch?branch:run,.02);
    });
    const mass=members.find(s=>s.meta.massOwnerSpec)?.meta.massOwnerSpec.massKg;
    if (!matches || !sameMass(mass,isoCatalogComponentMass(row))) {
      return {error:'The PipeSpec section, takeout or mass differs from the installed source tee.'};
    }
    property=reopened=>reopened.segments.filter(s=>s.meta?.sourceComponentId===sourceId)
      .map(s=>[s.meta.teePortRole,s.meta.sourceSegmentId,s.diameter,s.thickness,s.meta.c2eMm,s.meta.massOwnerSpec?.massKg]).sort();
  } else if (item.type==='OLET' && String(row.componentType)==='OLET') {
    const existing=node.meta?.branchFitting;
    const selection=planIsoWeldOutlet({...doc,sourceMap:null},node.id,row,{
      hostSegmentId:existing.hostSegmentId,pipeRows,verifiedSource});
    const f=selection.fitting;
    if (!selection.ok || !near(f.heightMm,existing.heightMm) || !sameMass(f.massKg,existing.massKg) ||
        f.connection!==existing.connection || f.schedule!==existing.schedule || f.rating!==existing.rating) {
      return {error:selection.error??'The catalogue body dimensions, connection or mass differ from the installed outlet.'};
    }
    property=reopened=>{
      const f=reopened.nodes.find(n=>n.meta?.branchFitting?.sourceComponentId===sourceId)?.meta.branchFitting;
      if (!f) return null;
      const ids=[f.hostSegmentId,f.branchSegmentId].map(id=>reopened.segments.find(s=>s.id===id)?.meta?.sourceSegmentId);
      return [ids,f.hostStationMm,f.axis,f.branchSection,f.massKg];
    };
  } else return {error:'Choose the same fitting family as the installed source record.'};
  const next={...doc,nodes:doc.nodes.map(n=>n.id===node.id?{...n,meta:{...n.meta,
    sourceBranchCatalog:{sourceId,rowId:String(row.id)}}}:n)};
  try {
    const opened=fromIsoUxmlXml(toIsoPipingAdapterUxmlXml(next));
    if (!opened.nodes.some(n=>n.meta?.sourceBranchCatalog?.sourceId===sourceId &&
        n.meta.sourceBranchCatalog.rowId===String(row.id)) || JSON.stringify(property(doc))!==JSON.stringify(property(opened))) {
      return {error:'Piping UXML did not preserve the source ports, section and mass. This row stays review-only.'};
    }
  } catch (error) {
    return {error:'Piping UXML verification failed. '+error.message};
  }
  return {doc:next,detail:'Verified catalogue link · '+row.id+' · source '+sourceId};
}
