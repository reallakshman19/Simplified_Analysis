import {nodeTransitionInfo,nodeGraphToken} from './commands/nodeChanges.js';
// Derived view-only branch index. Cache by immutable graph identities, never by source name.
const graphCache=new WeakMap(),lastBySegments=new WeakMap();
function indexEntry(nodes,segments,sourceModel){
  let bySegment=graphCache.get(nodes);
  if(!bySegment){bySegment=new WeakMap();graphCache.set(nodes,bySegment);}
  let entry=bySegment.get(segments);
  if(entry&&entry.sourceModel===sourceModel)return entry;
  const last=lastBySegments.get(segments),change=nodeTransitionInfo(nodes);
  if(last&&last.sourceModel===sourceModel&&change?.membershipStable&&change.parent===last.token){
    entry={sourceModel,index:last.index,segmentByBranch:last.segmentByBranch,views:new Map()};
    bySegment.set(segments,entry);lastBySegments.set(segments,{...entry,views:undefined,token:nodeGraphToken(nodes)});return entry;
  }
  const index=new Map((sourceModel?.branches||[]).map(b=>[b.id,{id:b.id,name:b.name||b.id,nodeIds:new Set(),segmentIds:new Set()}]));
  // WT-01 SP-07: a source with no branch records (UXML) is grouped by each piece's line (pipelineRef).
  const byLine=!index.size;
  if(byLine)for(const s of segments){const ref=s.properties?.pipelineRef;if(ref&&!index.has('line:'+ref))index.set('line:'+ref,{id:'line:'+ref,name:'Line '+ref,nodeIds:new Set(),segmentIds:new Set()});}
  for(const [id,n] of Object.entries(nodes)){
    for(const b of new Set([n.meta?.sourceBranchId,...(n.meta?.sourceBranchIds||[])]))index.get(b)?.nodeIds.add(id);
  }
  const segmentByBranch=new Map();
  for(const s of segments){
    const b=index.get(byLine?(s.properties?.pipelineRef?'line:'+s.properties.pipelineRef:null):(s.properties?.sourceBranchId??s.sourceBranchId));
    if(!b)continue;
    b.segmentIds.add(s.id);
    if(nodes[s.startNode])b.nodeIds.add(s.startNode);
    if(nodes[s.endNode])b.nodeIds.add(s.endNode);
    if(!segmentByBranch.has(b.id))segmentByBranch.set(b.id,[]);
    segmentByBranch.get(b.id).push(s);
  }
  entry={sourceModel,index,segmentByBranch,views:new Map()};
  bySegment.set(segments,entry);lastBySegments.set(segments,{...entry,views:undefined,token:nodeGraphToken(nodes)});
  return entry;
}
export function branchIndex(nodes,segments,sourceModel){return indexEntry(nodes,segments,sourceModel).index;}
// Retain shared port IDs even when an adjacent branch is hidden.
export function scopedGraph(nodes,segments,sourceModel,branchId){
  if(!branchId)return {nodes,segments};
  const entry=indexEntry(nodes,segments,sourceModel),branch=entry.index.get(branchId);
  if(!branch)return {nodes,segments};
  if(!entry.views.has(branchId))entry.views.set(branchId,{nodes:Object.fromEntries([...branch.nodeIds].filter(id=>nodes[id]).map(id=>[id,nodes[id]])),segments:entry.segmentByBranch.get(branchId)||[]});
  return entry.views.get(branchId);
}
export function branchSelection(index,id){
  const b=index.get(id);
  return b?{nodes:[...b.nodeIds],segments:[...b.segmentIds]}:null;
}
export function scopeAfterTool(scope,tool){return tool==='select'?scope:null;}
