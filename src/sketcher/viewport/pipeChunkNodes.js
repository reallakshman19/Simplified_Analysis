import {changedNodePositions,entryLayout,entryDirtySlots} from './renderIndex.js';
import {recordNodeChanges} from '../commands/nodeChanges.js';
// Each batch sees only incident node records. Coordinate changes in another
// chunk do not invalidate this chunk's React props or GPU buffers.
export function projectPipeChunkNodes(chunks,nodes,previous){
 const stable=previous&&(previous.chunks===chunks||previous.chunks.length===chunks.length&&chunks.every((entries,i)=>{
  const old=previous.chunks[i];if(old===entries)return true;
  if(entryLayout(old)!==entryLayout(entries))return false;
  const dirty=entryDirtySlots(old,entries);return dirty!==null&&dirty.every(j=>old[j].id===entries[j].id&&old[j].startNode===entries[j].startNode&&old[j].endNode===entries[j].endNode);
 }));
 if(!stable){
  const byNode=new Map(),projections=chunks.map((entries,k)=>{
   const local={};
   for(const s of entries)for(const id of new Set([s.startNode,s.endNode])){
    if(!Object.hasOwn(local,id)){
     local[id]=nodes[id];let affected=byNode.get(id);if(!affected)byNode.set(id,affected=new Set());affected.add(k);
    }
   }
   return local;
  });
  return {chunks,nodes,byNode,projections};
 }
 if(previous.nodes===nodes)return previous.chunks===chunks?previous:{...previous,chunks};
 const dirty=changedNodePositions(previous.nodes,nodes),projections=previous.projections.slice(),changed=new Map();
 for(const id of dirty)for(const k of previous.byNode.get(id)||[]){
  if(!changed.has(k)){projections[k]={...projections[k]};changed.set(k,[]);}
  projections[k][id]=nodes[id];changed.get(k).push(id);
 }
 for(const [k,ids] of changed)recordNodeChanges(previous.projections[k],projections[k],ids);
 return {...previous,chunks,nodes,projections};
}
