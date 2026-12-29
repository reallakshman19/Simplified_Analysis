/** Independent two-bearing cantilever reference, Euler-Bernoulli bending and
 * axial bar Green functions; no production imports. Exact normal active-set
 * breakpoints and piecewise-affine tangential return map with Coulomb cap.
 * Geometry: one continuous beam, common structural flexibility off-diagonal. */
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),scale=(a,t)=>a.map(v=>v*t);
const mul=(a,v)=>a.map(r=>r.reduce((s,x,i)=>s+x*v[i],0));
const maxabs=v=>Math.max(...v.map(Math.abs));
function solve2(M,b){const d=M[0][0]*M[1][1]-M[0][1]*M[1][0];if(!(Math.abs(d)>1e-20))throw Error('Independent two-station matrix singular');return [(b[0]*M[1][1]-M[0][1]*b[1])/d,(M[0][0]*b[1]-b[0]*M[1][0])/d];}
function iMatrix(x,flag,k){return x.map((r,i)=>r.map((v,j)=>flag[i]?v+(i===j?1/k[i]:0):+(i===j)));}
const same=(a,b,t)=>maxabs(sub(a,b))<=t;
const FE=1e-7,RE=1e-8; // numerical agreement for branch selection, not an engineering tolerance
export function c27Cases(){
 const result=[];
 for(let j=0;j<10;j++)for(const sign of [1,-1]){
  const L=1000+j*38,x=[L*(.42+.012*j),L],d=100+4*j,w=5+.3*j,E=195000+1000*j,m=[75+3*j,110+4*j],EI=E*Math.PI*(d**4-(d-2*w)**4)/64,EA=E*Math.PI*(d*d-(d-2*w)**2)/4;
  const B=x.map(i=>x.map(k=>Math.min(i,k)**2*(3*Math.max(i,k)-Math.min(i,k))/(6*EI)));
  const A=x.map(i=>x.map(k=>Math.min(i,k)/EA));
  const unit=m.map(v=>v/1000),free=mul(B,unit),g=free.map((v,i)=>v*(i===0?1600+100*j:3150+145*j)),kn=[6000+200*j,9000+300*j],kt=[8500+550*j,12000+400*j],mu=[.24+.015*j,.42+.02*j];
  // Prescribed signed non-proportional acceleration vertices. Two independent
  // seat/release cycles separated by reversal; both contact points share A/B.
  const a=[[0,0],[20000,-1100],[48000,-12000],[-55000,-2400],[24000,3500],[-74000,-14000],[82000,-10000],[-27000,2000],[51000,-15500],[-14000,-3900],[0,0]].map(([ax,az])=>[sign*ax,az]);
  const id='C27-two-bearing-'+(j+1)+'-'+(sign===1?'forward':'mirror');
  result.push({id,x,d,w,E,m,B,A,g,kn,kt,mu,a});
 }
 return result;
}
function normalBranch(c,mask,fz){
 const flag=[!!(mask&1),!!(mask&2)],u0=mul(c.B,fz),r=solve2(iMatrix(c.B,flag,c.kn),flag.map((on,i)=>on?-c.g[i]-u0[i]:0));
 const q=mul(c.B,add(fz,r));return {flag,r,q,test:flag.map((on,i)=>on?r[i]:q[i]+c.g[i])};
}
function normalSpans(c,f0,f1){
 const starts=[0,1],branches=[];
 for(let mask=0;mask<4;mask++){
  const a=normalBranch(c,mask,f0),b=normalBranch(c,mask,f1);let lo=0,hi=1;
  for(let i=0;i<2;i++){const v=a.test[i],dv=b.test[i]-v;if(Math.abs(dv)<1e-15){if(v<-RE)hi=-1;}else if(dv>0)lo=Math.max(lo,-v/dv);else hi=Math.min(hi,-v/dv);}
  if(lo<=hi+1e-12&&hi>=-1e-12&&lo<=1+1e-12){lo=Math.max(0,lo);hi=Math.min(1,hi);starts.push(lo,hi);branches.push({mask,lo,hi});}
 }
 const cuts=[...new Set(starts.map(t=>Math.round(t*1e14)/1e14))].sort((a,b)=>a-b);
 const spans=[];
 for(let i=1;i<cuts.length;i++){
  const lo=cuts[i-1],hi=cuts[i];if(hi-lo<1e-13)continue;
  const mid=(lo+hi)/2,branch=branches.find(b=>mid>=b.lo-1e-13&&mid<=b.hi+1e-13);
  if(!branch)throw Error('Independent normal interval missing');
  if(spans.at(-1)?.mask===branch.mask)spans.at(-1).hi=hi;
  else spans.push({lo,hi,mask:branch.mask});
 }
 return spans;
}
const branchList=flag=>flag.reduce((a,on)=>a.flatMap(x=>(on?[1,2,3]:[0]).map(y=>[...x,y])),[[]]);
function tangentBranch(c,branch,p,f,rn){
 const stick=branch.map(b=>b===1),cap=rn.map((v,i)=>Math.max(0,v)*c.mu[i]);
 const fixed=branch.map((b,i)=>b===2?cap[i]:b===3?-cap[i]:0);
 const u0=mul(c.A,f),b=branch.map((v,i)=>v===1?p[i]-u0[i]:fixed[i]);
 const fr=solve2(iMatrix(c.A,stick,c.kt),b),u=mul(c.A,add(f,fr));
 const next=branch.map((b,i)=>b===1?p[i]:b===0?u[i]:u[i]+fr[i]/c.kt[i]);
 return {fr,u,p:next,cap};
}
/** Branch continuation on one normal-active interval using exact affine
 * bearing pressure and Coulomb limit. Select a branch continuous with the
 * previous accepted state and physically consistent sliding direction.
 * Stop exactly when a sticking friction component reaches its cap. */
function tangentSpan(c,mask,lo,hi,f0,f1,z0,z1,state,events){
 const flag=[!!(mask&1),!!(mask&2)];let t=lo;
 const at=(b,p,v)=>tangentBranch(c,b,p,mix(f0,f1,v),normalBranch(c,mask,mix(z0,z1,v)).r);
 const p=state.p.slice();
 for(let i=0;i<2;i++)if(!flag[i]||!state.flag[i])p[i]=state.u[i];
 let prev={...state,p,flag};let n=0;const work=[...(state.work??[0,0])];
 while(t<hi-1e-13){
  if(++n>30)throw Error('Independent tangential event cycle');
  let best=null;
  for(const br of branchList(flag)){
   const a=at(br,prev.p,t),b=at(br,prev.p,hi);
   if(!same(a.fr,prev.fr,FE)||!same(a.u,prev.u,RE)||!same(a.p,prev.p,RE))continue;
   let frac=1,valid=true;
   for(let i=0;i<2;i++){
    if(br[i]===1){
     for(const s of [1,-1]){
      const v=a.cap[i]+s*a.fr[i],w=b.cap[i]+s*b.fr[i];
      if(v<-FE){valid=false;break;}
      if(w<-FE)frac=Math.min(frac,Math.max(0,v)/(v-w));
     }
    }else if(br[i]===2||br[i]===3){
     const sign=br[i]===2?1:-1;
     if(sign*(b.p[i]-a.p[i])>RE)valid=false;
    }
   }
   if(!valid||frac<1e-12)continue;
   if(!best||frac>best.frac)best={br,a,b,frac};
  }
  if(!best)throw Error('No continuous independent tangential branch at '+t);
  const end=t+(hi-t)*Math.min(1,best.frac),next=at(best.br,prev.p,end);
  const mode=best.br.map(b=>b===0?'OPEN':b===1?'STICK':'SLIP');
  if(end<hi-1e-12)events.push({t:end,kind:'TANGENT_BRANCH',mode,fr:next.fr});
  for(let j=0;j<2;j++)if(mode[j]==='SLIP')work[j]+=-.5*(next.fr[j]+prev.fr[j])*(next.p[j]-prev.p[j]);
  prev={...next,flag,mode,work:[...work]};
  t=end;
 }
 return prev;
}
export function c27Reference(c){
 let state={u:[0,0],fr:[0,0],p:[0,0],flag:[false,false],mode:['OPEN','OPEN']},prev=[0,0],history=[],dissipativeSlip=0;
 const force=(a,i)=>c.m.map(m=>m*a[i]/1000);
 let pathEvents=0,liftReseat=0;
 for(const [i,next] of c.a.entries()){
  const f0=force(prev,0),f1=force(next,0),z0=force(prev,1),z1=force(next,1),spans=normalSpans(c,z0,z1),events=[];
  for(const {lo,hi,mask} of spans){
   const old=state.flag,flag=[!!(mask&1),!!(mask&2)];
   for(let j=0;j<2;j++)if(old[j]!==flag[j]){events.push({t:lo,kind:flag[j]?'SEAT':'LIFT',contact:j});if(flag[j]&&i>3)liftReseat++;}
   const pre=state;
   state=tangentSpan(c,mask,lo,hi,f0,f1,z0,z1,state,events);
   dissipativeSlip+=state.p.reduce((s,v,j)=>s+(state.flag[j]?Math.abs(v-pre.p[j]):0),0);
  }
  const end=spans.at(-1),n=normalBranch(c,end.mask,z1),totalX=add(f1,state.fr),totalZ=add(z1,n.r);
  const rx=-totalX.reduce((a,b)=>a+b,0),rz=-totalZ.reduce((a,b)=>a+b,0),my=c.x.reduce((s,x,j)=>s+x*totalZ[j],0);
  pathEvents+=events.length;
  history.push({id:'step-'+i,forceX:state.fr,forceZ:n.r,ux:state.u,uz:n.q,ref:state.p,mode:state.mode,work:state.work,rx,rz,my,events});
  prev=next;
 }
 return {history,pathEvents,liftReseat,dissipativeSlip,method:'independent continuous beam Green flexibility and exact normal active-set / affine tangential branches'};
}
export function c27Input(c,loose=false){
 const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:c.x[0],y:0,z:0,meta:{massKg:c.m[0]}},{id:'C',x:c.x[1],y:0,z:0,meta:{massKg:c.m[1]}}],
 segments:[{id:'AB',startNodeId:'A',endNodeId:'B'},{id:'BC',startNodeId:'B',endNodeId:'C'}].map(s=>({...s,type:'PIPE',diameter:c.d,thickness:c.w,material:'Carbon Steel',meta:{massKg:0,modulusMPa:c.E,poisson:.3,fluidDensityKgM3:0,insulationThicknessMm:0,insulationDensityKgM3:0,stiffnessFactor:1}}))};
 const contacts=['B','C'].map((nodeId,i)=>({id:'bearing-'+i,nodeId,normal:[0,0,1],bilateral:false,normalStiffnessNPerMm:c.kn[i],gapMm:c.g[i],frictionCoefficient:c.mu[i],tangentialStiffnessNPerMm:c.kt[i]}));
 const baseSettings={thermalEnabled:false,pressureMPa:0,includeNodeLoads:false,includeMovements:false,contacts,accelerationMmS2:[0,0,0],caseMechanicalFactor:1,caseThermalFactor:0,contactToleranceN:loose?1e-6:1e-8,contactToleranceMm:loose?1e-7:1e-9,linearSolver:'dense'};
 return {geometry,baseSettings,steps:c.a.map(([x,z],i)=>({id:'step-'+i,settings:{accelerationMmS2:[x,0,z]}}))};
}
