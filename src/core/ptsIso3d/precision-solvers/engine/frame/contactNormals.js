const norm=v=>Math.hypot(...v);
export function adjustNormals(contacts,records,tolN,tolU,modeFor,visited){
 const pairs=contacts.map((c,i)=>({c,q:records[i]}));
 if(visited){
  const state=contacts.map(c=>Number(c.active));
  visited.add(state.join(''));
  // A predicted opening can immediately cause the same face to close.
  // Try another violated inequality before returning to that active set.
  const candidates=pairs.filter(({c,q})=>c.active?!c.bilateral&&q.normalReactionN< -tolN:q.clearanceMm< -tolU)
    .sort((a,b)=>Number(b.c.active)-Number(a.c.active)||(a.c.active?a.q.normalReactionN-b.q.normalReactionN:a.q.clearanceMm-b.q.clearanceMm));
  if(candidates.length>1){
   const proposed=state.slice(),used=new Set();
   for(const {c} of candidates){if(used.has(c.nodeId))continue;used.add(c.nodeId);proposed[contacts.indexOf(c)]=c.active?0:1;}
   if(!visited.has(proposed.join(''))&&used.size>1){for(const {c} of candidates){const i=contacts.indexOf(c);if(proposed[i]===state[i])continue;c.active=Boolean(proposed[i]);c.slip=[0,0];c.mode=modeFor(c.mu);}return true;}
  }
  for(const {c} of candidates){
   const i=contacts.indexOf(c),next=state.slice();next[i]=1-next[i];
   if(visited.has(next.join('')))continue;
   c.active=!c.active;c.slip=[0,0];c.mode=modeFor(c.mu);return true;
  }
 }
 const tensile=pairs.filter(x=>x.c.active&&!x.c.bilateral&&x.q.normalReactionN< -tolN)
  .sort((a,b)=>a.q.normalReactionN-b.q.normalReactionN || a.c.sourceId.localeCompare(b.c.sourceId))[0];
 if(tensile){
  const {c}=tensile;
  // A finite tangential spring can create a tensile stick trial. Release it before opening the normal.
  if(c.kt!=null&&c.mu&&(c.mode==='STICK'||c.mode==='SLIP'&&norm(c.slip)>tolN))c.mode='SLIP';
  else c.active=false;
  c.slip=[0,0];return true;
 }
 const violated=pairs.filter(x=>!x.c.active&&x.q.clearanceMm< -tolU)
  .sort((a,b)=>a.q.clearanceMm-b.q.clearanceMm||a.c.sourceId.localeCompare(b.c.sourceId))[0];
 if(!violated)return false;
 const {c}=violated;
 c.active=true;c.mode=modeFor(c.mu);c.slip=[0,0];return true;
}
