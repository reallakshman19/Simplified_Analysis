import {recordNodeChanges} from './nodeChanges.js';
import {connectionIndex,incidentSegments} from './connectionIndex.js';
// Sparse reversible node transactions. Legacy topology/import snapshots coexist.
export function captureNodePatch(nodes, ids) {
  const nodePatch = {};
  for (const id of new Set(ids)) if (Object.hasOwn(nodes,id)) nodePatch[id]=structuredClone(nodes[id]);
  return Object.keys(nodePatch).length ? {nodePatch} : null;
}
export function swapNodePatch(nodes, entry) {
  const ids=Object.keys(entry.nodePatch);
  if(!ids.length)return {nodes,inverse:{nodePatch:{}}};
  const next={...nodes}, inverse={};
  for (const [id,value] of Object.entries(entry.nodePatch)) {
    inverse[id]=Object.hasOwn(nodes,id)?structuredClone(nodes[id]):null;
    if(value===null)delete next[id];else next[id]=structuredClone(value);
  }
  return {nodes:recordNodeChanges(nodes,next,ids),inverse:{nodePatch:inverse}};
}
export function validNodeUpdate(node, updates) {
  if(!node||!updates||typeof updates!=='object')return false;
  // A reviewed support is replaced only by the explicit atomic review command.
  // Coordinate edits remain possible and invalidate the live station witness.
  if(node.meta?.authoredSupport&&Object.keys(updates).some(key=>!['pos','label'].includes(key)))return false;
  // Spring inputs use upward-positive installed load. Permit clearing; never store
  // an explicit non-finite or out-of-domain value as though it was a valid preset.
  for(const key of ['spring_N_per_mm','spring_preload_N']){
    for(const [patch,prior] of [[updates,node],[updates.properties,node.properties]]){
      if(!patch||!Object.hasOwn(patch,key)||Object.is(patch[key],prior?.[key]))continue;
      const value=patch[key];
      if(value!=null&&(!Number.isFinite(value)||(key==='spring_N_per_mm'?value<=0:value<0)))return false;
    }
  }
  if(Object.hasOwn(updates,'pos')&&(!Array.isArray(updates.pos)||updates.pos.length!==3||!updates.pos.every(Number.isFinite)))return false;
  return Object.entries(updates).some(([key,value])=>key==='pos'? !Array.isArray(node.pos)||value.some((v,i)=>v!==node.pos[i]):value!==node[key]);
}
export function selectedNodeIds(state) {
  const ids=new Set([...state.selectedItems.nodes,state.selectedNodeId].filter(id=>id&&state.nodes[id]));
  const segments=new Set([...state.selectedItems.segments,state.selectedSegmentId].filter(Boolean));
  for(const id of segments){const s=connectionIndex(state.segments).byId.get(id);if(!s)continue;
    if(state.nodes[s.startNode])ids.add(s.startNode);
    if(state.nodes[s.endNode])ids.add(s.endNode);
  }
  return ids;
}
export function translateSelectedNodes(state,delta) {
  if(!Array.isArray(delta)||delta.length!==3||!delta.every(Number.isFinite)||delta.every(v=>v===0))return null;
  const ids=selectedNodeIds(state);if(!ids.size)return null;
  const nodes={...state.nodes};
  for(const id of ids){
    const node=state.nodes[id],pos=node.pos.map((v,i)=>v+delta[i]);
    if(pos.length!==3||!pos.every(Number.isFinite))return null;
    nodes[id]={...node,pos};
  }
  const boundaryIds=incidentSegments(state.segments,ids).filter(s=>ids.has(s.startNode)!==ids.has(s.endNode)).map(s=>s.id);
  return {nodes:recordNodeChanges(state.nodes,nodes,ids),patch:captureNodePatch(state.nodes,ids),moved:ids.size,boundaryIds};
}

// Rigid coordinate rotation about an explicit world-axis and pivot. Boundary spans remain connected.
export function rotateSelectedNodes(state,axis,angleDeg,pivot){
  const k=['X','Y','Z'].indexOf(axis);
  if(k<0||!Number.isFinite(angleDeg)||angleDeg%360===0||!Array.isArray(pivot)||pivot.length!==3||!pivot.every(Number.isFinite))return null;
  const ids=selectedNodeIds(state);if(!ids.size)return null;
  const a=(k+1)%3,b=(k+2)%3,t=angleDeg*Math.PI/180,c=Math.cos(t),s=Math.sin(t),nodes={...state.nodes};
  for(const id of ids){
    const node=state.nodes[id],pos=[...node.pos],u=pos[a]-pivot[a],v=pos[b]-pivot[b];
    pos[a]=pivot[a]+c*u-s*v;pos[b]=pivot[b]+s*u+c*v;
    if(!pos.every(Number.isFinite))return null;nodes[id]={...node,pos};
  }
  const boundaryIds=incidentSegments(state.segments,ids).filter(s=>ids.has(s.startNode)!==ids.has(s.endNode)).map(s=>s.id);
  const restraintIds=[...ids].filter(id=>{const n=state.nodes[id];return n.support||n.supportType||n.restraint||['support','anchor','guide'].includes(n.type)||n.meta?.sourceSupportRecords?.length;});
  return {nodes:recordNodeChanges(state.nodes,nodes,ids),patch:captureNodePatch(state.nodes,ids),moved:ids.size,boundaryIds,restraintIds};
}
