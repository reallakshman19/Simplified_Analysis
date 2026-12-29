// Isotropic elastic tangential spring in series with a Coulomb slider.
// Support-on-pipe friction f = -k*(u-p); p is the plastic reference.
export function tangentialRecord({t,ref,relative,friction,kt,active,mode}){
 const map=v=>t[0].map((x,i)=>x*v[0]+t[1][i]*v[1]);
 const elastic=active?friction.map(v=>-v/kt):[0,0];
 const increment=relative.map((v,i)=>v-elastic[i]);
 const next=active&&mode==='STICK'?ref:ref.map((v,i)=>v+increment[i]);
 return {tangentialStiffnessNPerMm:kt,tangentialElasticDisplacementMm:map(elastic),
  plasticReferenceMm:map(next),slipMm:increment,slipGlobalMm:map(increment),
  tangentialSpringEnergyNmm:active?friction.reduce((s,v)=>s+v*v,0)/(2*kt):0};
}
export function regularizedCompliance(columns,kt){
 return kt==null?columns:columns.map((col,i)=>col.map((v,j)=>v+(i===j?1/kt:0)));
}
export function nextFrictionReference(record,displacement){
 return record?.tangentialStiffnessNPerMm!=null&&record.active?record.plasticReferenceMm:displacement;
}
export function frictionIncrementWork(record){
 return record.mode==='SLIP'?Math.max(0,-record.frictionGlobalN.reduce((s,v,i)=>s+v*record.slipGlobalMm[i],0)):0;
}
