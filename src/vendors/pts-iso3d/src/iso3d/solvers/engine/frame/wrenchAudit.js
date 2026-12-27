// Independent unit-specific accumulation of the actual assembled load and support
// vectors. Absolute sums establish cancellation scales; compensated sums retain
// small residuals without mixing N with N·mm.
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const six=()=>[0,0,0,0,0,0];
export function auditGlobalWrench(nodes,mechanical,reactions){
 const sum=six(),comp=six(),scale=six();
 const add=(i,v)=>{const next=sum[i]+v;comp[i]+=Math.abs(sum[i])>=Math.abs(v)?(sum[i]-next)+v:(v-next)+sum[i];sum[i]=next;scale[i]+=Math.abs(v);};
 for(let i=0;i<nodes.length;i++)for(const vector of [mechanical,reactions]){
  const n=nodes[i],force=vector.slice(6*i,6*i+3),moment=vector.slice(6*i+3,6*i+6),arm=cross([n.x,n.y,n.z],force);
  for(let j=0;j<3;j++){add(j,force[j]);add(j+3,moment[j]);add(j+3,arm[j]);}
 }
 const balance=sum.map((v,i)=>v+comp[i]);
 return {basis:'ACTUAL_ASSEMBLED_MECHANICAL_AND_SUPPORT_WRENCH_AT_GLOBAL_ORIGIN',forceResidualN:balance.slice(0,3),momentResidualNmm:balance.slice(3),forceScaleN:scale.slice(0,3),momentScaleNmm:scale.slice(3)};
}
// Declared numerical diagnostic tolerances, not physical allowable stresses.
export function verifyDimensionedWrench(audit,{relTol=1e-6,forceAbsTolN=1e-4,momentAbsTolNmm=1e-2}={}){
 const groups=[['force','N',audit?.forceResidualN,audit?.forceScaleN,forceAbsTolN],['moment','Nmm',audit?.momentResidualNmm,audit?.momentScaleNmm,momentAbsTolNmm]];
 const checks=groups.flatMap(([kind,unit,residual,scale,absTol])=>[0,1,2].map(i=>{
  const actual=residual?.[i],basis=scale?.[i],limit=Number.isFinite(basis)&&basis>=0?Math.max(absTol,relTol*basis):null;
  return {key:kind+'_'+['X','Y','Z'][i],unit,residual:actual??null,scale:basis??null,limit,passed:Number.isFinite(actual)&&limit!=null&&Math.abs(actual)<=limit};
 }));
 return {passed:checks.every(x=>x.passed),checks,tolerances:{relTol,forceAbsTolN,momentAbsTolNmm}};
}
