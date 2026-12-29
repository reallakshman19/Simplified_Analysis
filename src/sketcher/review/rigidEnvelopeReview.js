// Explicit outside-envelope review belongs to the clearance diagnostic only,
// not the source archive, native body mass, stiffness or code authority.
import {rigidMotionMatches} from '../../3d-analysis/solvers/pcdRigidMovementStations.js';
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite),sub=(a,b)=>a.map((x,i)=>x-b[i]),near=(a,b,t=1e-6)=>vec(a,3)&&vec(b,3)&&Math.hypot(...sub(a,b))<=t;
const sourceBody=(sketch,id)=>{
 const matches=sketch.segments.filter(s=>s.id===id);if(matches.length!==1)return null;
 const s=matches[0],p=s.properties??{},r=p.sourceProcess?.ptsRigid,a=sketch.nodes[s.startNode]?.pos,b=sketch.nodes[s.endNode]?.pos;
 if(!r||r.status!=='REVIEWED_SOURCE_RIGID'||r.sourceId!==id||p.sourceComponentUid!==id||r.type!==p.type||r.startNodeId!==s.startNode||r.endNodeId!==s.endNode||!vec(a,3)||!vec(b,3)||Math.abs(Math.hypot(...sub(b,a))-r.spanMm)>1e-6||p.sourceProcess.sourceWriter!=='PIPETOOLS_ISO3D'||p.sourceProcess.insulation_mm!==0)return null;
 return {s,p,r,a,b};
};
export function makeRigidEnvelopeReview(sketch,id,odMm,reference){
 const q=sourceBody(sketch,id),source=typeof reference==='string'?reference.trim():'';
 if(!q||!Number.isFinite(odMm)||odMm<q.r.odMm||odMm<=0||!source||source.length>240||/[\u0000-\u001f]/.test(source)||!Number.isFinite(q.r.odMm))return null;
 return {kind:'DECLARED_MAXIMUM_CIRCULAR_BODY_OD',memberId:id,sourceId:q.r.sourceId,sourceType:q.r.type,startNodeId:q.s.startNode,endNodeId:q.s.endNode,start:q.a.slice(),end:q.b.slice(),sourceRecord:structuredClone(q.r),odMm,reference:source};
}
export function currentRigidEnvelopeReview(sketch,review){
 const checked=review&&makeRigidEnvelopeReview(sketch,review.memberId,review.odMm,review.reference);
 return checked&&JSON.stringify(checked)===JSON.stringify(review)?checked:null;
}
// Independent exact endpoint identity / motion check on the current mapped
// native case. Use original endpoints in either actual solver orientation.
export function hasRigidMovementEvidence(piece,sketch,result,receipt){
 if(!receipt||receipt.basis!=='ACTUAL_NATIVE_RIGID_LINK_SMALL_ROTATION'||receipt.id!==piece.id)return false;
 const a=sketch.nodes[piece.startNodeId]?.pos,b=sketch.nodes[piece.endNodeId]?.pos,rev=receipt.startNodeId===piece.endNodeId&&receipt.endNodeId===piece.startNodeId;
 if(!rev&&(receipt.startNodeId!==piece.startNodeId||receipt.endNodeId!==piece.endNodeId))return false;
 const start=rev?b:a,end=rev?a:b,da=receipt.startDisplacement,db=receipt.endDisplacement;
 if(!near(start,receipt.start)||!near(end,receipt.end)||!rigidMotionMatches(receipt.start,receipt.end,da,db))return false;
 const u=result.reviewDisplacements[receipt.startNodeId],v=result.reviewDisplacements[receipt.endNodeId],ra=result.reviewRotations[receipt.startNodeId],rb=result.reviewRotations[receipt.endNodeId];
 if(!near(u,da.slice(0,3))||!near(v,db.slice(0,3))||!near(ra,da.slice(3),1e-9)||!near(rb,db.slice(3),1e-9))return false;
 if(piece.meta.rigidEnvelopeReview){const q=currentRigidEnvelopeReview(sketch,piece.meta.rigidEnvelopeReview);if(!q||receipt.sourceId!==q.sourceId||receipt.sourceType!==q.sourceType)return false;
  if(!rev&&(receipt.startAnchorId!==q.sourceRecord.startAnchorId||receipt.endAnchorId!==q.sourceRecord.endAnchorId))return false;
  if(rev&&(receipt.startAnchorId!==q.sourceRecord.endAnchorId||receipt.endAnchorId!==q.sourceRecord.startAnchorId))return false;}
 return true;
}
