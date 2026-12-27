import {knownNodeChanges} from '../commands/nodeChanges.js';
// Derived engineering adjacency and stable instance slots.
export function buildSegmentAdjacency(segments){
  const index=new Map();
  segments.forEach((s,i)=>{for(const id of new Set([s.startNode,s.endNode])){
    if(!index.has(id))index.set(id,[]);index.get(id).push(i);
  }});
  return index;
}
export function changedNodePositions(previous,current){
  if(previous===current)return [];
  const candidates=knownNodeChanges(previous,current)??[...new Set([...Object.keys(previous),...Object.keys(current)])];
  return candidates.filter(id=>{
    const a=previous[id]?.pos,b=current[id]?.pos;
    return a!==b&&(!a||!b||a.some((v,i)=>v!==b[i]));
  });
}
export function affectedSegmentSlots(adjacency,nodeIds){
  const slots=new Set();
  for(const id of nodeIds)for(const i of adjacency.get(id)||[])slots.add(i);
  return [...slots].sort((a,b)=>a-b);
}
export function nodeSlots(previous,current){
  if(!previous||previous.length!==current.length||previous.some(([id],i)=>id!==current[i][0]))return null;
  const changed=[];
  current.forEach(([,n],i)=>{const p=previous[i][1].pos;if(p!==n.pos&&p.some((v,j)=>v!==n.pos[j]))changed.push(i);});
  return changed;
}

// Stable layout tokens and exact dirty slots; no predecessor array retention.
const layouts=new WeakMap(),transitions=new WeakMap(),tokens=new WeakMap();
function token(entries){let k=tokens.get(entries);if(!k){k={};tokens.set(entries,k);}return k;}
export function entryLayout(entries){let k=layouts.get(entries);if(!k){k={};layouts.set(entries,k);}return k;}
export function entryDirtySlots(previous,current){if(previous===current)return [];const t=transitions.get(current);return t?.parent===token(previous)?t.slots:null;}
export function recordEntryTransition(previous,current,slots){layouts.set(current,entryLayout(previous));transitions.set(current,{parent:token(previous),slots});}
// Reuse render groups and their slot layout across known coordinate-only edits.
// Unknown transitions or changed node types rebuild from the authoritative graph.
const nodeRenderType=n=>n.meta?.authoredSupport?.status==='HOLD'?'supportHold':n.type||'free';
export function groupNodeEntries(nodes,previous){
  const dirty=previous?knownNodeChanges(previous.nodes,nodes):null;
  if(dirty!==null&&dirty.every(id=>nodes[id]&&previous.nodes[id]&&nodeRenderType(nodes[id])===nodeRenderType(previous.nodes[id]))){
    if(!dirty.length)return previous;
    const groups={...previous.groups},copies=new Map();
    for(const id of dirty){
      const type=nodeRenderType(nodes[id]),slot=previous.slots.get(id);
      if(slot===undefined)return groupNodeEntries(nodes,null);
      if(!copies.has(type)){groups[type]=groups[type].slice();copies.set(type,[]);}
      groups[type][slot]=[id,nodes[id]];copies.get(type).push(slot);
    }
    for(const [type,slots] of copies)recordEntryTransition(previous.groups[type],groups[type],slots);
    return {nodes,groups,slots:previous.slots};
  }
  const groups={},slots=new Map();
  for(const entry of Object.entries(nodes)){
    const type=nodeRenderType(entry[1]),group=groups[type]??(groups[type]=[]);
    slots.set(entry[0],group.length);group.push(entry);
  }
  return {nodes,groups,slots};
}
