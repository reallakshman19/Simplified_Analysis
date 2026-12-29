import {physicalRecoveryBasis,quadrature} from '../flexibility/recovery.js';
import {sectionWrench} from '../flexibility/physicalMember.js';
// Shared signed local section-force recovery. t = x/L; each interval has its own limits.
import {distributedPolynomial} from './distributedLoads.js';
export const forceKeys=['axialN','shearYN','shearZN','torsionNmm','bendingYNmm','bendingZNmm'];
export const evaluatePolynomial=(c,t)=>c.reduceRight((sum,v)=>sum*t+v,0);
export function sectionForceIntervals({lengthMm:L,endForces:f,distributedLoad:q,distributedVariation,pointLoads=[]}){
 if(!(L>0&&Number.isFinite(L))||f?.length!==12||!f.every(Number.isFinite)||q?.length!==3||!q.every(Number.isFinite))throw Error('Invalid section-force recovery input.');
 if(!Array.isArray(pointLoads)||pointLoads.some(p=>!Number.isFinite(p.positionMm)||p.positionMm<0||p.positionMm>L||p.forceN?.length!==3||p.momentNmm?.length!==3||![...p.forceN,...p.momentNmm].every(Number.isFinite)))throw Error('Invalid member point load.');
 const cuts=[...new Set([0,...pointLoads.map(p=>p.positionMm/L),1])].sort((a,b)=>a-b);
 const p=distributedPolynomial(q,distributedVariation),intervals=[];
 for(let i=1;i<cuts.length;i++){
  const lo=cuts[i-1],hi=cuts[i];
  const n=[-f[0],...p[0].map((v,i)=>-v*L/(i+1))],vy=[-f[1],...p[1].map((v,i)=>-v*L/(i+1))],vz=[-f[2],...p[2].map((v,i)=>-v*L/(i+1))];
  const my=[-f[4],...vz.map((v,i)=>v*L/(i+1))],mz=[-f[5],...vy.map((v,i)=>-v*L/(i+1))];let torque=-f[3];
  for(const point of pointLoads.filter(p=>p.positionMm/L<=lo)){
   const [Fx,Fy,Fz]=point.forceN,[Mx,My,Mz]=point.momentNmm,x=point.positionMm;
   n[0]-=Fx;vy[0]-=Fy;vz[0]-=Fz;torque-=Mx;
   my[0]+=Fz*x-My;my[1]-=Fz*L;mz[0]-=Fy*x+Mz;mz[1]+=Fy*L;
  }
  const coefficients={axialN:n,shearYN:vy,shearZN:vz,torsionNmm:[torque],bendingYNmm:my,bendingZNmm:mz};
  if(!Object.values(coefficients).every(c=>c.every(Number.isFinite)))throw Error('Nonfinite recovery polynomial.');
  intervals.push({lo,hi,coefficients});
 }
 return intervals;
}
// Exact polynomial integral in normalized coordinates. Bending only, constant effective EI.
export function recoveredBendingEnergy(elementResults={}){
 let sum=0;const members=[],unavailable=[];
 for(const [id,e] of Object.entries(elementResults)){
  const input=e.recoveryInput,ey=e.EIy,ez=e.EIz;
  if(e.curveRecord&&ey>0&&ez>0){const b=physicalRecoveryBasis(e.curveRecord);let value=0;quadrature(b.el.path.L,(s,w)=>{const t=b.el.path.tangent(s),z=b.el.m.arc.normal,y=[z[1]*t[2]-z[2]*t[1],z[2]*t[0]-z[0]*t[2],z[0]*t[1]-z[1]*t[0]],m=sectionWrench(b.el.path,b.el.q,b.el.a,b.w,s).slice(3),dot=v=>m.reduce((a,x,i)=>a+x*v[i],0);value+=w*(dot(y)**2/ey+dot(z)**2/ez)/2;});sum+=value;members.push({id,energyNmm:value,basis:'NATIVE_CURVED_SECTION_QUADRATURE'});continue;}
  if(!input||!e.section||e.section.taper||!(ey>0&&ez>0&&Number.isFinite(ey)&&Number.isFinite(ez))){unavailable.push({id,reason:'Constant effective EI and recovery input required'});continue;}
  try{
   // Five-point Gauss-Legendre integrates squared degree-four moments exactly.
   const xs=[0,-.5384693101056831,.5384693101056831,-.906179845938664,.906179845938664],ws=[.5688888888888889,.4786286704993665,.4786286704993665,.2369268850561891,.2369268850561891];
   const energy=sectionForceIntervals(input).reduce((total,{lo,hi,coefficients:c})=>{
    const half=(hi-lo)/2,mid=(hi+lo)/2;
    return total+input.lengthMm*half*xs.reduce((v,x,i)=>{const t=mid+half*x,my=evaluatePolynomial(c.bendingYNmm,t),mz=evaluatePolynomial(c.bendingZNmm,t);return v+ws[i]*(my*my/ey+mz*mz/ez)/2;},0);
   },0);
   if(!Number.isFinite(energy))throw Error('Nonfinite energy');
   sum+=energy;members.push({id,energyNmm:energy});
  }catch(error){unavailable.push({id,reason:error.message});}
 }
 return {basis:'RECOVERED_ELASTIC_BENDING_CONSTANT_EFFECTIVE_EI_ONLY',energyNmm:members.length?sum:null,members,unavailable,coverage:!members.length?'UNAVAILABLE':unavailable.length?'PARTIAL':'COMPLETE_ELASTIC_MEMBER_COVERAGE'};
}
