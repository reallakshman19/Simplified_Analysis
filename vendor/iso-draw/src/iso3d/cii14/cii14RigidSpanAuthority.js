/** Independent source dimensional witness for an existing explicit preview.
 * No model mutation: moving a residual to an adjacent native pipe does not
 * resolve which physical element was dimensioned incorrectly. */
import {nativeRigidSourceAuthority,nativeCycleCorrectionCandidates} from './cii14SourceResolution.js';
const sub=(a,b)=>a.map((v,i)=>v-b[i]),mag=v=>Math.hypot(...v),map=v=>[v[0],-v[2]||0,v[1]];
export function nativeRigidSpanTransferWitness(native,preview,stations,members,graph){
 if(native?.status!=='VERIFIED_ORIGINAL_BYTES'||native.upAxis!=='Y'||native.geometry?.status!=='NATIVE_FIELDS_REVIEWED'||!preview?.ok)return null;
 const rows=[];
 for(const id of [preview.rigidMemberId,preview.pipeMemberId]){
  const found=members.filter(m=>m.id===id),m=found[0];if(found.length!==1)return null;
  const es=native.geometry.elements.filter(e=>e.element===m.element),e=es[0];
  const as=stations.filter(n=>n.station===e?.from),bs=stations.filter(n=>n.station===e?.to),a=as[0],b=bs[0];
  if(es.length!==1||as.length!==1||bs.length!==1||!a||!b||![m.a,m.b].includes(a.id)||![m.a,m.b].includes(b.id))return null;
  const target=map(e.deltaMm),old=sub(b.point,a.point),next=sub(b.id===preview.nodeId?preview.newPoint:b.point,a.id===preview.nodeId?preview.newPoint:a.point);
  rows.push({element:e.element,sourceDeltaMm:target,sourceLengthMm:mag(target),beforeDeltaMm:old,afterDeltaMm:next,
    beforeResidualMm:sub(old,target),afterResidualMm:sub(next,target),beforeMagnitudeMm:mag(sub(old,target)),afterMagnitudeMm:mag(sub(next,target))});
 }
 const cycles=native.geometry.cycles.filter(c=>c.walk.some(x=>rows.some(r=>r.element===x.element))).map(c=>({id:c.id,sourceMagnitudeMm:c.magnitudeMm,sourceResidualMm:map(c.residualMm)}));
 const nativeWeight=native.rigids.rows.find(r=>r.element===preview.element);
 return {authority:'SOURCE_DIMENSION_RESIDUAL_TRANSFER_NOT_RESOLUTION',sourceSha256:native.sourceSha256,rows,cycles,
  exactDryBodyWeightN:nativeWeight?.weightN??null,sourceWeight:nativeRigidSourceAuthority(native,graph,preview.element),closure:nativeCycleCorrectionCandidates(native,preview.element,.02),analysisRelease:'BLOCKED'};
}
