// Exact dirty IDs for immutable graph transitions produced by engineering commands.
// Tokens do not retain predecessor graphs; unknown transitions fall back to comparison.
const tokens=new WeakMap(),changes=new WeakMap();
function token(nodes){let t=tokens.get(nodes);if(!t){t={};tokens.set(nodes,t);}return t;}
// Only sourceBranchId/sourceBranchIds determine branch membership. A
// structured-cloned Undo metadata record with identical memberships can reuse
// the exact view index, while a change in branch IDs still invalidates it.
function sameBranchMembership(a,b){
 if(a===b)return true;
 if(a?.sourceBranchId!==b?.sourceBranchId)return false;
 const x=a?.sourceBranchIds??[],y=b?.sourceBranchIds??[];
 return Array.isArray(x)&&Array.isArray(y)&&x.length===y.length&&x.every((id,i)=>id===y[i]);
}
export function recordNodeChanges(previous,next,ids){
  if(previous!==next){const unique=[...new Set(ids)],nodeIdsStable=unique.every(id=>previous[id]&&next[id]);changes.set(next,{parent:token(previous),ids:unique,nodeIdsStable,membershipStable:nodeIdsStable&&unique.every(id=>sameBranchMembership(previous[id].meta,next[id].meta))});}
  return next;
}
export function knownNodeChanges(previous,next){
  if(previous===next)return [];
  const change=changes.get(next);
  return change?.parent===token(previous)?change.ids:null;
}

export function nodeTransitionInfo(next){return changes.get(next)??null;}
export function nodeGraphToken(nodes){return token(nodes);}
