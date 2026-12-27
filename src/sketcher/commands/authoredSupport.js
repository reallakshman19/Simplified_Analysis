import {connectionIndex,rigidSpan} from './connectionIndex.js';
import {stationWitness,commitStation} from './routeStation.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
const axes=['X','Y','Z'],dofs=['x','y','z','rx','ry','rz'];
const kinds=['ANCHOR','REST','GUIDE','LINE_STOP','HOLD_DOWN','SPRING'];
const value=v=>v==null||typeof v==='string'&&!v.trim()?null:Number(v);
const nonnegative=v=>Number.isFinite(v)&&v>=0;
const sourceOwnedNode=n=>!!(n?.meta?.sourceSupportRecords?.length||n?.meta?.sourceSupportEvidence?.length||n?.meta?.uxmlSupportRecords?.length||n?.sourceComponentUid);
const ownsSource=n=>sourceOwnedNode(n)||!!(n?.meta?.internalPort||n?.meta?.catalogueTeeGroup);
const existing=n=>!!(n?.authoredSupport||n?.meta?.authoredSupport||n?.support||n?.supportType&&n.supportType!=='free'||['anchor','rest','support','guide','spring'].includes(n?.type)||Object.values(n?.restraint??{}).some(Boolean));
const srcSpan=s=>!!(s?.sourceComponentUid||s?.properties?.sourceComponentUid||s?.properties?.sourceBranchId);
const flags=(...held)=>Object.fromEntries(dofs.map(k=>[k,held.includes(k)]));
export function supportLaw(input,verticalAxis='Z'){
 const kind=input?.kind,axis=input?.axis,tag=String(input?.tag??'').trim(),up=String(verticalAxis).toUpperCase();
 if(!kinds.includes(kind)||!axes.includes(up)||!tag||tag.length>120)return null;
 if(kind!=='ANCHOR'&&!axes.includes(axis))return null;
 const positiveGap=value(input.positiveGap),negativeGap=value(input.negativeGap),friction=value(input.friction),rate=value(input.rate),preload=value(input.preload);
 if([positiveGap,negativeGap,friction,rate,preload].some(v=>v!==null&&!nonnegative(v))||friction>1)return null;
 const law={version:1,kind,tag,verticalAxis:up,...(kind!=='ANCHOR'?{axis}:{}),positiveGap_mm:positiveGap,negativeGap_mm:negativeGap,frictionCoefficient:friction,springRate_N_per_mm:rate,preload_N:preload};
 let projection=null,reason='Explicit law is retained; native solver does not have an exact mapping for these independent contact directions.';
 const noSpring=rate===null&&preload===null;
 if(kind==='ANCHOR'&&positiveGap===null&&negativeGap===null&&friction===null&&noSpring)projection={type:'anchor',supportType:'anchor',restraint:flags(...dofs)};
 // Native PCD uses upward normal and a single normal clearance; not a general signed law.
 if(kind==='REST'&&axis===up&&positiveGap===null&&nonnegative(negativeGap)&&friction!==null&&noSpring)
  projection={type:'support',supportType:'support',restraint:flags(axis.toLowerCase()),gap_mm:negativeGap,frictionFactor:friction};
 // A zero-clearance two-way restraint on one explicitly selected non-vertical axis.
 if(['GUIDE','LINE_STOP'].includes(kind)&&positiveGap===0&&negativeGap===0&&friction===0&&noSpring&&axis!==up)
  projection={type:'guide',supportType:'guide',restraint:flags(axis.toLowerCase()),gap_mm:0,frictionFactor:0};
 if(kind==='SPRING'&&axis===up&&rate>0&&preload>0&&positiveGap===null&&negativeGap===null&&friction===null)
  projection={type:'spring',supportType:'spring',restraint:flags(axis.toLowerCase()),spring_N_per_mm:rate,spring_preload_N:preload};
 if(kind==='SPRING'&&!(rate>0&&preload>0))reason='Positive reviewed spring rate and installed preload required; zero and missing are not interchangeable.';
 return {law,projection,status:projection?'NATIVE_MAPPING':'HOLD',reason:projection?'Exact native fields mapped; method-specific qualification remains separate.':reason};
}
const targetNode=(node,review,station)=>({...node,...(review.projection??{type:'free',supportType:'free',restraint:flags()}),supportTag:review.law.tag,meta:{...node.meta,authoredSupport:{...review,station}}});
function prepare(state,target,input,verticalAxis){
 if(state.interactionMode==='view'||state.sourceModel||!target)return null;
 let review=supportLaw(input,verticalAxis);if(!review)return null;
 const idx=connectionIndex(state.segments);
 if(Object.values(state.nodes).some(n=>n.supportTag===review.law.tag))return null;
 const checkDirection=spans=>{
  if(!['GUIDE','LINE_STOP'].includes(review.law.kind))return;
  const i=axes.indexOf(review.law.axis),directions=spans.filter(s=>!rigidSpan(s)).map(s=>{const v=state.nodes[s.endNode].pos.map((x,j)=>x-state.nodes[s.startNode].pos[j]);return Math.abs(v[i])/Math.hypot(...v);});
  const valid=directions.length&&directions.every(d=>review.law.kind==='GUIDE'?d<1e-8:Math.abs(d-1)<1e-8);
  if(!valid)review={...review,status:'HOLD',projection:null,reason:'Selected global restraint axis is not the verified transverse/longitudinal pipe direction.'};
 };
 if(target.nodeId){const n=state.nodes[target.nodeId],incident=idx.byNode.get(target.nodeId)||[];
  if(!n||ownsSource(n)||existing(n)||!incident.some(s=>!rigidSpan(s))||incident.some(srcSpan))return null;
  checkDirection(incident);return {review,position:n.pos,station:{nodeId:target.nodeId,position:[...n.pos]},nodeId:target.nodeId};}
 const s=idx.byId.get(target.segmentId);if(!s||srcSpan(s)||sourceOwnedNode(state.nodes[s.startNode])||sourceOwnedNode(state.nodes[s.endNode]))return null;
 const w=stationWitness(state,target.segmentId,{distanceMm:target.distanceMm,datum:target.datum});if(!w)return null;
 // A coincident station already owns the physical port; never create a duplicate.
 if(Object.values(state.nodes).some(n=>Math.hypot(...n.pos.map((v,i)=>v-w.position[i]))<=1e-6))return null;
 checkDirection([s]);return {review,position:w.position,station:{segmentId:s.id,fromStart_mm:w.distanceMm,fromEnd_mm:w.fromEndMm,position:[...w.position]},w};
}
export function previewAuthoredSupport(state,target,input,verticalAxis){
 const p=prepare(state,target,input,verticalAxis);return p?{...p,target:structuredClone(target),input:structuredClone(input),verticalAxis,nodes:state.nodes,segments:state.segments,revision:state.modelRevision,epoch:state.interactionEpoch}:null;
}
export function commitAuthoredSupport(state,p){
 if(!p||p.nodes!==state.nodes||p.segments!==state.segments||p.revision!==state.modelRevision||p.epoch!==state.interactionEpoch)return null;
 const q=prepare(state,p.target,p.input,p.verticalAxis);if(!q||JSON.stringify(q.review)!==JSON.stringify(p.review)||JSON.stringify(q.station)!==JSON.stringify(p.station))return null;
 if(q.nodeId){const tx=multiSpanTransaction(state,[],{[q.nodeId]:targetNode(state.nodes[q.nodeId],q.review,q.station)});return tx?{...tx,selectedNodeId:q.nodeId}:null;}
 const tx=commitStation(state,q.w);if(!tx)return null;const id=tx.selectedNodeId;
 return {...tx,nodes:{...tx.nodes,[id]:targetNode(tx.nodes[id],q.review,{...q.station,nodeId:id})}};
}
export function authoredSupportHolds(nodes,verticalAxis,segments=[]){
 const idx=connectionIndex(segments);
 return Object.entries(nodes).flatMap(([id,n])=>{const r=n.meta?.authoredSupport;if(!r)return [];
  const law=r.law,projection=r.projection;
  const current=idx.byNode.get(id)||[];
  const directionInvalid=segments.length&&['GUIDE','LINE_STOP'].includes(law.kind)&&!current.filter(s=>!rigidSpan(s)).every(s=>{const v=nodes[s.endNode].pos.map((x,i)=>x-nodes[s.startNode].pos[i]),d=Math.abs(v[axes.indexOf(law.axis)])/Math.hypot(...v);return law.kind==='GUIDE'?d<1e-8:Math.abs(d-1)<1e-8;});
  const reason=r.status!=='NATIVE_MAPPING'?r.reason:law.verticalAxis!==String(verticalAxis).toUpperCase()?'Project vertical axis changed since support review.':segments.length&&!current.length?'Support station no longer has a live member.':directionInvalid?'Pipe axis changed since directional review.':!projection||Object.entries(projection).some(([k,v])=>JSON.stringify(n[k])!==JSON.stringify(v))?'Native support fields no longer match the reviewed law.':null;
  return reason?[{id,reason}]:[];
 });
}
