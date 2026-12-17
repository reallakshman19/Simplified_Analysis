// Empty setting means retain all history, matching previous behavior.
export function normalizeHistoryLimit(value){
  if(value===null||value===undefined||value==='')return null;
  const n=Number(value);return Number.isSafeInteger(n)&&n>=1?n:null;
}
export function appendHistory(past,entry,limit){
  const next=[...past,entry],max=normalizeHistoryLimit(limit);
  return max===null?next:next.slice(-max);
}
export function trimHistory(past,limit){
  const max=normalizeHistoryLimit(limit);return max===null?past:past.slice(-max);
}
