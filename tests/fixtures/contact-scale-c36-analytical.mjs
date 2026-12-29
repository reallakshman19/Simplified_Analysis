// Independent planar Euler-Bernoulli cantilever / axial rod flexibility oracle.
// No production imports. Normal active sets are exhaustively enumerated over
// the prescribed affine force leg; tangential capped-force branches are
// enumerated only when their prior state admits them. Fixed normal response
// makes the tangential problem a strictly convex box-constrained compliance.
const mul=(A,x)=>A.map(row=>row.reduce((s,v,i)=>s+v*x[i],0));
const sum=x=>x.reduce((a,b)=>a+b,0),add=(a,b)=>a.map((v,i)=>v+b[i]),mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),scale=(a,t)=>a.map(v=>v*t);
const maxabs=a=>Math.max(...a.map(Math.abs));
const close=(a,b,t)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<=t);
function solve(M,b){
 const a=M.map((r,i)=>[...r,b[i]]),n=b.length;
 for(let i=0;i<n;i++){
  let j=i;for(let k=i+1;k<n;k++)if(Math.abs(a[k][i])>Math.abs(a[j][i]))j=k;
  [a[i],a[j]]=[a[j],a[i]];if(Math.abs(a[i][i])<1e-24)throw Error('singular independent flexibility');
  for(let k=i+1;k<n;k++){const r=a[k][i]/a[i][i];for(let l=i;l<=n;l++)a[k][l]-=r*a[i][l];}
 }
 const x=Array(n);for(let i=n-1;i>=0;i--)x[i]=(a[i][n]-sum(a[i].slice(i+1,n).map((v,j)=>v*x[i+j+1])))/a[i][i];return x;
}
const matrix=(A,active,k)=>A.map((row,i)=>row.map((v,j)=>active[i]?v+(i===j?1/k[i]:0):+(i===j)));
export function c36Cases(){
 const out=[];
 for(let j=0;j<10;j++)for(const mirror of [1,-1]){
  const n=4+j%5,x=Array.from({length:n},(_,i)=>(i+1)*(700+30*j)),diameter=130+5*j,wall=6+.2*j,E=194000+1200*j,
   EA=E*Math.PI*(diameter**2-(diameter-2*wall)**2)/4,EI=E*Math.PI*(diameter**4-(diameter-2*wall)**4)/64;
  const A=x.map(i=>x.map(k=>Math.min(i,k)/EA)),B=x.map(i=>x.map(k=>Math.min(i,k)**2*(3*Math.max(i,k)-Math.min(i,k))/(6*EI)));
  const kn=x.map((_,i)=>1500+150*j+160*i),kt=x.map((_,i)=>2200+170*j+180*i),mu=x.map((_,i)=>(j===8&&i===1)?0:.25+.025*(i%4));
  const seed=x.map((_,i)=>22+2*j+3*i),g=add(mul(B,seed),seed.map((r,i)=>r/kn[i])),seat=scale(solve(B,g),-1);
  // Force vertices crafted from exact Green flexibility. Even families seat
  // every bearing simultaneously; odd families have nonproportional normal
  // vertices (some remain open or re-seat later). Every bearing interacts.
  const z=f=>scale(seat,f),uneven=(factor,off)=>solve(B,g.map((v,i)=>-v*(factor+off*((i%3)-1))));
  const axial=(factor)=>scale(x.map((_,i)=>250+14*i+12*j),factor*mirror);
  const path=[
   [axial(0),z(0)],[axial(5),z(1.9)],[axial(-5),j%2?uneven(1.45,.10):z(1.9)],
   [axial(4),j%2?uneven(.60,.10):z(.35)],[axial(-6),j%2?uneven(1.67,.10):z(2.2)],
   [axial(6),z(1.85)],[axial(-4),z(.35)],[axial(0),z(0)],[axial(0),z(0)]
  ];
  out.push({id:'C36-'+(j+1)+(mirror>0?'-forward':'-mirror'),n,x,A,B,diameter,wall,E,kn,kt,mu,g,path});
 }
 return out;
}
function normal(c,on,load){
 const free=mul(c.B,load),r=solve(matrix(c.B,on,c.kn),on.map((v,i)=>v?-c.g[i]-free[i]:0)),u=mul(c.B,add(load,r));
 return {r,u,margin:on.map((v,i)=>v?r[i]:u[i]+c.g[i])};
}
function normalIntervals(c,z0,z1){
 const branches=[];
 for(let mask=0;mask<2**c.n;mask++){
  const on=c.x.map((_,i)=>!!(mask&(1<<i))),a=normal(c,on,z0),b=normal(c,on,z1);let lo=0,hi=1;
  for(let i=0;i<c.n;i++){
   const v=a.margin[i],w=b.margin[i],dv=w-v;
   if(Math.abs(dv)<1e-14){if(v<-1e-9)hi=-1;}
   else if(dv>0)lo=Math.max(lo,-v/dv);else hi=Math.min(hi,-v/dv);
  }
  if(hi-lo>1e-11&&hi>0&&lo<1)branches.push({lo:Math.max(0,lo),hi:Math.min(1,hi),on,mask});
 }
 const cuts=[0,1,...branches.flatMap(b=>[b.lo,b.hi])].sort((a,b)=>a-b).filter((v,i,a)=>!i||v-a[i-1]>1e-10);
 const spans=[];for(let i=1;i<cuts.length;i++){
  const lo=cuts[i-1],hi=cuts[i],mid=(lo+hi)/2,b=branches.find(x=>mid>x.lo-1e-10&&mid<x.hi+1e-10);
  if(!b)throw Error('independent normal path uncovered '+mid);
  if(spans.at(-1)?.mask===b.mask)spans.at(-1).hi=hi;else spans.push({...b,lo,hi});
 }
 return spans;
}
function tan(c,br,ref,load,r){
 const stick=br.map(b=>b==='STICK'),cap=r.map((v,i)=>Math.max(0,v)*c.mu[i]),free=mul(c.A,load);
 const f=solve(matrix(c.A,stick,c.kt),br.map((b,i)=>stick[i]?ref[i]-free[i]:b==='PLUS'?cap[i]:b==='MINUS'?-cap[i]:0));
 const u=mul(c.A,add(load,f)),p=br.map((b,i)=>stick[i]?ref[i]:u[i]+(b==='PLUS'||b==='MINUS'?f[i]/c.kt[i]:0));
 return {f,u,p,cap};
}
function branches(c,on,prior,r){
 return on.reduce((rows,v,i)=>{
  let list;
  if(!v||c.mu[i]===0)list=['FREE'];else{
   const cap=Math.max(0,r[i])*c.mu[i],f=prior.f[i];list=['STICK'];
   if(Math.abs(f-cap)<=1e-7)list.push('PLUS');if(Math.abs(f+cap)<=1e-7)list.push('MINUS');
  }
  return rows.flatMap(row=>list.map(mode=>[...row,mode]));
 },[[]]);
}
function tangentIntervals(c,span,input,state,events,witness){
 const [x0,x1,z0,z1]=input,ref=state.p.map((v,i)=>!span.on[i]||!state.on[i]?state.u[i]:v);let t=span.lo,prev={...state,p:ref},count=0;
 const at=(br,p,t)=>{const n=normal(c,span.on,mix(z0,z1,t));return {...tan(c,br,p,mix(x0,x1,t),n.r),r:n.r,uz:n.u};};
 function root(v,w){if(Math.abs(v)<=1e-8)v=0;if(Math.abs(w)<=1e-8)w=0;return v<-1e-8?0:w>=0?1:v/(v-w);}
 while(t<span.hi-1e-10){
  if(++count>100)throw Error('independent tangent event cycle '+t);
  let best=null;const r=normal(c,span.on,mix(z0,z1,t)).r;
  for(const br of branches(c,span.on,prev,r)){
   const a=at(br,prev.p,t),b=at(br,prev.p,span.hi);
   if(!close(a.f,prev.f,1e-6)||!close(a.u,prev.u,1e-8)||!close(a.p,prev.p,1e-8))continue;
   let len=1;
   for(let i=0;i<c.n;i++){
    if(br[i]==='STICK')len=Math.min(len,root(a.cap[i]+a.f[i],b.cap[i]+b.f[i]),root(a.cap[i]-a.f[i],b.cap[i]-b.f[i]));
    if(br[i]==='PLUS'&&b.p[i]-a.p[i]>1e-10||br[i]==='MINUS'&&a.p[i]-b.p[i]>1e-10)len=0;
   }
   if(len>1e-11&&(!best||best.len<len))best={br,a,b,len};
  }
  if(!best)throw Error('independent tangent branch missing '+t+' '+span.hi);
  const end=t+(span.hi-t)*best.len,next=at(best.br,prev.p,end),work=prev.work.map((v,i)=>v+(best.br[i]==='PLUS'||best.br[i]==='MINUS'?-.5*(best.a.f[i]+next.f[i])*(next.p[i]-best.a.p[i]):0));
  if(work.some((v,i)=>v<prev.work[i]-1e-8))throw Error('negative reference work');
  if(end<span.hi-1e-10)events.push({t:end,kind:'TANGENT',f:next.f});
  prev={...next,work,on:span.on,br:best.br};t=end;witness.push({t,r:prev.r,f:prev.f,u:prev.u,uz:prev.uz,p:prev.p,work:prev.work});
 }
 return prev;
}
export function c36Reference(c){
 const zero=c.x.map(()=>0),off=c.x.map(()=>false);let state={u:zero,f:zero,p:zero,work:zero,on:off},prev=[zero,zero];const rows=[];
 for(const [i,[x,z]] of c.path.entries()){
  const [x0,z0]=prev,ev=[],witness=[];
  for(const span of normalIntervals(c,z0,z)){
   const old=state.on,normalEvent=span.on.some((v,j)=>v!==old[j]);
   if(normalEvent){const r=normal(c,span.on,mix(z0,z,span.lo));for(let j=0;j<c.n;j++)if(span.on[j]!==old[j])ev.push({t:span.lo,kind:span.on[j]?'SEAT':'LIFT_OFF',contact:j,r:r.r[j],gap:r.u[j]+c.g[j]});}
   state=tangentIntervals(c,span,[x0,x,z0,z],state,ev,witness);
  }
  const rx=-sum(add(x,state.f)),rz=-sum(add(z,state.r)),my=sum(c.x.map((v,i)=>v*(z[i]+state.r[i])));
  rows.push({id:'step-'+i,r:state.r,f:state.f,ux:state.u,uz:state.uz,p:state.p,work:state.work,rx,rz,my,events:ev,witness});prev=[x,z];
 }
 return {id:c.id,rows};
}
export function c36Input(c){
 const ids=c.x.map((_,i)=>'B'+(i+1)),nodes=[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},...c.x.map((x,i)=>({id:ids[i],x,y:0,z:0}))];
 const segments=ids.map((id,i)=>({id:'e'+i,startNodeId:i?ids[i-1]:'A',endNodeId:id,type:'PIPE',diameter:c.diameter,thickness:c.wall,material:'Carbon Steel',meta:{massKg:0,modulusMPa:c.E,poisson:.3,fluidDensityKgM3:0,insulationThicknessMm:0,insulationDensityKgM3:0,stiffnessFactor:1}}));
 const contacts=ids.map((nodeId,i)=>({id:'bearing-'+i,nodeId,normal:[0,0,1],bilateral:false,normalStiffnessNPerMm:c.kn[i],gapMm:c.g[i],frictionCoefficient:c.mu[i],tangentialStiffnessNPerMm:c.kt[i]}));
 return {geometry:{unit:'mm',nodes,segments},baseSettings:{thermalEnabled:false,pressureMPa:0,includeNodeLoads:true,includeMovements:false,contacts,accelerationMmS2:[0,0,0],caseMechanicalFactor:1,caseThermalFactor:0,contactToleranceN:1e-6,contactToleranceMm:1e-7,linearSolver:'dense'},
  steps:c.path.map(([x,z],i)=>({id:'step-'+i,settings:{nodeLoadTerms:ids.flatMap((nodeId,j)=>[{nodeId,dof:'x',value:x[j],mode:'REPLACE'},{nodeId,dof:'z',value:z[j],mode:'REPLACE'}])}}))};
}
