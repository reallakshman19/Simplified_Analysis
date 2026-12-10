import {applyComponentPropertyEdits,isOwnershipEdit,ownershipFields} from './componentPropertyEdits.js';
import {cross,dot,norm,scale,sub} from '../flexibility/vector.js';
import {sharedOwnerPatches,ownerInputKeys} from './physicalOwnerEdits.js';
// Physical source compilation is independent of workspace presentation.
const supplied=v=>v!==null&&v!==undefined&&v!=='';
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export function parseMaterialCurve(text){return String(text??'').trim().split(/\r?\n/).filter(l=>l.trim()).map(l=>l.trim().split(/[,;\s]+/).map(v=>v.trim()===''?NaN:Number(v)));}
export function applyNetworkComponents(geometry,n3={}){
 const owner=sharedOwnerPatches(geometry,n3.componentOverrides);
 return {...geometry,warnings:[...(geometry.warnings??[]),...owner.warnings],segments:(geometry.segments??[]).map(s=>{
  const original=s.meta??{},raw=n3.componentOverrides?.[s.id]??{};
  const group=owner.patches.get(s.id),overrides=Object.fromEntries(Object.entries(raw).filter(([k,v])=>(k==='arc'||isOwnershipEdit(k,v)||supplied(v))&&(!group||!ownerInputKeys.includes(k)||(raw.massScope??original.massScope)==='CHILD'&&['massKg','massKgPerM'].includes(k))));
  if(overrides.bendFactors){const fields=Object.fromEntries(Object.entries(overrides.bendFactors).filter(([,v])=>supplied(v)));overrides.bendFactors={...original.bendFactors,...fields};}
  let meta=applyComponentPropertyEdits(original,overrides);
  if(Object.hasOwn(overrides,'modulusMPa'))meta.explicitModulusOverride=true;
  if(Object.hasOwn(overrides,'thermalStrain'))meta.explicitStrainOverride=true;
  if(meta.materialOverride&&meta.materialOverride!==s.material&&!Object.hasOwn(overrides,'materialCurves')){delete meta.materialCurves;delete meta.materialOptions;}
  if(overrides.curveDraft){const draft=overrides.curveDraft;const curves={...meta.materialCurves,...(draft.source!==undefined?{source:draft.source}:{})};for(const key of ['modulusPsi','expansion'])if(Object.hasOwn(draft,key)){if(draft[key].trim())curves[key]=parseMaterialCurve(draft[key]);else delete curves[key];}meta.materialCurves=curves;}
  if(overrides.codeDraft){const draft=overrides.codeDraft;meta.codeProperties={...original.codeProperties,...draft};if(Object.hasOwn(draft,'allowableCurveText'))meta.codeProperties.allowableCurveMPa=parseMaterialCurve(draft.allowableCurveText);}
  if(group){
   const p=group.patch,shared=Object.fromEntries(Object.entries(p).filter(([k])=>ownershipFields.includes(k))),spec=applyComponentPropertyEdits(original.massOwnerSpec,shared);
   const child=(raw.massScope??original.massScope)==='CHILD';
   const identity=Object.fromEntries(Object.entries(shared).filter(([k])=>['catalogRowId','catalogWeightKey'].includes(k)));
   meta=applyComponentPropertyEdits(meta,identity);
   if(Object.keys(shared).length&&!child){for(const k of ['massKg','massKgPerM','massBasis','massSource','massSourceRow','massWeightKey'])delete meta[k];}
   for(const [k,v] of Object.entries(p))if(!ownershipFields.includes(k))meta[k]=v;
   meta.massOwnerSpec=spec;if(group.conflict)meta.ownerEditConflict=true;
  }
  return {...s,material:meta.materialOverride??s.material,meta};
 })};
}
export function networkFrameSettings(n3={},geometry={}){
 const base={...Object.fromEntries(Object.entries(n3.frameSettings??{}).filter(([,v])=>supplied(v))),arcMaxAngleDeg:n3.arcMaxAngleDeg??5};
 if(n3.pressureSurfaces)base.pressureSurfaces=n3.pressureSurfaces.filter(s=>s.segmentId||s.kind!=='CLOSED_END');
 if(finite(n3.framePressureMPa))base.pressureMPa=n3.framePressureMPa;
 const contacts=n3.contacts?.map(c=>c.axis==='CUSTOM'?{...c,normal:c.normal??[c.nx??null,c.ny??null,c.nz??null]}:['x','y','z'].includes(c.axis)?{...c,normal:undefined}:{...c});
 if(contacts){
  base.contacts=contacts;
  base.nodeOverrides={...base.nodeOverrides};
  for(const c of contacts){if(!['x','y','z'].includes(c.axis)||!(geometry.nodes??[]).some(n=>n.id===c.nodeId))continue;const old=base.nodeOverrides[c.nodeId]??{};base.nodeOverrides[c.nodeId]={...old,restraint:{...old.restraint,[c.axis]:false}};}
 }
 return base;
}
export function applyJunctionEdits(geometry,n3={}){
 const usedPorts=new Set();
 const nodes=[...(geometry.nodes??[])],segments=(geometry.segments??[]).map(s=>({...s})),junctions=[...(geometry.junctions??[])],warnings=[...(geometry.warnings??[])];
 for(const j of n3.junctionEdits??[]){
  const s=segments.find(s=>s.id===j.segmentId),id=j.id;
  const K=j.stiffness,diagonal=Array.isArray(K)&&K.length===6&&K.every(finite);
  if(!s||!['START','END'].includes(j.end)||!diagonal){warnings.push(id+': incomplete junction input; original connection retained.');continue;}
  const port=j.segmentId+':'+j.end;
  if(usedPorts.has(port)){warnings.push(id+': duplicate junction at the same member port; first complete definition retained.');continue;}
  const end=j.end==='START'?'startNodeId':'endNodeId',other=j.end==='START'?'endNodeId':'startNodeId',a=nodes.find(n=>n.id===s[end]),b=nodes.find(n=>n.id===s[other]),nodeId=id+':member-side';
  if(!a||!b||nodes.some(n=>n.id===nodeId)||junctions.some(x=>x.id===id)){warnings.push(id+': junction endpoint or ID conflict; original connection retained.');continue;}
  let axis=[b.x-a.x,b.y-a.y,b.z-a.z];const arc=s.meta?.arc;let planeNormal=s.meta?.localPlaneNormal;
  if(arc?.centerMm?.length===3&&arc?.normal?.length===3&&[...arc.centerMm,...arc.normal,arc.sweepRad].every(finite)&&norm(arc.normal)>0&&arc.sweepRad!==0){const n=scale(arc.normal,1/norm(arc.normal)),rad=sub([a.x,a.y,a.z],arc.centerMm);if(Math.abs(dot(n,rad))<=1e-7*norm(rad)){axis=scale(cross(n,rad),Math.sign(arc.sweepRad)*(j.end==='START'?1:-1));planeNormal=n;}}
  if(!(Math.hypot(...axis)>0)){warnings.push(id+': zero member direction; original connection retained.');continue;}
  nodes.push({id:nodeId,x:a.x,y:a.y,z:a.z,restraint:'FREE',meta:{sourceJunctionId:id}});
  s[end]=nodeId;usedPorts.add(port);
  const hotspot=j.hotspotCoefficients;
  junctions.push({id,startNodeId:a.id,endNodeId:nodeId,axis,planeNormal,stiffness:K,source:j.source,hotspots:Array.isArray(hotspot)&&hotspot.length===6&&hotspot.every(finite)?[{id:'H1',stressCoefficients:hotspot,source:j.source}]:[]});
  if(hotspot?.some(finite)&&!(hotspot.length===6&&hotspot.every(finite)))warnings.push(id+': incomplete hotspot coefficients; local stress unavailable.');
 }
 return {...geometry,nodes,segments,junctions,warnings};
}

export function compilePhysicalGeometry(geometry,inputs={}){return applyJunctionEdits(applyNetworkComponents(geometry,inputs),inputs);}
