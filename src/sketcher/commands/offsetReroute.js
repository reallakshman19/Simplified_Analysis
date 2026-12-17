import {connectionIndex,rigidSpan} from './connectionIndex.js';
import {selectionKey} from './transformPreview.js';
const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((t,v,i)=>t+v*b[i],0);
const distance=(a,b)=>Math.hypot(...sub(a,b));
export function previewOffsetReroute(state,{segmentId,axis,offset,lead,tail}){
  const seg=connectionIndex(state.segments).byId.get(segmentId),k='XYZ'.indexOf(axis);
  if(!seg||rigidSpan(seg)||k<0||![offset,lead,tail].every(Number.isFinite)||offset===0||lead<=0||tail<=0)return null;
  const a=state.nodes[seg.startNode]?.pos,b=state.nodes[seg.endNode]?.pos;
  if(!a||!b)return null;const L=distance(a,b);if(!(L>lead+tail))return null;
  const u=sub(b,a).map(v=>v/L),world=[0,0,0];world[k]=1;
  const projected=world.map((v,i)=>v-dot(world,u)*u[i]),norm=Math.hypot(...projected);
  if(norm<1e-9)return null;const direction=projected.map(v=>v/norm);
  const p=a.map((v,i)=>v+u[i]*lead),q=b.map((v,i)=>v-u[i]*tail);
  const points=[a,p,p.map((v,i)=>v+direction[i]*offset),q.map((v,i)=>v+direction[i]*offset),q,b];
  if(points.some(p=>p.some(v=>!Number.isFinite(v))))return null;
  const existing=connectionIndex(state.segments).byId;let suffix=1;
  while(Array.from({length:4},(_,i)=>i+1).some(i=>state.nodes[segmentId+'-jog-'+suffix+'-N'+i]||existing.has(segmentId+'-jog-'+suffix+'-S'+i)))suffix++;
  const nodeIds=Array.from({length:4},(_,i)=>segmentId+'-jog-'+suffix+'-N'+(i+1));
  const chain=[seg.startNode,...nodeIds,seg.endNode],nodes={...state.nodes},nodePatch={};
  const branch=seg.properties?.sourceBranchId??seg.sourceBranchId;
  for(let i=0;i<4;i++){nodes[nodeIds[i]]={pos:points[i+1],type:'elbow',meta:{derivedFromSegmentId:segmentId,...(branch?{sourceBranchId:branch}:{}),fittingGeometry:'UNASSIGNED'}};nodePatch[nodeIds[i]]=null;}
  const legs=chain.slice(0,-1).map((id,i)=>({...seg,id:i===0?segmentId:segmentId+'-jog-'+suffix+'-S'+i,startNode:id,endNode:chain[i+1],length:distance(points[i],points[i+1]),properties:{...(seg.properties||{}),sourceParentSegmentId:seg.properties?.sourceParentSegmentId??segmentId,rerouteRole:i===0?'original-port-leg':'derived-leg'}}));
  const index=connectionIndex(state.segments).slots.get(segmentId),segments=[...state.segments.slice(0,index),...legs,...state.segments.slice(index+1)];
  const patch={nodePatch,spanPatch:{index,removeIds:legs.map(s=>s.id),insertSegments:[seg]}};
  return {baseNodes:state.nodes,baseSegments:state.segments,selection:selectionKey(state),command:{kind:'reroute',segmentId,axis,offset,lead,tail},result:{nodes,segments,patch,moved:0,boundaryIds:[]},lines:legs.map((s,i)=>({id:s.id,points:[...points[i],...points[i+1]],boundary:i===0||i===4})),rigidChanges:[],supportIds:[],direction,originalLength:L,newLength:legs.reduce((n,s)=>n+s.length,0)};
}
