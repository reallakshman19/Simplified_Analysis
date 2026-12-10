import {integrate01,taperedSectionAt} from './taperedMember.js';
import {distributedPolynomial,consistentDistributedLoads} from './distributedLoads.js';
// Exact force-based member load interpolation for variable EA/EI (quadrature).
// The simply-supported particular stress resultant plus the homogeneous end
// moment basis uses the same integrated flexibility as tapered stiffness.
export function memberDistributedLoads(L,mean,variation,mechanics){
 const sec=mechanics.sec;
 if(!sec?.taper)return consistentDistributedLoads(L,mean,variation);
 const {start,end}=sec.taper,p=distributedPolynomial(mean,variation),out=Array(12).fill(0);
 const A=t=>taperedSectionAt(start,end,t).A,I=t=>taperedSectionAt(start,end,t).I;
 const inverseEA=t=>1/(mechanics.E*sec.factor*A(t)),inverseEI=t=>mechanics.flex/(mechanics.E*sec.factor*I(t));
 const integral=(q,k=0)=>q.reduce((sum,v,i)=>sum+v/(i+k+1),0);
 const cumulative=(q,t)=>L*q.reduce((sum,v,i)=>sum+v*t**(i+1)/(i+1),0);
 // Compatibility of axial end displacement with spatially varying EA.
 const qa=L*integral(p[0]),fA=integrate01(t=>cumulative(p[0],t)*inverseEA(t))/integrate01(inverseEA);
 out[0]=fA;out[6]=qa-fA;
 const B=mechanics.bending;
 if(!B||!B.flat().every(Number.isFinite))throw Error('Tapered distributed loading requires integrated bending flexibility.');
 for(const [axis,ids,sign] of [[1,[1,5,7,11],1],[2,[2,4,8,10],-1]]){
  const q=p[axis],total=L*integral(q),simpleA=L*(integral(q)-integral(q,1));
  // Internal particular moment has zero values at both member ends.
  const M=t=>-simpleA*L*t+L*L*q.reduce((sum,v,j)=>sum+v*t**(j+2)/((j+1)*(j+2)),0);
  const a=L*integrate01(t=>-(1-t)*M(t)*inverseEI(t)),b=L*integrate01(t=>t*M(t)*inverseEI(t));
  const pa=B[0][0]*a+B[0][1]*b,pb=B[1][0]*a+B[1][1]*b;
  const forceA=simpleA+(pa+pb)/L;
  out[ids[0]]=forceA;out[ids[1]]=sign*pa;out[ids[2]]=total-forceA;out[ids[3]]=sign*pb;
 }
 return out;
}
