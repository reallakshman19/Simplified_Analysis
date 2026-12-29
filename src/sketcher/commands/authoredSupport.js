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

const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const finitePoint=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const directionMatches=(kind,axis,spans,nodes)=>{
 if(!['GUIDE','LINE_STOP'].includes(kind))return true;
 const i=axes.indexOf(axis),straight=spans.filter(s=>!rigidSpan(s));
 return i>=0&&straight.length>0&&straight.every(s=>{
  const a=nodes[s.startNode]?.pos,b=nodes[s.endNode]?.pos;if(!finitePoint(a)||!finitePoint(b))return false;
  const v=b.map((x,j)=>x-a[j]),L=Math.hypot(...v);if(!(L>1e-6))return false;
  const d=Math.abs(v[i])/L;return kind==='GUIDE'?d<1e-8:Math.abs(d-1)<1e-8;
 });
};
const toInput=r=>({id:r.id,kind:r.kind,axis:r.axis,positiveGap:r.positiveGap_mm,negativeGap:r.negativeGap_mm,friction:r.frictionCoefficient,rate:r.springRate_N_per_mm,preload:r.preload_N});
export function supportDraft(review){
 if(!review?.law)return null;const l=review.law;if(l.version===2&&(!Array.isArray(l.rows)||l.rows.some(r=>!r||typeof r!=='object')))return null;
 return {tag:l.tag,rows:l.version===2?l.rows.map(toInput):[toInput({...l,id:'R1'})],nextRowNumber:l.nextRowNumber??2};
}
// One support owner, one exact node, separately identified signed law rows.
// A mixed contact/spring/hold-down stack cannot be silently reduced to a legacy
// single native contact law. Only independent zero-clearance bilateral global
// guide/stop axes have an exact combined native flag projection.
export function multiSupportLaw(input,verticalAxis,spans=[],nodes={}){
 const tag=String(input?.tag??'').trim(),up=String(verticalAxis).toUpperCase(),rows=input?.rows;
 if(!tag||tag.length>120||!axes.includes(up)||!Array.isArray(rows)||!rows.length||rows.length>12)return null;
 const ids=new Set(),occupied=new Set(),entries=[];
 for(const raw of rows){
  if(!raw||typeof raw.id!=='string'||!/^R[1-9][0-9]{0,5}$/.test(raw.id)||ids.has(raw.id))return null;
  ids.add(raw.id);
  for(const k of ['positiveGap','negativeGap','friction','rate','preload'])if(raw[k]!=null&&typeof raw[k]!=='number'&&typeof raw[k]!=='string')return null;
  const r=supportLaw({...raw,tag},up);if(!r)return null;
  const {law,...review}=r;
  if(law.kind==='ANCHOR'&&rows.length!==1)return null;
  // A spring consumes the entire axis; an unspecified contact face overlaps
  // neither assumed direction, but blocks another row on that axis.
  const faces=law.kind==='ANCHOR'?['ANCHOR']:law.kind==='SPRING'||law.positiveGap_mm===null&&law.negativeGap_mm===null?[law.axis+'+',law.axis+'-']:[
    ...(law.positiveGap_mm!==null?[law.axis+'+']:[]),...(law.negativeGap_mm!==null?[law.axis+'-']:[])];
  if(faces.some(f=>occupied.has(f)))return null;faces.forEach(f=>occupied.add(f));
  const verified=directionMatches(law.kind,law.axis,spans,nodes);
  entries.push({row:{id:raw.id,kind:law.kind,...(law.axis?{axis:law.axis}:{}),positiveGap_mm:law.positiveGap_mm,negativeGap_mm:law.negativeGap_mm,frictionCoefficient:law.frictionCoefficient,springRate_N_per_mm:law.springRate_N_per_mm,preload_N:law.preload_N},projection:verified?review.projection:null,status:verified?review.status:'HOLD',reason:verified?review.reason:'Global axis is not the verified transverse/longitudinal live pipe direction.'});
 }
 const minNext=Math.max(...entries.map(e=>Number(e.row.id.slice(1))))+1;
 const nextRowNumber=input.nextRowNumber==null?minNext:input.nextRowNumber;
 if(!Number.isInteger(nextRowNumber)||nextRowNumber<minNext||nextRowNumber>1000000)return null;
 const law={version:2,kind:'MULTI',tag,verticalAxis:up,rows:entries.map(e=>e.row),nextRowNumber};
 let projection=null,reason='The independent laws are retained; this mixed contact/spring stack has no exact native single-law mapping.';
 if(entries.length===1&&entries[0].projection){projection=entries[0].projection;}
 else if(entries.length===1){reason=entries[0].reason;}
 else if(entries.every(e=>e.projection&&['GUIDE','LINE_STOP'].includes(e.row.kind))&&new Set(entries.map(e=>e.row.axis)).size===entries.length){
  projection={type:'guide',supportType:'guide',restraint:flags(...entries.map(e=>e.row.axis.toLowerCase())),gap_mm:0,frictionFactor:0};
 }
 if(entries.some(e=>e.status==='HOLD'))reason=entries.filter(e=>e.status==='HOLD').map(e=>e.row.id+': '+e.reason).join(' ');
 return {law,projection,status:projection?'NATIVE_MAPPING':'HOLD',reason:projection?'Exact independent compatible native fields mapped; method-specific qualification remains separate.':reason,rowReviews:entries.map(e=>({id:e.row.id,status:e.status,reason:e.reason}))};
}
const currentOwner=(nodeId,position,spans)=>({nodeId,position:[...position],hostSegmentIds:spans.map(s=>s.id).sort()});
const explicitClear=(node,review,station)=>{
 const next={...node};for(const k of ['gap_mm','frictionFactor','spring_N_per_mm','spring_preload_N','bilateralVerticalAxis','support'])delete next[k];
 // Legacy nested fields must not resurrect the old working projection after replacement.
 if(next.properties){next.properties={...next.properties};for(const k of ['gap_mm','frictionFactor','spring_N_per_mm','spring_preload_N','supportType','restraint','bilateralVerticalAxis','support'])delete next.properties[k];}
 return targetNode(next,review,station);
};

const targetNode=(node,review,station)=>({...node,...(review.projection??{type:'free',supportType:'free',restraint:flags()}),supportTag:review.law.tag,meta:{...node.meta,authoredSupport:{...review,station}}});
function prepare(state,target,input,verticalAxis){
 if(state.interactionMode==='view'||state.sourceModel||!target)return null;
 let review=input?.rows?null:supportLaw(input,verticalAxis);if(!input?.rows&&!review)return null;
 const idx=connectionIndex(state.segments);
 const tag=String(input?.tag??'').trim();
 if(Object.entries(state.nodes).some(([id,n])=>id!==target.nodeId&&String(n.supportTag??'').trim().toUpperCase()===tag.toUpperCase()))return null;
 const checkDirection=spans=>{
  if(input?.rows){review=multiSupportLaw(input,verticalAxis,spans,state.nodes);return;}
  if(!['GUIDE','LINE_STOP'].includes(review.law.kind))return;
  const i=axes.indexOf(review.law.axis),directions=spans.filter(s=>!rigidSpan(s)).map(s=>{const v=state.nodes[s.endNode].pos.map((x,j)=>x-state.nodes[s.startNode].pos[j]);return Math.abs(v[i])/Math.hypot(...v);});
  const valid=directions.length&&directions.every(d=>review.law.kind==='GUIDE'?d<1e-8:Math.abs(d-1)<1e-8);
  if(!valid)review={...review,status:'HOLD',projection:null,reason:'Selected global restraint axis is not the verified transverse/longitudinal pipe direction.'};
 };
 if(target.nodeId){const n=state.nodes[target.nodeId],incident=idx.byNode.get(target.nodeId)||[];
  const replacing=target.replaceReviewed===true&&!!n?.meta?.authoredSupport&&!!input?.rows;
  if(!n||ownsSource(n)||(!replacing&&existing(n))||!incident.some(s=>!rigidSpan(s))||incident.some(srcSpan)||n.manualLock||n.meta?.manualLock)return null;
  checkDirection(incident);if(!review)return null;
  return {review,position:n.pos,station:input.rows?{...currentOwner(target.nodeId,n.pos,incident),...(replacing?{originStation:n.meta.authoredSupport.station?.originStation??n.meta.authoredSupport.station}:{} )}:{nodeId:target.nodeId,position:[...n.pos]},nodeId:target.nodeId};}
 const s=idx.byId.get(target.segmentId);if(!s||srcSpan(s)||s.manualLock||s.properties?.manualLock||sourceOwnedNode(state.nodes[s.startNode])||sourceOwnedNode(state.nodes[s.endNode]))return null;
 const w=stationWitness(state,target.segmentId,{distanceMm:target.distanceMm,datum:target.datum});if(!w)return null;
 // A coincident station already owns the physical port; never create a duplicate.
 if(Object.values(state.nodes).some(n=>Math.hypot(...n.pos.map((v,i)=>v-w.position[i]))<=1e-6))return null;
 checkDirection([s]);if(!review)return null;return {review,position:w.position,station:{segmentId:s.id,fromStart_mm:w.distanceMm,fromEnd_mm:w.fromEndMm,position:[...w.position]},w};
}
export function previewAuthoredSupport(state,target,input,verticalAxis){
 const p=prepare(state,target,input,verticalAxis);return p?{...p,target:structuredClone(target),input:structuredClone(input),verticalAxis,nodes:state.nodes,segments:state.segments,revision:state.modelRevision,epoch:state.interactionEpoch,selectedNodeId:state.selectedNodeId,selectedSegmentId:state.selectedSegmentId}:null;
}
export function commitAuthoredSupport(state,p){
 if(!p||p.nodes!==state.nodes||p.segments!==state.segments||p.revision!==state.modelRevision||p.epoch!==state.interactionEpoch||p.selectedNodeId!==state.selectedNodeId||p.selectedSegmentId!==state.selectedSegmentId)return null;
 const q=prepare(state,p.target,p.input,p.verticalAxis);if(!q||JSON.stringify(q.review)!==JSON.stringify(p.review)||JSON.stringify(q.station)!==JSON.stringify(p.station))return null;
 if(q.nodeId){const tx=multiSpanTransaction(state,[],{[q.nodeId]:q.review.law.version===2?explicitClear(state.nodes[q.nodeId],q.review,q.station):targetNode(state.nodes[q.nodeId],q.review,q.station)});return tx?{...tx,selectedNodeId:q.nodeId}:null;}
 const tx=commitStation(state,q.w);if(!tx)return null;const id=tx.selectedNodeId;
 const station=q.review.law.version===2?{...q.station,...currentOwner(id,tx.nodes[id].pos,connectionIndex(tx.segments).byNode.get(id)??[])}:{...q.station,nodeId:id};
 return {...tx,nodes:{...tx.nodes,[id]:targetNode(tx.nodes[id],q.review,station)}};
}
export function authoredSupportHolds(nodes,verticalAxis,segments=[]){
 const idx=connectionIndex(segments);
 return Object.entries(nodes).flatMap(([id,n])=>{const r=n.meta?.authoredSupport;if(!r)return [];
  const law=r.law,projection=r.projection;
  if(!law)return [{id,reason:'Malformed reviewed support receipt.'}];
  const current=idx.byNode.get(id)||[];
  if(law.version===2){
   const reason=multiSupportHold(id,n,nodes,segments,verticalAxis,current);return reason?[{id,reason}]:[];
  }
  const directionInvalid=segments.length&&['GUIDE','LINE_STOP'].includes(law.kind)&&!current.filter(s=>!rigidSpan(s)).every(s=>{const v=nodes[s.endNode].pos.map((x,i)=>x-nodes[s.startNode].pos[i]),d=Math.abs(v[axes.indexOf(law.axis)])/Math.hypot(...v);return law.kind==='GUIDE'?d<1e-8:Math.abs(d-1)<1e-8;});
  const reason=r.status!=='NATIVE_MAPPING'?r.reason:law.verticalAxis!==String(verticalAxis).toUpperCase()?'Project vertical axis changed since support review.':segments.length&&!current.length?'Support station no longer has a live member.':directionInvalid?'Pipe axis changed since directional review.':!projection||Object.entries(projection).some(([k,v])=>JSON.stringify(n[k])!==JSON.stringify(v))?'Native support fields no longer match the reviewed law.':null;
  return reason?[{id,reason}]:[];
 });
}

// Validate persisted multi-row evidence from live graph, including after moves,
// topology edits or native reloads. Never trust a saved NATIVE_MAPPING claim.
export function multiSupportHold(id,n,nodes,segments,verticalAxis,incident=null){
 const r=n?.meta?.authoredSupport??n?.rawProperties?.sketcherSourceMeta?.authoredSupport;
 if(r?.law?.version!==2)return null;
 const live=incident??connectionIndex(segments).byNode.get(id)??[];
 if(!r.station||r.station.nodeId!==id||!finitePoint(r.station.position)||!finitePoint(n.pos)||r.station.position.some((v,i)=>Math.abs(v-n.pos[i])>1e-6))return 'Support station moved or owner identity changed; review at the current node.';
 if(!live.some(s=>!rigidSpan(s))||JSON.stringify(live.map(s=>s.id).sort())!==JSON.stringify(r.station.hostSegmentIds))return 'Support station pipe ownership changed; review live host members.';
 if(r.law.verticalAxis!==String(verticalAxis).toUpperCase())return 'Project vertical axis changed since support review.';
 const recomputed=multiSupportLaw(supportDraft(r),verticalAxis,live,nodes);
 if(!recomputed||stable(recomputed.law)!==stable(r.law)||recomputed.status!=='NATIVE_MAPPING'||r.status!=='NATIVE_MAPPING'||stable(recomputed.projection)!==stable(r.projection))return recomputed?.reason??'Malformed or unsupported multi-row law; review required.';
 if(Object.entries(recomputed.projection).some(([k,v])=>k==='restraint'?Object.entries(v).some(([d,x])=>n.restraint?.[d]!==x):k==='type'&&n.rawProperties?false:n[k]!==v))return 'Native fields differ from reviewed independent laws; review required.';
 if(n.supportTag!==r.law.tag)return 'Support owner tag changed; review required.';
 return null;
}
