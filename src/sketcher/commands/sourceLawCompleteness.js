// Conservative source-law projection gate. UXML evidence rows are in live
// project axes, not necessarily stored Z-up. A drawn glyph or a native
// restraint flag alone does not prove that a mechanical law was represented.
// Source-free/authored support laws have their own gate.
import {DOF_KEYS,resolveRestraint,supportKind,pipeAxesAt,incidentSupportSpans} from '../../3d-analysis/model/supportPresets.js';
import {directionsHeld} from '../../vendors/uxml-axes/uxml-axes.mjs';
import {mapPoint,sourceOrientation} from '../../core/geometry/projectFrame.js';
import {verifiedSpringLaw} from '../../core/geometry/adapters/uxmlPtsSpring.js';
import {ptsPrivateClearanceIssue} from '../../core/geometry/adapters/uxmlPtsClearance.js';

const AXES=['X','Y','Z'];
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const point=n=>Array.isArray(n?.pos)&&n.pos.length===3&&n.pos.every(finite)?n.pos:null;
const kindOf=row=>String(row?.kind??'').toUpperCase().replace(/[ _-]/g,'');
const ownerOf=s=>s.properties?.sourceComponentUid??s.rawProperties?.sourceComponentUid??s.sourceComponentUid??s.sourceComponentId;
const typeOf=s=>String(s.properties?.type??s.compType??s.type??'').toUpperCase();
const field=(n,key)=>n[key]??n.support?.[key]??n.properties?.[key]??null;
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
const normalize=v=>{const l=Math.hypot(...v);return l>1e-6?v.map(x=>x/l):null;};
const axisOf=v=>{
 const i=v.findIndex(x=>Math.abs(x)>1-1e-8);
 return i>=0&&v.every((x,j)=>j===i||Math.abs(x)<1e-8)?AXES[i].toLowerCase():null;
};
const xyz=p=>({x:p[0],y:p[1],z:p[2]});
function liveTangent(record,nodeId,nodes,spans){
 const n=point(nodes[nodeId]);
 const pipeSpans=spans.filter(s=>['PIPE','TUBE'].includes(typeOf(s)));
 const hosted=record.hostId?pipeSpans.filter(s=>ownerOf(s)===record.hostId):pipeSpans;
 const dirs=hosted.map(s=>{
   const other=s.startNode===nodeId?s.endNode:s.startNode;
   const p=point(nodes[other]);return n&&p?normalize(p.map((x,i)=>x-n[i])):null;
 });
 const first=dirs[0];
 return first&&dirs.every(d=>d&&Math.abs(dot(d,first))>1-1e-8)?first:null;
}
function pipeDofs(row,record,context,spans){
 const tangent=liveTangent(record,context.nodeId,context.nodes,spans);
 if(!tangent)return null;
 // The shared UXML helper applies its established near-vertical criterion in
 // stored axes. Rotate the live tangent back before evaluating the source row.
 try{
   const orientation=sourceOrientation('Z',context.verticalAxis);
   const dirs=directionsHeld(row,xyz(mapPoint(tangent,orientation,true))).map(v=>mapPoint([v.x,v.y,v.z],orientation));
   const dofs=dirs.map(axisOf);
   return dofs.length&&dofs.every(Boolean)?dofs:null;
 }catch{return null;}
}
// Legacy GLB exports can carry exact explicit ENGINEERING-RESTRAINTS JSON
// without a newer shared Supports contract flag. Validate those rows rather
// than treating a format-version label alone as missing mechanical evidence.
export function hasExplicitSourceRows(record){
 if(record?.contract===true)return true;
 const attr=record?.attributes?.['ENGINEERING-RESTRAINTS'];
 if(typeof attr!=='string')return false;
 try{const rows=JSON.parse(attr);return Array.isArray(rows)&&rows.length>0&&Array.isArray(record.rows)&&rows.length===record.rows.length;}catch{return false;}
}
const nonempty=v=>v!==undefined&&v!==null&&v!=='';
const positiveGap=r=>finite(r.gap)&&r.gap>0;
const nativeKind=n=>supportKind(n.supportType)||supportKind(n.type);
const unsupportedFields=['load','rotationalStiffnessNmPerRad','displacementMm','rotationDeg','bendStationDeg','connectionTargetId'];
const supportShape=(row,kind,up)=>{
 if(typeof row.unilateral!=='boolean')return false;
 return ({
  ANCHOR:()=>row.frame==='GLOBAL'&&!nonempty(row.direction)&&!row.unilateral,
  REST:()=>row.frame==='GLOBAL'&&row.direction===up,
  SPRING:()=>row.frame==='GLOBAL'&&row.direction===up&&!row.unilateral,
  GUIDE:()=>row.frame==='PIPE'&&row.direction==='LATERAL'&&!row.unilateral&&!row.reference,
  LINESTOP:()=>row.frame==='PIPE'&&row.direction==='AXIAL'&&!row.unilateral,
  LIMITSTOP:()=>row.frame==='PIPE'&&row.direction==='AXIAL'&&!row.unilateral,
  RESTRAINT:()=>row.frame==='GLOBAL'&&!row.unilateral&&AXES.includes(row.direction)&&row.direction!==up,
 }[kind]??(()=>false))();
};

/** Typed, stable evidence; callers retain these block reasons through the
 * handoff and use the same function for current Calc input. Topology is
 * optional for compatibility with direct row-level diagnostics, but callers
 * should supply nodeId,nodes,segments to verify all resolved DOFs. */
export function sourceLawCompleteness(node,records=node.meta?.uxmlSupportRecords,context={}){
 const up=String(context.verticalAxis??'Z').toUpperCase(),v=up.toLowerCase();
 const topology=context.nodeId!=null&&context.nodes&&Array.isArray(context.segments);
 const spans=topology?incidentSupportSpans(context.segments,context.nodeId):[];
 const native=nativeKind(node);
 const expected=new Set(),holds=[];
 const add=(record,rowIndex,code,detail)=>holds.push({code,componentId:record.componentId,rowIndex,reason:record.componentId+': '+detail});
 for(const record of records??[]){
   if(record.invalid){add(record,null,'SOURCE_LAW_INVALID','declared restraint rows are malformed; review the source.');continue;}
   const clearanceIssue=ptsPrivateClearanceIssue(record);
   if(clearanceIssue)add(record,null,'SOURCE_LAW_UNREPRESENTED',clearanceIssue);
   if(!record.declared)continue;
   if(!hasExplicitSourceRows(record)){add(record,null,'SOURCE_LAW_UNVERIFIED','declared legacy restraint rows have no verified directional law; review the source.');continue;}
   if(!Array.isArray(record.rows)||!record.rows.length){add(record,null,'SOURCE_LAW_MISSING','declared restraint has no complete source law.');continue;}
   for(const [i,row] of record.rows.entries()){
     const kind=kindOf(row),reasons=[];
     if(record.problems?.[i])reasons.push(record.problems[i]);
     if(!supportShape(row??{},kind,up))reasons.push('unrepresented '+(kind||'unknown')+' direction or one-/two-way law ('+(row?.direction??'unspecified')+')');
     if(row&&nonempty(row.gap)&&(!finite(row.gap)||row.gap<0))reasons.push('invalid clearance');
     // Generic stiffness units are not established by the contract; a source
     // number cannot be silently treated as a hard constraint (including 0).
     const springLaw=kind==='SPRING'?verifiedSpringLaw(record,up):null;
     if(nonempty(row?.stiffness)&&springLaw?.basis!=='PTS_ISO_GENERATED_VERTICAL_SPRING')reasons.push('declared finite/explicit stiffness has no verified native law');
     if(springLaw&&(field(node,'spring_N_per_mm')!==springLaw.rate||field(node,'spring_preload_N')!==springLaw.preload))reasons.push('native spring rate or installed preload differs from the verified source law');
     for(const k of unsupportedFields)if(nonempty(row?.[k]))reasons.push(k+' is not represented');
     if(nonempty(row?.springRateNPerMm)&&(kind!=='SPRING'||!finite(row.springRateNPerMm)||row.springRateNPerMm<=0||field(node,'spring_N_per_mm')!==row.springRateNPerMm))reasons.push('declared spring rate differs from reviewed native rate');
     if(nonempty(row?.coldLoadN)&&(kind!=='SPRING'||!finite(row.coldLoadN)||row.coldLoadN<0||field(node,'spring_preload_N')!==row.coldLoadN))reasons.push('declared cold load differs from reviewed native preload');
     if(nonempty(row?.frictionCoefficient)&&(kind!=='REST'||!finite(row.frictionCoefficient)||row.frictionCoefficient<0||row.frictionCoefficient>1||field(node,'frictionFactor')!==row.frictionCoefficient))reasons.push('declared friction has no matching reviewed native normal-contact law');
     if(['GUIDE','LINESTOP'].includes(kind)&&positiveGap(row)&&reasons.length===0){
       // Same message as the previous narrow gate; its caller deduplicates it.
       add(record,i,'SOURCE_LAW_UNREPRESENTED','declared '+kind+' clearance '+row.gap+' mm is not represented by the native hard-hold law; separate directional contact review required.');
       continue;
     }
     if(kind!=='REST'&&positiveGap(row))reasons.push('declared '+row.gap+' mm clearance is not represented by a native hard-hold law');
     if(kind==='REST'){
       if(!['rest','guide'].includes(native))reasons.push('source rest is not assigned to a native rest/guide');
       if(row?.unilateral===false&&String(node.bilateralVerticalAxis??'').toUpperCase()!==up)reasons.push('bilateral vertical rest would be flattened to a unilateral rest');
       if(row?.unilateral===true&&node.bilateralVerticalAxis)reasons.push('one-way rest differs from reviewed bilateral native law');
       if(row?.unilateral===false&&positiveGap(row))reasons.push('bilateral rest with clearance has no exact native law');
       if(nonempty(row?.gap)&&finite(row.gap)&&(field(node,'gap_mm')??0)!==row.gap)reasons.push('native normal clearance does not match source');
       if(!nonempty(row?.gap)&&positiveGap({gap:field(node,'gap_mm')}))reasons.push('native normal clearance differs from the source rest');
       if(row?.sense!=null&&Number(row.sense)!==1||row?.sign!=null&&Number(row.sign)!==1)reasons.push('rest normal is not the positive project vertical');
     }
     if(kind==='ANCHOR'&&(native!=='anchor'||Object.values(node.anchorSpringRates??{}).some(nonempty)))reasons.push('source rigid anchor is not represented by a rigid native anchor');
     if(kind==='SPRING'&&(native!=='spring'||node.bilateralVerticalAxis))reasons.push('spring is not represented by the native vertical spring law');
     if(kind==='GUIDE'&&!['rest','guide'].includes(native))reasons.push('source guide is not assigned to a native guide or reviewed hold');
     if(['LINESTOP','LIMITSTOP','RESTRAINT'].includes(kind)&&!['rest','guide'].includes(native))reasons.push('source directional hold is not assigned to a native hard restraint');
     if(reasons.length){add(record,i,'SOURCE_LAW_UNREPRESENTED',reasons.join('; ')+'; source mechanics review required.');continue;}
     let held=[];
     if(kind==='ANCHOR')held=DOF_KEYS;
     else if(kind==='REST'||kind==='SPRING')held=[v];
     else if(kind==='RESTRAINT')held=[row.direction.toLowerCase()];
     else if(topology){
       held=pipeDofs(row,record,{...context,verticalAxis:up},spans);
       if(!held){add(record,i,'SOURCE_LAW_DIRECTION_UNVERIFIED','live source '+kind+' direction is not an exact supported global axis or host is unresolved.');continue;}
     }
     if(held.some(d=>expected.has(d))){add(record,i,'SOURCE_LAW_OVERLAP','multiple declared restraint rows occupy the same native direction; review the independent laws.');continue;}
     held.forEach(d=>expected.add(d));
   }
 }
 // Reconcile the UNION of represented rows, not each row separately. For
 // compound rests/guides this prevents an additional false hard restraint
 // or omitted axis from silently becoming analysis input. If a row is
 // already held intrinsically, do not add redundant aggregate mismatch.
 if(topology&&expected.size&&!holds.length){
   const axes=pipeAxesAt(context.nodeId,context.segments,id=>point(context.nodes[id]));
   const actual=resolveRestraint(native,node.restraint??node.properties?.restraint,{verticalAxis:up,pipeAxes:axes});
   const mismatch=DOF_KEYS.filter(d=>actual[d]!==expected.has(d));
   if(mismatch.length)add((records??[]).find(r=>r.declared),null,'SOURCE_LAW_DOF_MISMATCH','resolved native DOFs differ from the source-law directions ('+mismatch.join(', ')+'); source mechanics review required.');
 }
 return holds;
}
