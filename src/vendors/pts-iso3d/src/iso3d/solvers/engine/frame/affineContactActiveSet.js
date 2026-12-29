import {dot3} from './affineContactCompliance.js';
const OPEN=0,STICK=1,POS=2,NEG=3,NORMAL=4;
const E=Number.EPSILON;
const frobenius=M=>Math.hypot(...M.flat());
// Lower bound for the symmetric part: verify the proposed floor by a
// Cholesky factorization with an explicit roundoff margin, rather than
// assuming diagonal dominance of the dense Green flexibility matrix.
function lowerBound(M,proposed){
 const n=M.length,scale=Math.max(Number.MIN_VALUE,...M.flat().map(Math.abs)),round=128*n*E*scale;
 if(!(proposed>round))return null;
 const L=M.map(r=>r.map(()=>0)),floor=proposed+round;
 for(let i=0;i<n;i++)for(let j=0;j<=i;j++){
  let v=(M[i][j]+M[j][i])/2-(i===j?floor:0);
  for(let k=0;k<j;k++)v-=L[i][k]*L[j][k];
  if(i===j){if(!(v>round))return null;L[i][j]=Math.sqrt(v);}
  else L[i][j]=v/L[j][j];
 }
 return proposed;
}
// Sufficient uniqueness for finite unilateral/Coulomb equilibrium as a
// coupled normal variational inequality and a tangential box VI.  At each
// infinitesimal direction, if two admissible continuations existed,
// ||dr|| <= ||B||/lambdaA * ||df||; projection onto friction boxes gives
// ||df|| <= (alpha||D||+muMax)/(1-q) * ||dr||.  A product strictly <1
// eliminates alternate physical branches, including simultaneous seats.
// Here q <= 1-alpha*lambdaT/2 follows from strong monotonicity of the
// symmetric part of T and its Frobenius norm. No topology assumptions or
// engineering-tolerance truncation of cross coupling are made.
export function scalableAffineUniqueness(c,C){
 if(c.some(d=>!(d.normalStiffnessNPerMm>0)))return null;
 const f=c.flatMap((d,i)=>d.frictionCoefficient>0?[i]:[]);
 if(!f.length)return null;
 const A=c.map((d,i)=>c.map((_,j)=>dot3(C.normals[i],C.CN[i][j])+(i===j?1/d.normalStiffnessNPerMm:0)));
 const T=f.map(i=>f.map(j=>dot3(C.tangents[i],C.CT[i][j])+(i===j?1/c[i].tangentialStiffnessNPerMm:0)));
 const B=c.map((_,i)=>f.map(j=>dot3(C.normals[i],C.CT[i][j])));
 const D=f.map(i=>c.map((_,j)=>dot3(C.tangents[i],C.CN[i][j])));
 const la=lowerBound(A,Math.min(...c.map(d=>1/d.normalStiffnessNPerMm))/2);
 const lt=lowerBound(T,Math.min(...f.map(i=>1/c[i].tangentialStiffnessNPerMm))/2);
 if(!(la>0&&lt>0))return null;
 // Use actual coupling norms, with a dimension-scaled floating-point
 // allowance based on the measured compliance norms. Never disconnect
 // contacts by treating small engineering cross coupling as zero.
 const uncertainty=128*E*c.length*Math.max(frobenius(A),frobenius(T),frobenius(B),frobenius(D));
 const beta=frobenius(B)+uncertainty,delta=frobenius(D)+uncertainty,u=frobenius(T)+uncertainty,alpha=lt/(u*u);
 if(!(alpha>0))return null;
 const mu=Math.max(...f.map(i=>c[i].frictionCoefficient));
 const product=(beta/la)*(2*(delta+mu/alpha)/lt);
 if(!Number.isFinite(product)||!(product<1-128*E*c.length))return null;
 return {method:'MONOTONE_BLOCK_VI_CONTRACTION',normalLowerBound:la,tangentLowerBound:lt,couplingBound:product};
}
export function affineBranchNoise(c,a,b,tolN,tolU){
 const uScale=Math.max(Number.MIN_VALUE,...a.u.flat().map(Math.abs),...b.u.flat().map(Math.abs),...c.map(d=>Math.abs(d.settlementMm-d.gapMm)));
 const forceScale=Math.max(Number.MIN_VALUE,...a.r.map(Math.abs),...b.r.map(Math.abs),...a.f.map(Math.abs),...b.f.map(Math.abs),...c.map(d=>uScale*Math.max(d.normalStiffnessNPerMm??0,d.tangentialStiffnessNPerMm??0)));
 // The affine displacement reconstructs a sum over all bearing-column
 // pairs, not three. Accumulated roundoff grows with term count. Keep the
 // legacy bound through 3 contacts and enlarge only its machine-roundoff
 // factor for longer sums, still capped by the authored tolerances.
 const roundoff=1024*E*Math.max(1,c.length/3);
 return {u:Math.min(tolU,roundoff*uScale),n:Math.min(tolN,roundoff*forceScale)};
}
function pivots(c,br,a,b,tolN,tolU){
 const noise=affineBranchNoise(c,a,b,tolN,tolU),out=[];
 // A negative end margin only requires a branch change *now* when the
 // accepted-start physical margin is zero, not when the root is later.
 const bad=(x,y,e)=>x< -e||Math.abs(x)<=e&&y< -e;
 for(let i=0;i<c.length;i++){
  const mode=br[i],mu=c[i].frictionCoefficient;
  if(mode===OPEN){if(bad(a.gap[i],b.gap[i],noise.u))out.push([i,mu>0?STICK:NORMAL]);continue;}
  if(bad(a.r[i],b.r[i],noise.n)){out.push([i,OPEN]);continue;}
  if(mode===STICK){
   if(bad(mu*a.r[i]-a.f[i],mu*b.r[i]-b.f[i],noise.n))out.push([i,POS]);
   else if(bad(mu*a.r[i]+a.f[i],mu*b.r[i]+b.f[i],noise.n))out.push([i,NEG]);
  }else if(mode===POS||mode===NEG){
   const d=(mode===POS?1:-1)*(b.p[i]-a.p[i]),round=256*E*Math.max(Number.MIN_VALUE,Math.abs(a.p[i]),Math.abs(b.p[i]));
   if(d>round)out.push([i,STICK]);
  }
 }
 return out;
}
// Directional active set, with simultaneous contact pivots first and
// alternate single pivots only on zero margins. A finite, linear search
// bound and visited-mode set preclude the old exponential Cartesian product.
// Any singular/cycling/uncertified branch falls back to the existing solver.
export function selectScalableBranch({contacts,initial,at,admissible,interval,tolN,tolU}){
 const queue=[initial],seen=new Set();let evaluated=0;
 const max=8*contacts.length+8;
 while(queue.length&&evaluated<max){
  const br=queue.shift(),key=br.join('');
  if(seen.has(key))continue;
  seen.add(key);evaluated++;
  const a=at(br,false),b=at(br,true);
  if(!a||!b||!admissible(a))continue;
  const fraction=interval(br,a,b);
  if(fraction>128*E)return {br,a,b,fraction,evaluated};
  const changes=pivots(contacts,br,a,b,tolN,tolU);
  if(!changes.length)continue;
  const next=br.slice();for(const [i,v] of changes)next[i]=v;
  queue.unshift(next);
  for(const [i,v] of changes){const single=br.slice();single[i]=v;queue.push(single);}
 }
 return null;
}
