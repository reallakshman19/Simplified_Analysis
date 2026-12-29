// Publish existing settled mesh DOFs, not a new solve or interpolated extrema.
// Explicit physical owner stations, actual points, and continuity evidence.
const vector=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>Math.hypot(...a);
const near=(a,b,tol)=>vector(a,3)&&vector(b,3)&&norm(sub(a,b))<=tol;
export function arcMovementStations(input,frame,maxStations=20000){
 const results=frame?.results,arcs=(input.geometry?.segments??[]).filter(s=>s.meta?.arc),out=[],issues=[];
 if(!results||results.contactConverged===false)return {rows:[],issues:[],status:'NOT_SETTLED'};
 const points=new Map(input.geometry.nodes.map(n=>[n.id,[n.x,n.y,n.z]]));let count=0;
 for(const a of arcs){
  const arc=a.meta.arc,mesh=results.componentMesh?.[a.id],start=points.get(a.startNodeId),end=points.get(a.endNodeId);
  const rows=mesh?.stations??[],radial=vector(start,3)&&vector(arc.centerMm,3)?sub(start,arc.centerMm):null,radius=radial?norm(radial):NaN,L=radius*arc.sweepRad,tol=Math.max(1e-6,1e-8*radius);
  if(mesh?.kind!=='CIRCULAR_ARC_MESH'||!rows.length||!Array.isArray(mesh.children)||mesh.children.length!==rows.length||new Set(rows.map(x=>x.childId)).size!==rows.length||!Number.isFinite(mesh.lengthMm)||rows.length+1>maxStations-count||!Number.isFinite(L)||!(L>0)||!vector(arc.normal,3)||Math.abs(norm(arc.normal)-1)>1e-8||Math.abs(dot(radial,arc.normal))>tol||Math.abs(mesh.lengthMm-L)>tol){issues.push({id:a.id,reason:'Unverified or bounded arc mesh'});continue;}
  const tangent=cross(arc.normal,radial),at=t=>arc.centerMm.map((v,i)=>v+radial[i]*Math.cos(arc.sweepRad*t)+tangent[i]*Math.sin(arc.sweepRad*t));
  if(!near(at(1),end,tol)){issues.push({id:a.id,reason:'Analytical arc end mismatch'});continue;}
  const stations=[];let bad=false,prevMm=0,prevNode=null;
  for(const [i,row] of rows.entries()){
   const el=results.elementResults?.[row.childId],ids=row.reversed?[el?.endNodeId,el?.startNodeId]:[el?.startNodeId,el?.endNodeId];
   if(!el||!mesh.children?.includes(row.childId)||!Number.isFinite(row.startMm)||!Number.isFinite(row.endMm)||row.endMm<=row.startMm||Math.abs(row.startMm-prevMm)>tol||row.endMm>L+tol||i&&ids[0]!==prevNode||!i&&ids[0]!==a.startNodeId||i===rows.length-1&&ids[1]!==a.endNodeId){bad=true;break;}
   for(const j of i===0?[0,1]:[1]){
    const mm=j?row.endMm:row.startMm,t=Math.max(0,Math.min(1,mm/L)),n=results.nodeResults?.[ids[j]];
    if(!n||!near(n.pointMm,at(t),tol)||!vector(n.displacement,6)){bad=true;break;}
    stations.push({id:ids[j],t,mm,point:n.pointMm,displacement:n.displacement});
   }
   prevMm=row.endMm;prevNode=ids[1];if(bad)break;
  }
  if(bad||Math.abs(prevMm-L)>tol||stations.length<3||new Set(stations.map(x=>x.id)).size!==stations.length){issues.push({id:a.id,reason:'Station ownership, coordinates or mesh DOF unavailable'});continue;}
  const sourceAnchors=a.meta.elbow?.sourceTangentAnchors;
  if(Array.isArray(sourceAnchors)&&sourceAnchors.length===2){stations[0].sourceAnchorId=sourceAnchors[0];stations.at(-1).sourceAnchorId=sourceAnchors[1];}
  count+=stations.length;out.push({id:a.id,cornerId:a.meta.elbow?.corner??null,sourceId:a.meta.elbow?.sourceElbowId??null,source:a.meta.elbow?.source??null,startNodeId:a.startNodeId,endNodeId:a.endNodeId,start,end,center:arc.centerMm,normal:arc.normal,sweep:arc.sweepRad,radius,lengthMm:L,stations});
 }
 return {status:issues.length?'PARTIAL':'COMPLETE',rows:out,issues};
}
