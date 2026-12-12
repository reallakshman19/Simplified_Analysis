import {connectionIndex} from './connectionIndex.js';
import {appendHistory} from './historyRetention.js';
import {recordNodeChanges} from './nodeChanges.js';
// Same engineering ID, sparse inverse, no full graph clone for a local edit.
export function updateSegmentTransaction(state,id,updates){
  const {byId,slots}=connectionIndex(state.segments),old=byId.get(id);
  if(!old||!updates||typeof updates!=='object')return null;
  const next={...old,...updates,id:old.id};
  if(!state.nodes[next.startNode]||!state.nodes[next.endNode])return null;
  if(Object.keys(next).every(k=>next[k]===old[k]))return null;
  const segments=state.segments.slice();segments[slots.get(id)]=next;
  return {segments,history:{past:appendHistory(state.history.past,{segmentReplacements:{[id]:old},nodePatch:{}},state.historyLimit),future:[]},transformPreview:null};
}
export function inlineInsertionTransaction(state,id,next){
  const index=connectionIndex(state.segments).slots.get(id);
  if(index===undefined||!next||next.segments.length!==state.segments.length+2)return null;
  const old=state.segments[index],inserted=next.segments.slice(index,index+3);
  const newIds=Object.keys(next.nodes).filter(key=>!Object.hasOwn(state.nodes,key));
  if(newIds.length!==2||inserted[0].id!==id)return null;
  const patch={nodePatch:Object.fromEntries(newIds.map(key=>[key,null])),spanPatch:{index,removeIds:inserted.map(s=>s.id),insertSegments:[old]}};
  return {...next,nodes:recordNodeChanges(state.nodes,next.nodes,newIds),history:{past:appendHistory(state.history.past,patch,state.historyLimit),future:[]},transformPreview:null};
}
