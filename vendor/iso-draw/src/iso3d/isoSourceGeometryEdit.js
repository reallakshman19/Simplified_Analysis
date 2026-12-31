/** Reconcile physical source points against actual editor-node translations, without regenerating identity. */
const byId=xs=>new Map(xs.map(x=>[x.id,x]));
const xyz=n=>[n.x,n.y,n.z];
const point=a=>Array.isArray(a)?a:[a?.x,a?.y,a?.z];
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const mul=(a,n)=>a.map(x=>x*n);
const norm=a=>Math.hypot(...a);
const close=(a,b,t=.002)=>norm(sub(a,b))<=t;
const zero=[0,0,0];
const finite=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
function shiftPoint(p,d){const x=point(p);if(!finite(x))return p;const q=add(x,d);return Array.isArray(p)?q:{...p,x:q[0],y:q[1],z:q[2]};}
const agree=ds=>ds.length&&ds.every(d=>close(d,ds[0]))?ds[0]:null;
const unchanged=d=>close(d,zero,1e-8);
export function isoSourceAxisStation(a,b,p){const v=sub(b,a),L=norm(v);if(!(L>0))return null;const d=sub(p,a),s=d.reduce((sum,x,i)=>sum+x*v[i],0)/L;
 return s>=-.002&&s<=L+.002&&close(p,add(a,mul(v,s/L)))?{length:L,station:Math.max(0,Math.min(L,s))}:null;
}
export function updateIsoSourceSupportAttachment(c, fraction){
 for(const r of [c?.rawAttributes,c?.derived?.engineeringAttributes]){
  const raw=r?.['ENGINEERING-ATTACHMENT'];if(!raw)continue;
  let o;try{o=typeof raw==='string'?JSON.parse(raw):structuredClone(raw);}catch{return false;}
  if(!Number.isFinite(o.fraction))continue;
  if(Math.abs(o.fraction-fraction)>1e-9){o.fraction=fraction;r['ENGINEERING-ATTACHMENT']=typeof raw==='string'?JSON.stringify(o):o;}
 }return true;
}
export function reconcilePhysicalSourceGeometry(source,doc,moved){
 const graph=structuredClone(source.graph),lossIds=[];
 if(!moved.size)return {graph,doc,lossIds};
 // Coordinates beyond this explicit mm profile retain the existing loss receipt rather than guess metadata units.
 if(source.scale!==1)return {lossIds:[...moved]};
 const oldNodes=byId(source.nodes),newNodes=byId(doc.nodes),anchors=byId(graph.anchors);
 const sourceComponents=byId(graph.components),oldSegments=byId(source.segments),sourceSegments=byId(graph.segments),mappedNodes=new Set(Object.values(source.anchors));
 const nodeDelta=id=>oldNodes.has(id)&&newNodes.has(id)?sub(xyz(newNodes.get(id)),xyz(oldNodes.get(id))):null;
 const componentSegments=new Map();
 for(const s of source.segments){const id=s.meta?.sourceComponentId;if(!id)continue;const l=componentSegments.get(id)??[];l.push(s);componentSegments.set(id,l);}
 const anchorDeltas=new Map();
 for(const a of graph.anchors){const id=source.anchors[a.id],d=id?nodeDelta(id):null;if(d)anchorDeltas.set(a.id,d);}
 // Design intersection is not a physical tangent node. Reconstruct only from an explicitly owned translated elbow.
 const cornerOwners=[];
 for(const c of graph.components.filter(c=>c.type==='ELBOW')){
  const aa=c.anchorIds.map(id=>anchors.get(id)),tangent=aa.filter(a=>['EP1','EP2'].includes(a?.role));
  const d=agree(tangent.map(a=>anchorDeltas.get(a.id)).filter(Boolean));
  const owner=componentSegments.get(c.id)??[];
  if(!d||tangent.length!==2||!tangent.every(a=>anchorDeltas.has(a.id))||!owner.length||
     !owner.every(s=>[s.startNodeId,s.endNodeId].every(n=>close(nodeDelta(n)??[Infinity,0,0],d)))){if(tangent.some(a=>!unchanged(anchorDeltas.get(a.id)??zero)))lossIds.push(c.id);continue;}
  const cp=aa.find(a=>a.role==='CP');if(!cp)continue;
  anchorDeltas.set(cp.id,d);
  const raw=c.rawAttributes??{};
  cornerOwners.push({point:point(cp.point),delta:d,route:raw.ROUTE_ID,segments:[raw.PREV_SEGMENT_ID,raw.NEXT_SEGMENT_ID]});
 }
 // Parent design endpoint at a trimmed corner: resolve with its source route + segment IDs, not global coordinate coincidence.
 for(const c of graph.components.filter(c=>c.type==='PIPE')){
  const raw=c.rawAttributes??{};
  for(const aid of c.anchorIds){if(anchorDeltas.has(aid))continue;const a=anchors.get(aid);
   const candidates=cornerOwners.filter(x=>x.route&&x.route===raw.ROUTE_ID&&x.segments.includes(raw.SEGMENT_ID)&&close(x.point,point(a.point)));
   if(candidates.length===1)anchorDeltas.set(aid,candidates[0].delta);
  }
 }
 const changedParents=new Set(),changedRigids=new Set(),translations=new Map();
 for(const c of graph.components){
  const ss=componentSegments.get(c.id)??[],ids=c.anchorIds??[];
  const ds=ids.map(id=>anchorDeltas.get(id)),eds=ss.flatMap(s=>[nodeDelta(s.startNodeId),nodeDelta(s.endNodeId)]);
  const changed=[...ds,...eds].some(d=>d&&!unchanged(d));
  if(!changed)continue;
  if(ds.some(d=>!d)||eds.some(d=>!d)){lossIds.push(c.id);continue;}
  const rigidShift=agree([...ds,...eds]);
  if(rigidShift){translations.set(c.id,rigidShift);continue;}
  // A single explicitly edited rigid span can change length along its existing axis.
  const rigid=ss.length===1 && ss[0].type==='RIGID' && doc.segments.some(s=>s.id===ss[0].id && s.meta?.installedLengthSource==='manual');
  if(ids.length!==2 || !rigid && (c.type!=='PIPE'||!ss.length||ss.some(s=>s.type!=='PIPE'))){lossIds.push(c.id);continue;}
  const [a,b]=ids.map(id=>add(point(anchors.get(id).point),anchorDeltas.get(id)));
  const oldAxis=sub(point(anchors.get(ids[1]).point),point(anchors.get(ids[0]).point)),axis=sub(b,a);
  if(!(norm(oldAxis)>0&&norm(axis)>0)||!close(mul(axis,1/norm(axis)),mul(oldAxis,1/norm(oldAxis)),1e-7)||
     !ss.every(s=>[s.startNodeId,s.endNodeId].every(id=>isoSourceAxisStation(a,b,xyz(newNodes.get(id)))))){lossIds.push(c.id);continue;}
  changedParents.add(c.id);
  if(rigid)changedRigids.add(c.id);
 }
 // No unaccounted moved editor node: a source virtual position can follow its fully translated physical owners.
 for(const id of moved){
  if(mappedNodes.has(id))continue;
  const owners=source.segments.filter(s=>s.startNodeId===id||s.endNodeId===id);
  if(!owners.length||owners.some(s=>!translations.has(s.meta?.sourceComponentId)&&!changedParents.has(s.meta?.sourceComponentId)))lossIds.push(id);
 }
 // The only permitted metadata delta here is a rigid arc center shift verified against both endpoint deltas.
 const normalized=doc.segments.map(s=>{
  const prior=oldSegments.get(s.id),arc=prior?.meta?.arc;if(!arc||!s.meta?.arc)return s;
  const d=agree([nodeDelta(prior.startNodeId),nodeDelta(prior.endNodeId)].filter(Boolean));
  if(!d||!close(s.meta.arc.centerMm,add(arc.centerMm,d))){lossIds.push(s.id);return s;}
  return {...s,meta:{...s.meta,arc:{...s.meta.arc,centerMm:arc.centerMm}}};
 });
 if(lossIds.length)return {lossIds};
 for(const a of graph.anchors){const d=anchorDeltas.get(a.id);if(d&&!unchanged(d))a.point=shiftPoint(a.point,d);}
 for(const c of graph.components){
  const d=translations.get(c.id);if(!d||unchanged(d))continue;
  for(const target of [c.rawAttributes,c.derived?.engineeringAttributes])for(const key of ['point','ep1','ep2','cp','bp']){
   if(target?.[key]!=null)target[key]=shiftPoint(target[key],d);
  }
  const outlet=c.derived?.engineeringOutletHost;
  if(outlet?.centerlinePointMm){
   const host=translations.get(outlet.hostComponentId);
   if(!host||!close(host,d)){lossIds.push(c.id);continue;}
   outlet.centerlinePointMm=shiftPoint(outlet.centerlinePointMm,d);
  }
  const annotations=c.derived?.sourceAnnotations;
  // Source annotations with actual world coordinate locations need an explicit transform contract.
  if(annotations?.squarePos!=null||annotations?.circleCoord!=null)lossIds.push(c.id);
 }
 for(const s of graph.segments.filter(s=>changedParents.has(s.componentId))){
  const rigid=changedRigids.has(s.componentId);
  const unit=String(s.lengthUnit ?? (rigid?graph.units.length:'')).toUpperCase();
  if((s.type!=='PIPE_AXIS' && !(rigid && s.type==='RIGID_AXIS')) || unit!==String(graph.units.coordinates).toUpperCase()){lossIds.push(s.id);continue;}
  s.length=norm(sub(point(anchors.get(s.endAnchorId).point),point(anchors.get(s.startAnchorId).point)));
  if(rigid && !s.lengthUnit)s.lengthUnit=graph.units.length;
 }
 for(const sup of graph.supports){
  const d=anchorDeltas.get(sup.supportAnchorId)??zero;
  for(const h of sup.hostCandidates??[]){
   const host=sourceSegments.get(h.segmentId);
   if(!host||(!changedParents.has(host.componentId)&&!translations.has(host.componentId)&&unchanged(d)))continue;
   if(h.confidence!=='EXPLICIT_ENGINEERING'||host.type!=='PIPE_AXIS'){lossIds.push(sup.id);continue;}
   const a=anchors.get(host.startAnchorId),b=anchors.get(host.endAnchorId),p=anchors.get(sup.supportAnchorId);
   const r=a&&b&&p?isoSourceAxisStation(point(a.point),point(b.point),point(p.point)):null;
   if(!r){lossIds.push(sup.id);continue;}
   if(Math.abs(h.stationMm-r.station)>1e-9)h.stationMm=r.station;
   if(!updateIsoSourceSupportAttachment(sourceComponents.get(sup.componentId),r.station/r.length))lossIds.push(sup.id);
  }
 }
 // An outlet on a stretched host needs more than translation (station/shell-length basis changes).
 for(const c of graph.components){const host=c.derived?.engineeringOutletHost?.hostComponentId;if(changedParents.has(host))lossIds.push(c.id);}
 return lossIds.length?{lossIds}:{graph,doc:{...doc,segments:normalized},lossIds};
}
