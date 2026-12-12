import {connectionIndex} from './connectionIndex.js';
import {swapGraphPatch} from './graphPatchHistory.js';
import {appendHistory} from './historyRetention.js';
// Apply forward edits in descending original slot order. The inverse contains
// only affected entities and restores the original segment order.
export function multiSpanTransaction(state,edits,nodePatch={}){
  const {byId,slots}=connectionIndex(state.segments);
  if(!edits.length&&!Object.keys(nodePatch).length)return null;
  if(edits.some(e=>!byId.has(e.id))||new Set(edits.map(e=>e.id)).size!==edits.length)return null;
  const spanPatches=edits.map(e=>({index:slots.get(e.id),removeIds:[e.id],insertSegments:e.segments})).sort((a,b)=>b.index-a.index);
  const r=swapGraphPatch(state.nodes,state.segments,{spanPatches,nodePatch});if(!r)return null;
  if(r.segments.some(s=>!r.nodes[s.startNode]||!r.nodes[s.endNode]))return null;
  if(new Set(r.segments.map(s=>s.id)).size!==r.segments.length)return null;
  return {nodes:r.nodes,segments:r.segments,history:{past:appendHistory(state.history.past,r.inverse,state.historyLimit),future:[]},selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},snapNodeId:null,transformPreview:null};
}
export function deleteGraphSelection(state,nodeIds,segmentIds){
  const {byNode,byId}=connectionIndex(state.segments),nodes=new Set(nodeIds.filter(id=>state.nodes[id])),spans=new Set(segmentIds.filter(id=>byId.has(id)));
  for(const id of nodes)for(const s of byNode.get(id)||[])spans.add(s.id);
  return multiSpanTransaction(state,[...spans].map(id=>({id,segments:[]})),Object.fromEntries([...nodes].map(id=>[id,null])));
}
