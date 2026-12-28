// Exact settled native rigid-link endpoint movement evidence. This is not a
// body mesh or local stress result. Never substitute a flexible member chord.
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
const sub=(a,b)=>a.map((x,i)=>x-b[i]),norm=v=>Math.hypot(...v);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const RIGID_REVIEW_MAX_ROTATION_RAD=.05;
export function rigidMotionMatches(a,b,da,db){
 if(!vec(a,3)||!vec(b,3)||!vec(da,6)||!vec(db,6))return false;
 const L=norm(sub(b,a)),ra=da.slice(3),rb=db.slice(3),relative=sub(db.slice(0,3),da.slice(0,3));
 if(!(L>1e-6)||norm(ra)>RIGID_REVIEW_MAX_ROTATION_RAD||norm(rb)>RIGID_REVIEW_MAX_ROTATION_RAD)return false;
 return norm(sub(ra,rb))<=1e-9&&norm(sub(relative,cross(ra,sub(b,a))))<=Math.max(1e-6,1e-8*L);
}
export function rigidMovementStations(input,frame,max=10000){
 const r=frame?.results,rows=[],issues=[];
 if(!r||r.contactConverged===false||!['CALCULATED','PARTIAL'].includes(frame.status))return {status:'NOT_SETTLED',rows,issues};
 const points=new Map((input.geometry?.nodes??[]).map(n=>[n.id,[n.x,n.y,n.z]])),members=input.geometry?.segments??[],counts=new Map();
 for(const s of members)counts.set(s.id,(counts.get(s.id)??0)+1);
 for(const s of members){
  if(s.type!=='RIGID'&&s.meta?.rigid!==true)continue;
  const e=r.rigidResults?.[s.id],a=points.get(s.startNodeId),b=points.get(s.endNodeId),u=r.nodeResults?.[s.startNodeId],v=r.nodeResults?.[s.endNodeId],near=(p,q)=>vec(p,3)&&vec(q,3)&&norm(sub(p,q))<=1e-6;
  const source=s.meta?.sourcePtsRigidMass,sourceReverse=source&&source.startNodeId===s.endNodeId&&source.endNodeId===s.startNodeId;
  if(rows.length>=max||counts.get(s.id)!==1||s.meta?.generatedRigidArm||s.meta?.sourceInterval||s.meta?.rigidEndOffsetsMm||s.meta?.auxiliaryRefs||source&&(!sourceReverse&&(source.startNodeId!==s.startNodeId||source.endNodeId!==s.endNodeId)||source.memberId!==s.id)||!e||e.basis!=='RIGID_SUBTREE_RESULTANT_AT_START'||e.mass?.generatedRigidArm||e.startNodeId!==s.startNodeId||e.endNodeId!==s.endNodeId||!near(a,e.startPointMm)||!near(b,e.endPointMm)||!near(a,u?.pointMm)||!near(b,v?.pointMm)||!rigidMotionMatches(a,b,u?.displacement,v?.displacement)){
   issues.push({id:s.id,reason:'Exact unsplit rigid endpoints or small-rotation kinematics unavailable'});continue;
  }
  rows.push({id:s.id,startNodeId:s.startNodeId,endNodeId:s.endNodeId,start:a,end:b,startDisplacement:u.displacement,endDisplacement:v.displacement,basis:'ACTUAL_NATIVE_RIGID_LINK_SMALL_ROTATION',...(source?{sourceId:source.sourceId,sourceType:source.type,startAnchorId:sourceReverse?source.endAnchorId:source.startAnchorId,endAnchorId:sourceReverse?source.startAnchorId:source.endAnchorId}:{} )});
 }
 return {status:issues.length?'PARTIAL':'COMPLETE',rows,issues};
}
