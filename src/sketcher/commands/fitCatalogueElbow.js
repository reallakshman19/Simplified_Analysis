import {retainedPipeProperties} from './pipeMassCustody.js';
import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
const EPS=1e-6;
const finite=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const norm=v=>Math.hypot(...v);
const along=(p,u,d)=>p.map((x,i)=>x+d*u[i]);
const unit=v=>v.map(x=>x/norm(v));
const type=s=>s.properties?.type??s.type;
const support=n=>!!(n.support||n.supportType||Object.keys(n.restraint??{}).length||n.meta?.sourceSupportRecords?.length||n.meta?.uxmlSupportRecords?.length||n.meta?.sourceSupportEvidence?.length||n.meta?.supportComponentUids?.length||['anchor','guide','support','rest','spring','lineStop'].includes(n.type));
const sourcePort=n=>!!(n.meta?.uxmlElbows?.length||n.meta?.sourceTopology||n.meta?.sourceRoles?.length||n.meta?.sourcePortId||n.meta?.sourceNodeId);
const owned=s=>!!(s.sourceComponentUid||s.properties?.sourceComponentUid||s.properties?.sourceRecordId||s.properties?.sourceElbowArc||s.properties?.editedElbowArc);
const schedule=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,'');
function sourceOwnedIds(sourceModel){
  const ids=new Set();
  for(const r of sourceModel?.records??[])for(const id of r.entityIds??[])ids.add(id);
  for(const l of sourceModel?.links??[]){
    for(const id of [l.canonicalSourceNode,l.sourceNode,l.canonicalTargetNode,l.targetNode])if(id)ids.add(id);
    for(const p of l.nearestReferencedPorts??[])for(const id of [p.canonicalId,p.id])if(id)ids.add(id);
  }
  return ids;
}

// Preview only: a true circular tangent bend for an authored pipe corner.
// The pipe IDs survive; the old corner is arrival and the new node departure.
// Refuse source-owned geometry rather than silently replace an imported port.
export function previewCatalogueElbow(state,nodeId,result){
  const row=result?.row,q=result?.query,n=state.nodes[nodeId];
  const angleDeg=q?.componentType==='ELBOW_90'?90:q?.componentType==='ELBOW_45'?45:null;
  if(!angleDeg||!row||!n||!finite(n.pos)||state.interactionMode==='view'||support(n)||sourcePort(n)||!['free','elbow'].includes(n.type||'free'))return null;
  if(row.angle_deg!=null&&Number(row.angle_deg)!==angleDeg||row.componentType&&row.componentType!==q.componentType)return null;
  const cutbackMm=row.c2e_mm,od=row.od_mm,theta=angleDeg*Math.PI/180,radiusMm=cutbackMm/Math.tan(theta/2),arcLengthMm=radiusMm*theta;
  if(![cutbackMm,od,radiusMm,arcLengthMm].every(Number.isFinite)||!(cutbackMm>EPS&&radiusMm>od/2&&od>0))return null;
  const index=connectionIndex(state.segments),spans=index.byNode.get(nodeId)||[],sourceIds=sourceOwnedIds(state.sourceModel);
  if(sourceIds.has(nodeId)||spans.length!==2||spans.some(s=>type(s)!=='PIPE'||s.properties?.componentLengthBasis||owned(s)||sourceIds.has(s.id)))return null;
  const match=s=>{const p=s.properties||{},dn=Number(p.pipe?.dn_mm??p.dn_mm??p.bore??s.bore),nps=Number(p.pipe?.nps??p.nps),pipeOd=Number(p.pipe?.od_mm??p.od_mm);return (dn>0||nps>0)&&(!(dn>0)||dn===Number(row.dn))&&(!(nps>0)||nps===Number(q.nps))&&(!(pipeOd>0)||Math.abs(pipeOd-od)<=EPS);};
  if(!spans.every(match)||spans.some(s=>[s.properties?.pipe?.schedule,s.properties?.schedule].filter(v=>schedule(v)).some(v=>schedule(v)!==schedule(q.schedule))))return null;
  const branches=spans.map(s=>s.properties?.sourceBranchId??s.sourceBranchId??null);
  if(branches[0]!==branches[1])return null;
  const other=spans.map(s=>s.startNode===nodeId?s.endNode:s.startNode),v=n.pos;
  if(new Set(other).size!==2||other.some(id=>!finite(state.nodes[id]?.pos)||id===nodeId||sourceIds.has(id)||sourcePort(state.nodes[id])))return null;
  const rays=other.map(id=>sub(state.nodes[id].pos,v)),lengths=rays.map(norm);
  if(lengths.some(l=>!(l>cutbackMm+EPS)))return null;
  const [u,w]=rays.map(unit);
  if(Math.abs(dot(u,w)+Math.cos(theta))>1e-8)return null;
  // Inward normal to leg 0 in the bend plane. This yields exact C2E, radius
  // and arc length without using rounded (possibly inconsistent) developed length.
  const inward=unit(w.map((x,i)=>x-dot(u,w)*u[i]));
  const arrival=along(v,u,cutbackMm),departure=along(v,w,cutbackMm),center=along(arrival,inward,radiusMm);
  if(Math.abs(norm(sub(departure,center))-radiusMm)>EPS||Math.abs(dot(sub(departure,center),w))>EPS)return null;
  // Never consume a detached but explicitly located support or source port in
  // either cutback zone. Existing adjacent fitted bends already reduced the
  // retained leg lengths, so a second fitting cannot outweigh that clearance.
  for(const [id,node] of Object.entries(state.nodes)){
    if(id===nodeId||other.includes(id)||!finite(node.pos))continue;
    const delta=sub(node.pos,v);
    if([arrival,departure].some(p=>norm(sub(node.pos,p))<=EPS))return null;
    if((support(node)||sourcePort(node)||sourceIds.has(id))&&[u,w].some(ray=>{const d=dot(delta,ray);return d>=-EPS&&d<=cutbackMm+EPS&&norm(delta.map((x,i)=>x-d*ray[i]))<=EPS;}))return null;
  }
  const arc={arrival,departure,center,radius:radiusMm,od,start:unit(sub(arrival,center)),end:unit(sub(departure,center)),sweep:theta,basis:'CATALOGUE_CENTER_TO_END'};
  const legs=spans.map((s,i)=>({id:s.id,farNodeId:other[i],lengthMm:lengths[i],retainedLengthMm:lengths[i]-cutbackMm}));
  return {nodeId,result:structuredClone(result),angleDeg,cutbackMm,radiusMm,arcLengthMm,arrival,departure,arc,legs,nodes:state.nodes,segments:state.segments,revision:state.modelRevision,epoch:state.interactionEpoch,sourceModel:state.sourceModel};
}
export function commitCatalogueElbow(state,preview){
  if(!preview||state.nodes!==preview.nodes||state.segments!==preview.segments||state.modelRevision!==preview.revision||state.interactionEpoch!==preview.epoch||state.sourceModel!==preview.sourceModel||state.interactionMode==='view')return null;
  // Recompute rather than trusting mutable preview geometry as an edit command.
  const plan=previewCatalogueElbow(state,preview.nodeId,preview.result);if(!plan||plan.angleDeg!==preview.angleDeg||plan.cutbackMm!==preview.cutbackMm||plan.radiusMm!==preview.radiusMm)return null;
  const {nodeId,result,arcLengthMm,cutbackMm,arc,legs}=plan,row=result.row,q=result.query,n=state.nodes[nodeId];
  const index=connectionIndex(state.segments),spans=legs.map(l=>index.byId.get(l.id));
  let k=1;while(state.nodes[nodeId+'-bend-port-'+k]||index.byId.has(nodeId+'-bend-'+k))k++;
  const portId=nodeId+'-bend-port-'+k,bendId=nodeId+'-bend-'+k;
  const branch=spans[0].properties?.sourceBranchId??spans[0].sourceBranchId??null,meta={...(n.meta||{}),derivedFromCorner:nodeId};
  const secondMeta={derivedFromCorner:nodeId,...(branch?{sourceBranchId:branch}:{})};
  const p0=spans[0].properties||{},section={...p0.pipe,od_mm:arc.od,nps:q.nps,dn_mm:Number(row.dn),schedule:q.schedule};
  const bend={id:bendId,startNode:nodeId,endNode:portId,type:'ELBOW',length:arcLengthMm,properties:{type:'ELBOW',componentType:q.componentType,...(q.componentType==='ELBOW_45'?{componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'}:{}),componentLengthBasis:'CATALOGUE_BEND_ARC',componentLength_mm:arcLengthMm,od_mm:arc.od,bore:Number(row.dn),nps:q.nps,schedule:q.schedule,material:p0.material,wall_mm:p0.pipe?.wall_mm??p0.wall_mm,pipe:section,componentWeight_kg:row.componentWeight_kg??null,catalogueRecord:row,catalogueQuery:q,propertySource:result.source,sourceElbowArc:arc,cutbackMm,...(branch?{sourceBranchId:branch}:{}),derivedFromCorner:nodeId}};
  const edit=(s,i)=>({...s,...(s.startNode===nodeId?{startNode:i?portId:nodeId}:{endNode:i?portId:nodeId}),length:legs[i].retainedLengthMm,properties:retainedPipeProperties(s.properties,legs[i].retainedLengthMm/legs[i].lengthMm)});
  const tx=multiSpanTransaction(state,[{id:spans[0].id,segments:[edit(spans[0],0),bend]},{id:spans[1].id,segments:[edit(spans[1],1)]}],{[nodeId]:{...n,type:'free',pos:arc.arrival,meta},[portId]:{type:'free',pos:arc.departure,meta:secondMeta}});
  return tx?{...tx,selectedSegmentId:bendId}:null;
}
// Backwards-compatible explicit one-shot fitting action; never auto-fits.
export function fitCatalogueElbow(state,nodeId,result){return commitCatalogueElbow(state,previewCatalogueElbow(state,nodeId,result));}
