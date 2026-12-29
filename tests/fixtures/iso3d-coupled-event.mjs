/** Independent 2D Euler–Bernoulli point-compliance oracle (SI) for an inclined
 * distributed-weight cantilever with multiple unilateral Coulomb supports.
 * The oracle enumerates normal/open and signed stick/slip linear branches and
 * commits the displacement reference only from physically admissible states.
 * It imports no production solver, event planner, or candidate results.
 */
import {eventBenchmark as b} from './iso3d-event-analytical.mjs';
const {E,D,t,rho,fluid,ins,insrho,g,L,N}=b,d=D-2*t;
const A=Math.PI*(D*D-d*d)/4,I=Math.PI*(D**4-d**4)/64;
const w=g*(A*rho+Math.PI*d*d/4*fluid+Math.PI*((D+2*ins)**2-D**2)/4*insrho);
const EPS_U=1e-15,EPS_F=1e-8;
const branchName=x=>x.startsWith('SLIP')?'SLIP':x;
const dot=(a,v)=>a.reduce((s,x,i)=>s+x*v[i],0);
function solveLinear(matrix,rhs){
 const M=matrix.map((r,i)=>[...r,rhs[i]]),n=rhs.length;
 for(let i=0;i<n;i++){
  let j=i;for(let k=i+1;k<n;k++)if(Math.abs(M[k][i])>Math.abs(M[j][i]))j=k;
  if(Math.abs(M[j][i])<1e-20)return null;
  [M[i],M[j]]=[M[j],M[i]];const p=M[i][i];
  for(let k=i;k<=n;k++)M[i][k]/=p;
  for(j=0;j<n;j++)if(j!==i){const v=M[j][i];for(let k=i;k<=n;k++)M[j][k]-=v*M[i][k];}
 }
 return M.map(r=>r[n]);
}
function beam(c){
 const cs=Math.cos(c.angle*Math.PI/180),sn=Math.sin(c.angle*Math.PI/180),
  xs=c.contacts.map(r=>L*r.node/N),C=[],u0=[];
 for(const x of xs){
  const ax=-w*sn*(L*x-x*x/2)/(E*A),tr=-w*cs*x*x*(6*L*L-4*L*x+x*x)/(24*E*I);
  let ux=cs*ax-sn*tr,uz=sn*ax+cs*tr;
  if(c.hanger){
   const a=L*c.hanger.node/N,p=Math.min(x,a),q=Math.max(x,a),ka=p/(E*A),kb=p*p*(3*q-p)/(6*E*I);
   ux+=(ka-kb)*cs*sn*c.hanger.forceN;uz+=(ka*sn*sn+kb*cs*cs)*c.hanger.forceN;
  }
  u0.push(ux,uz);
  const xx=[],zz=[];
  for(const a of xs){
   const p=Math.min(x,a),q=Math.max(x,a),ka=p/(E*A),kb=p*p*(3*q-p)/(6*E*I);
   xx.push(ka*cs*cs+kb*sn*sn,(ka-kb)*cs*sn);zz.push((ka-kb)*cs*sn,ka*sn*sn+kb*cs*cs);
  }
  C.push(xx,zz);
 }
 return {xs,C,u0,cs,sn};
}
function branchSets(contacts){
 return contacts.reduce((acc,c)=>acc.flatMap(v=>(c.mu===0?['OPEN','NORMAL']:['OPEN','STICK','SLIP+','SLIP-']).map(x=>[...v,x])),[[]]);
}
function resolve(c,model,f,reference,previous,branches){
 const nx=c.contacts.length*2,{C,u0}=model;
 const base=u0.map(v=>v*f);
 for(const modes of [previous,...branches]){
  const rows=[],rhs=[];
  for(const [i,m] of modes.entries()){
   const x=2*i,z=x+1,r=c.contacts[i],ix=Array(nx).fill(0),iz=[...ix];ix[x]=1;iz[z]=1;
   if(m==='OPEN'){rows.push(ix,iz);rhs.push(0,0);continue;}
   rows.push(C[z]);rhs.push(-r.gapM-base[z]);
   if(m==='STICK'){rows.push(C[x]);rhs.push(reference[i]-base[x]);}
   else{ix[z]=m==='SLIP+'?r.mu:m==='SLIP-'?-r.mu:0;rows.push(ix);rhs.push(0);}
  }
  const F=solveLinear(rows,rhs);if(!F)continue;
  const U=base.map((u,i)=>u+dot(C[i],F));
  if(!modes.every((m,i)=>{
   const x=2*i,z=x+1,r=c.contacts[i],rx=F[x],rz=F[z],rel=U[x]-reference[i];
   if(m==='OPEN')return U[z]+r.gapM>=-EPS_U;
   if(rz< -EPS_F)return false;
   if(m==='NORMAL')return true;
   if(m==='STICK')return Math.abs(rx)<=r.mu*rz+EPS_F;
   return (m==='SLIP+'?rel:-rel)>=-EPS_U;
  }))continue;
  const next=reference.map((v,i)=>modes[i]==='STICK'?v:U[2*i]);
  return {F,U,modes,next};
 }
 throw Error('No admissible branch at '+f+' '+JSON.stringify(c));
}
export function coupledOracle(c,{steps=8192}={}){
 const model=beam(c),branches=branchSets(c.contacts);
 let reference=c.contacts.map(()=>0),previous=c.contacts.map(()=> 'OPEN'),res=null;
 const transitions=[];
 for(let i=1;i<=steps;i++){
  const f=i/steps;
  res=resolve(c,model,f,reference,previous,branches);
  for(const [j,m] of res.modes.entries())if(m!==previous[j])transitions.push({node:c.contacts[j].node,from:branchName(previous[j]),to:branchName(m),fraction:f});
  previous=res.modes;reference=res.next;
 }
 const {F,U,modes}=res,{xs,cs,sn}=model;
 const support=c.contacts.map((r,i)=>({node:r.node,reactionN:[F[2*i],0,F[2*i+1]],displacementMm:[U[2*i]*1000,0,U[2*i+1]*1000],branch:branchName(modes[i])}));
 const rootForceN=[-support.reduce((s,v)=>s+v.reactionN[0],0),0,w*L-(c.hanger?.forceN??0)-support.reduce((s,v)=>s+v.reactionN[2],0)];
 const rootMomentNmm=[0,-(cs*w*L*L/2-cs*(c.hanger?.forceN??0)*L*(c.hanger?.node??0)/N-support.reduce((s,v,i)=>s+xs[i]*(cs*v.reactionN[2]-sn*v.reactionN[0]),0))*1000,0];
 return {support,rootForceN,rootMomentNmm,transitions,massKg:w*L/g,steps};
}

// Authored from beam compliance and load distribution before viewing native
// outputs: six W gap/friction interactions and six W+H lift-off paths.
const contact=(node,gapM,mu)=>({node,gapM,mu});
export const coupledEventCases=[
 {id:'W-30-low-high',angle:30,contacts:[contact(1,.000003,.05),contact(3,.00003,.2)]},
 {id:'W-150-low-high',angle:150,contacts:[contact(1,.000003,.05),contact(3,.00003,.2)]},
 {id:'W-45-mixed',angle:45,contacts:[contact(1,.000015,.35),contact(3,.0001,.05)]},
 {id:'W-135-mixed',angle:135,contacts:[contact(1,.000015,.35),contact(3,.0001,.05)]},
 {id:'W-60-zero-positive',angle:60,contacts:[contact(1,0,.05),contact(3,.00003,.2)]},
 {id:'W-120-zero-positive',angle:120,contacts:[contact(1,0,.05),contact(3,.00003,.2)]},
 {id:'WH-hidden-horizontal',angle:0,contacts:[contact(2,.000015,.2),contact(3,.00003,.2)],hanger:{node:1,forceN:1000}},
 {id:'WH-reopen-near',angle:0,contacts:[contact(1,.000003,.2),contact(3,.00003,.2)],hanger:{node:2,forceN:600}},
 {id:'WH-reopen-far',angle:0,contacts:[contact(1,.00001,.2),contact(3,.00003,.2)],hanger:{node:4,forceN:400}},
 {id:'WH-inclined-15',angle:15,contacts:[contact(2,.00001,.2),contact(3,.00003,.2)],hanger:{node:1,forceN:1000}},
 {id:'WH-inclined-165',angle:165,contacts:[contact(2,.00001,.2),contact(3,.00003,.2)],hanger:{node:1,forceN:1000}},
 {id:'WH-30-reopen',angle:30,contacts:[contact(1,.000003,.2),contact(3,.00003,.2)],hanger:{node:2,forceN:600}},
];
