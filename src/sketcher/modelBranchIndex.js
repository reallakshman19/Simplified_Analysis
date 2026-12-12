// View-only branch membership derived from live graph provenance. No geometry mutation.
export function branchIndex(nodes,segments,sourceModel){
  const result=new Map((sourceModel?.branches||[]).map(b=>[b.id,{id:b.id,name:b.name||b.id,nodeIds:new Set(),segmentIds:new Set()}]));
  for(const [id,n] of Object.entries(nodes)){
    for(const b of new Set([n.meta?.sourceBranchId,...(n.meta?.sourceBranchIds||[])]))result.get(b)?.nodeIds.add(id);
  }
  for(const s of segments){
    const b=result.get(s.properties?.sourceBranchId??s.sourceBranchId);
    if(!b)continue;
    b.segmentIds.add(s.id);
    if(nodes[s.startNode])b.nodeIds.add(s.startNode);
    if(nodes[s.endNode])b.nodeIds.add(s.endNode);
  }
  return result;
}
// Retain exact shared port IDs even when the opposite branch is hidden.
export function scopedGraph(nodes,segments,sourceModel,branchId){
  if(!branchId)return {nodes,segments};
  const branch=branchIndex(nodes,segments,sourceModel).get(branchId);
  if(!branch)return {nodes,segments};
  return {nodes:Object.fromEntries([...branch.nodeIds].filter(id=>nodes[id]).map(id=>[id,nodes[id]])),
    segments:segments.filter(s=>branch.segmentIds.has(s.id))};
}
export function branchSelection(index,id){
  const b=index.get(id);
  return b?{nodes:[...b.nodeIds],segments:[...b.segmentIds]}:null;
}
