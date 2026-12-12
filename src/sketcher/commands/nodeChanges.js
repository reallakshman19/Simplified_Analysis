// Exact dirty IDs for immutable graph transitions produced by engineering commands.
// Tokens do not retain predecessor graphs; unknown transitions fall back to comparison.
const tokens=new WeakMap(),changes=new WeakMap();
function token(nodes){let t=tokens.get(nodes);if(!t){t={};tokens.set(nodes,t);}return t;}
export function recordNodeChanges(previous,next,ids){
  if(previous!==next)changes.set(next,{parent:token(previous),ids:[...new Set(ids)]});
  return next;
}
export function knownNodeChanges(previous,next){
  if(previous===next)return [];
  const change=changes.get(next);
  return change?.parent===token(previous)?change.ids:null;
}
