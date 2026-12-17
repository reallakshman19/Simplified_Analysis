// Local element deformations are evaluated before multiplication by stiffness.
// For rigid motion about station i, d_j = d_i + theta_i × (L,0,0), so the
// remaining local DOFs do not contain the common translations or rotations.
const SPLIT=134217729;
const add=(h,l,v)=>{
 const s=h+v,z=s-h,e=(h-(s-z))+(v-z)+l,x=s+e;
 return [x,e-(x-s)];
};
const plus=(a,b)=>{const [h,l]=add(a[0],a[1],b[0]);return add(h,l,b[1]);};
const neg=([a,b])=>[-a,-b];
const product=(a,b)=>{
 const x=a*b,pa=SPLIT*a,ah=pa-(pa-a),al=a-ah,pb=SPLIT*b,bh=pb-(pb-b),bl=b-bh;
 return [x,((ah*bh-x)+ah*bl+al*bh)+al*bl];
};
const mul=(a,v)=>plus(product(a[0],v),product(a[1],v));
const value=v=>v[0]+v[1];
const rowTimes=(row,uv)=>row.reduce((a,v,i)=>v?plus(a,mul(uv[i],v)):a,[0,0]);

export function prepareElasticResidual(els){
 const elements=els.map(e=>({...e,
  rotation:e.T.slice(0,3).map(row=>row.slice(0,3)),
  globalColumns:e.T[0].map((_,i)=>e.T.map(row=>row[i])),
  deformColumns:e.kl.map(row=>row.slice(6)),
 }));
 return (u,low,rhs,spring,free)=>{
  const physical=u.map(()=>[0,0]),memberEnds=new Map();
  for(const e of elements){
   const a=e.ix.map(i=>[u[i],low[i]]),rel=a.slice(6).map((v,i)=>plus(v,neg(a[i])));
   const rotationAtI=e.rotation.map(row=>rowTimes(row,a.slice(3,6)));
   const theta=e.rotation.map(row=>rowTimes(row,rel.slice(3,6)));
   const d=e.rotation.map(row=>rowTimes(row,rel.slice(0,3)));
   d[1]=plus(d[1],mul(rotationAtI[2],-e.L));
   d[2]=plus(d[2],mul(rotationAtI[1],e.L));
   const deformation=[...d,...theta],q=e.deformColumns.map(row=>rowTimes(row,deformation));
   memberEnds.set(e.s.id,q.map((v,i)=>value(plus(v,[-e.pl[i],0]))));
   for(let k=0;k<12;k++){const i=e.ix[k];physical[i]=plus(physical[i],rowTimes(e.globalColumns[k],q));}
  }
  const internal=physical.map((v,i)=>plus(v,mul([u[i],low[i]],spring[i])));
  const residual=internal.map((v,i)=>value(plus(v,[-rhs[i],0])));
  let forceN=0,momentNmm=0;
  for(const i of free){
   if(i%6<3)forceN=Math.max(forceN,Math.abs(residual[i]));
   else momentNmm=Math.max(momentNmm,Math.abs(residual[i]));
  }
  return {memberEnds,physical,residual,forceN,momentNmm,max:Math.max(forceN,momentNmm)};
 };
}

export function refineElasticEquilibrium(evaluate,solve,{u:initial,fixed,free,rhs,spring,tolerance,maxSteps=4}){
 let u=[...initial],low=u.map(()=>0),state=evaluate(u,low,rhs,spring,free);
 const before={forceN:state.forceN,momentNmm:state.momentNmm};
 if(!Number.isFinite(state.max))return null;
 const zeroFixed=new Map([...fixed.keys()].map(i=>[i,0]));
 let corrections=0;
 while(state.max>tolerance&&corrections<maxSteps){
  let delta;
  try{delta=solve(state.residual.map(v=>-v),zeroFixed,spring).u;}catch{break;}
  const candidate=[...u],tails=[...low];
  for(const i of free)[candidate[i],tails[i]]=add(u[i],low[i],delta[i]);
  const next=evaluate(candidate,tails,rhs,spring,free);
  if(!(next.max<state.max))break;
  u=candidate;low=tails;state=next;corrections++;
 }
 const reactions=state.physical.map((v,i)=>fixed.has(i)?value(plus(v,[-rhs[i],0])):-value(mul([u[i],low[i]],spring[i])));
 return {u,reactions,physicalEnds:state.memberEnds,residual:state.max,refinement:{
  method:'MEMBER_DEFORMATION_RESIDUAL',corrections,before,
  after:{forceN:state.forceN,momentNmm:state.momentNmm},tolerance,
 }};
}
