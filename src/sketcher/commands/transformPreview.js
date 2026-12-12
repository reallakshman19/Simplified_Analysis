import {recordNodeChanges} from './nodeChanges.js';
import {captureNodePatch} from './nodePatchHistory.js';
import {rotatePhysicalFrames} from './rotateComponentFrames.js';
import {incidentSegments,rigidSpan,rigidSelectionClosure} from './connectionIndex.js';
import {appendHistory} from './historyRetention.js';
import {translateSelectedNodes,rotateSelectedNodes,selectedNodeIds} from './nodePatchHistory.js';
const length=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
export const selectionKey=s=>JSON.stringify([s.selectedNodeId??null,s.selectedSegmentId??null,s.selectedItems.nodes,s.selectedItems.segments]);
// Pointer previews hold only changed node records. The canonical graph is copied once,
 // at commit, rather than for each mouse sample. Non-pointer command contracts stay unchanged.
function sparsePointerTranslation(state,ids,delta){
 if(!Array.isArray(delta)||delta.length!==3||!delta.every(Number.isFinite)||delta.every(v=>v===0)||!ids.size)return null;
 const changedNodes={};
 for(const id of ids){const n=state.nodes[id],pos=n.pos.map((v,i)=>v+delta[i]);if(!pos.every(Number.isFinite))return null;changedNodes[id]={...n,pos};}
 return {changedNodes,patch:captureNodePatch(state.nodes,ids),moved:ids.size,boundaryIds:incidentSegments(state.segments,ids).filter(s=>ids.has(s.startNode)!==ids.has(s.endNode)).map(s=>s.id)};
}
export function previewTransform(state,command){
  const seed=selectedNodeIds(state),expanded=command.preserveRigid?rigidSelectionClosure(state,seed):seed;
  const effective=command.preserveRigid?{...state,selectedItems:{nodes:[...expanded],segments:[]},selectedNodeId:null,selectedSegmentId:null}:state;
  const pointer=command.kind==='translate'; // All translation previews defer the canonical graph copy until commit.
  let result=pointer?sparsePointerTranslation(state,expanded,command.delta):command.kind==='translate'?translateSelectedNodes(effective,command.delta):command.kind==='rotate'?rotateSelectedNodes(effective,command.axis,command.angle,command.pivot):null;
  if(!result)return null;
  result=rotatePhysicalFrames(state,result,command);
  const moved=new Set(Object.keys(result.patch.nodePatch)),lines=[],rigidChanges=[],supportIds=[];
  for(const id of moved){const n=state.nodes[id];if(n.support||n.supportType||n.restraint||['anchor','guide','support'].includes(n.type)||n.meta?.sourceSupportRecords?.length)supportIds.push(id);}
  for(const s of incidentSegments(state.segments,moved)){
    if(!moved.has(s.startNode)&&!moved.has(s.endNode))continue;
    const a=state.nodes[s.startNode]?.pos,b=state.nodes[s.endNode]?.pos,na=(result.changedNodes?.[s.startNode]??result.nodes?.[s.startNode]??state.nodes[s.startNode])?.pos,nb=(result.changedNodes?.[s.endNode]??result.nodes?.[s.endNode]??state.nodes[s.endNode])?.pos;
    if(!a||!b||!na||!nb)continue;
    const before=length(a,b),after=length(na,nb);
    const type=String(s.properties?.type??s.type??'').toUpperCase();
    const boundary=moved.has(s.startNode)!==moved.has(s.endNode);
    // Source-backed catalogue dimensions are rigid. Other component spans are not assumed stretchable.
    const rigid=rigidSpan(s);
    if(rigid&&boundary&&Math.abs(after-before)>Math.max(1e-7,Math.abs(before)*Number.EPSILON*64))rigidChanges.push({id:s.id,before,after,type});
    lines.push({id:s.id,points:[...na,...nb],boundary});
  }
  return {baseNodes:state.nodes,baseSegments:state.segments,selection:selectionKey(state),result,lines,rigidChanges,supportIds,expandedNodeCount:expanded.size-seed.size,command};
}
export function previewIsCurrent(state,preview){
  return !!preview&&state.nodes===preview.baseNodes&&state.segments===preview.baseSegments&&selectionKey(state)===preview.selection;
}
export function commitTransform(state,preview){
  if(!previewIsCurrent(state,preview))return null;
  const nodes=preview.result.changedNodes?recordNodeChanges(state.nodes,{...state.nodes,...preview.result.changedNodes},Object.keys(preview.result.changedNodes)):preview.result.nodes;
  return {nodes,...(preview.result.segments?{segments:preview.result.segments}:{}),history:{past:appendHistory(state.history.past,preview.result.patch,state.historyLimit),future:[]},transformPreview:null};
}
