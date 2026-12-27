import {nodeGraphToken,nodeTransitionInfo} from '../commands/nodeChanges.js';
// Shared membership per immutable selection array; each spatial batch returns
// the same local Set when unrelated selection/snap/preview state changes.
const memberships=new WeakMap();
function membership(ids){let set=memberships.get(ids);if(!set){set=new Set(ids);memberships.set(ids,set);}return set;}
export function createLocalSelection(index,kind){
 let previous=new Set(),lastIds,lastSingle;
 return state=>{
  const ids=state.selectedItems[kind],single=kind==='nodes'?state.selectedNodeId:state.selectedSegmentId;
  if(ids===lastIds&&single===lastSingle)return previous;
  lastIds=ids;lastSingle=single;
  const next=new Set();
  if(ids.length<=index.size){for(const id of ids)if(index.has(id))next.add(id);}
  else{const chosen=membership(ids);for(const id of index.keys())if(chosen.has(id))next.add(id);}
  if(index.has(single))next.add(single);
  if(next.size===previous.size&&[...next].every(id=>previous.has(id)))return previous;
  previous=next;return next;
 };
}
const counts=new WeakMap(),byToken=new WeakMap();
export function cachedNodeCount(nodes){let count=counts.get(nodes);if(count===undefined){const change=nodeTransitionInfo(nodes);count=change?.nodeIdsStable?byToken.get(change.parent):undefined;if(count===undefined)count=Object.keys(nodes).length;counts.set(nodes,count);byToken.set(nodeGraphToken(nodes),count);}return count;}
