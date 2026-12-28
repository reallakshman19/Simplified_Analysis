import {degreeQueue} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/degreeQueue.js';
const SPLIT=134217729;
export const dd=x=>[x,0];
function sum(a,b){const s=a+b,v=s-a;return [s,(a-(s-v))+(b-v)];}
function prod(a,b){const p=a*b,c=SPLIT*a,ah=c-(c-a),al=a-ah,d=SPLIT*b,bh=d-(d-b),bl=b-bh;return [p,((ah*bh-p)+ah*bl+al*bh)+al*bl];}
export function addDD(a,b){const [s,e]=sum(a[0],b[0]);return sum(s,e+a[1]+b[1]);}
export const negDD=a=>[-a[0],-a[1]],subDD=(a,b)=>addDD(a,negDD(b));
export function mulDD(a,b){const [p,e]=prod(a[0],b[0]);return sum(p,e+a[0]*b[1]+a[1]*b[0]+a[1]*b[1]);}
export function divDD(a,b){const q=a[0]/b[0],r=subDD(a,mulDD(b,dd(q))),q2=(r[0]+r[1])/b[0];const x=addDD(dd(q),dd(q2)),r2=subDD(a,mulDD(b,x));return addDD(x,dd((r2[0]+r2[1])/b[0]));}
export const ddValue=a=>a[0]+a[1],isZero=a=>a[0]===0&&a[1]===0;
export function dotDD(row,x,initial=dd(0)){let r=initial;for(const [i,v] of row)r=addDD(r,mulDD(dd(v),x[i]));return r;}
export function ddSparseFactor(K,pivotTolerance){
 const n=K.length,A=K.map((r,i)=>new Map([...r].map(([j,v])=>[j,mulDD(addDD(getDD(K,i,j),getDD(K,j,i)),dd(.5))]))),diagonal=K.map((r,i)=>r.get(i)),scale=diagonal.map(Math.sqrt),steps=[];
 if(scale.some(x=>!(x>0)))throw Error('Unrestrained or zero stiffness DOF.');
 // The original matrix is physically symmetric; average binary assembly
 // asymmetry and verify against the original unsymmetrized equations.
 for(let i=0;i<n;i++)for(const [j,v] of A[i])A[i].set(j,divDD(divDD(v,dd(scale[i])),dd(scale[j])));
 const active=degreeQueue(A);
 while(active.size){const p=active.pop(),pivot=A[p].get(p)??dd(0);if(!Number.isFinite(pivot[0])||pivot[0]<=pivotTolerance)throw Error('Singular or ill-conditioned high-precision frame.');
  const neighbors=[...A[p]].filter(([j])=>j!==p&&active.has(j)),factors=neighbors.map(([j,v])=>[j,divDD(v,pivot)]);steps.push({p,pivot,neighbors,factors});
  for(const [i,l] of factors){A[i].delete(p);for(const [j,v] of neighbors){const z=subDD(A[i].get(j)??dd(0),mulDD(l,v));if(isZero(z))A[i].delete(j);else A[i].set(j,z);}}
  A[p].clear();for(const [i] of neighbors)active.update(i);
 }
 return {solve(rhs){const b=rhs.map((v,i)=>divDD([v,rhs.ddLow?.[i]??0],dd(scale[i]))),x=Array.from({length:n},()=>dd(0));
  for(const {p,factors} of steps)for(const [i,l] of factors)b[i]=subDD(b[i],mulDD(l,b[p]));
  for(let k=steps.length-1;k>=0;k--){const {p,pivot,neighbors}=steps[k];let v=b[p];for(const [j,w] of neighbors)v=subDD(v,mulDD(w,x[j]));x[p]=divDD(v,pivot);}
  return x.map((v,i)=>divDD(v,dd(scale[i])));
 }};
}
export function createReusableDdFrameSolver(K,{pivotTolerance=1e-13}={}){
 const factor=ddSparseFactor(K,pivotTolerance),metrics={factorizations:1,reusedFactorizations:0,linearSolves:0,evictions:0};
 return {metrics,solve(rhs,fixed,springs){if(fixed.size||springs.some(Boolean))throw Error('DD reference expects fully reduced matrix.');metrics.linearSolves++;if(metrics.linearSolves>1)metrics.reusedFactorizations++;const value=factor.solve(rhs);return {u:value.map(x=>x[0]),uLo:value.map(x=>x[1]),statistics:{algorithm:'private-double-double-sparse-LDL',...metrics}};}};
}
export function initLow(K){if(!K.ddLow)K.ddLow=K.map(()=>new Map());return K;}
export function getDD(K,i,j){return [K[i].get(j)??0,K.ddLow?.[i]?.get(j)??0];}
export function addMatrixDD(K,i,j,value){initLow(K);const x=addDD(getDD(K,i,j),value);if(x[0]!==0||x[1]!==0){K[i].set(j,x[0]);if(x[1])K.ddLow[i].set(j,x[1]);else K.ddLow[i].delete(j);}else{K[i].delete(j);K.ddLow[i].delete(j);}}
export function matrixRowDD(K,i,x,initial=dd(0)){let s=initial;for(const [j,v] of K[i])s=addDD(s,mulDD([v,K.ddLow?.[i]?.get(j)??0],x[j]));return s;}
