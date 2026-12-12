// Immutable segment-array keyed index. Coordinate-only edits reuse topology.
const cache=new WeakMap();
export function connectionIndex(segments){
  let hit=cache.get(segments);if(hit)return hit;
  const byId=new Map(),byNode=new Map(),slots=new Map(),byBranch=new Map();
  for(const seg of segments){
    slots.set(seg.id,slots.size);byId.set(seg.id,seg);
    const branch=seg.properties?.sourceBranchId;if(branch){if(!byBranch.has(branch))byBranch.set(branch,[]);byBranch.get(branch).push(seg);}
    for(const id of new Set([seg.startNode,seg.endNode])){
      if(!byNode.has(id))byNode.set(id,[]);
      byNode.get(id).push(seg);
    }
  }
  hit={byId,byNode,slots,byBranch};cache.set(segments,hit);return hit;
}
export function incidentSegments(segments,ids){
  const {byNode,slots}=connectionIndex(segments),out=new Map();
  for(const id of ids)for(const s of byNode.get(id)||[])out.set(s.id,s);
  return [...out.values()].sort((a,b)=>slots.get(a.id)-slots.get(b.id));
}
export function rigidSpan(s){
  return !!s.properties?.componentLengthBasis||!['PIPE','TUBE'].includes(String(s.properties?.type??s.type??'').toUpperCase());
}
// Opt-in closure: move the other port of each rigid or unclassified span.
// Straight flexible spans remain boundary members; no connectivity is invented.
export function rigidSelectionClosure(state,seed){
  const {byNode}=connectionIndex(state.segments),ids=new Set(seed),queue=[...ids];
  for(let i=0;i<queue.length;i++){
    const id=queue[i];
    for(const s of byNode.get(id)||[]){
      if(!rigidSpan(s))continue;
      const other=s.startNode===id?s.endNode:s.startNode;
      if(state.nodes[other]&&!ids.has(other)){ids.add(other);queue.push(other);}
    }
  }
  return ids;
}
