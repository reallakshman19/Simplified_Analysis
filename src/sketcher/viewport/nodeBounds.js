import {knownNodeChanges} from '../commands/nodeChanges.js';
// Exact extrema and owner counts shared by grid and drafting plane. Coordinate
// edits that preserve an extreme or extend it can be updated in O(changed IDs).
// An inward move/removal of the last owner falls back to an exact full scan.
const cache=new WeakMap();
function scan(nodes){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],lowCount=[0,0,0],highCount=[0,0,0];
 for(const id in nodes){if(!Object.hasOwn(nodes,id))continue;const p=nodes[id].pos;for(let k=0;k<3;k++){
  const x=p[k];if(x<lo[k]){lo[k]=x;lowCount[k]=1;}else if(x===lo[k])lowCount[k]++;
  if(x>hi[k]){hi[k]=x;highCount[k]=1;}else if(x===hi[k])highCount[k]++;
  if(Number.isNaN(x)){lo[k]=hi[k]=NaN;}
 }}
 return {lo,hi,lowCount,highCount};
}
export function exactNodeBounds(nodes,previous){
 let result=cache.get(nodes);if(result)return result;
 const prev=previous&&cache.get(previous),dirty=prev?knownNodeChanges(previous,nodes):null;
 if(prev&&dirty!==null&&prev.lo.every(Number.isFinite)&&prev.hi.every(Number.isFinite)){
  const lo=prev.lo.slice(),hi=prev.hi.slice(),lowCount=prev.lowCount.slice(),highCount=prev.highCount.slice();let valid=true;
  for(const id of dirty){const p=previous[id]?.pos;if(p)for(let k=0;k<3;k++){if(p[k]===lo[k])lowCount[k]--;if(p[k]===hi[k])highCount[k]--;}}
  for(const id of dirty){const p=nodes[id]?.pos;if(!p)continue;if(!p.every(Number.isFinite)){valid=false;break;}for(let k=0;k<3;k++){const x=p[k];if(x<lo[k]){lo[k]=x;lowCount[k]=1;}else if(x===lo[k])lowCount[k]++;if(x>hi[k]){hi[k]=x;highCount[k]=1;}else if(x===hi[k])highCount[k]++;}}
  if(valid&&lowCount.every(n=>n>0)&&highCount.every(n=>n>0))result={lo,hi,lowCount,highCount};
 }
 result??=scan(nodes);cache.set(nodes,result);return result;
}
