import { roots01 } from '../frame/memberRecovery.js';
import { sparseMatrix,addSparse,solveSparseSystem,sparseMultiply } from '../frame/sparseLdl.js';

const finite=Number.isFinite;
const centre=l=>l.chainageMm??(l.startMm+l.endMm)/2;
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
const maxAbs=a=>Math.max(0,...a.map(Math.abs));
export function solveBeamContact(input={}){
 const warnings=[], supports=input.supports??[], loads=input.loads??[], sections=input.sections??[];
 const result={status:'UNDEFINED',reactionsBySiteId:{},releasedSiteIds:[],twoWaySiteIds:supports.filter(s=>s.twoWay||input.liftOff===false).map(s=>s.siteId),iterations:0,totalForceN:0,warnings};
 const failure=(status,msg)=>({...result,status,warnings:[...warnings,msg]});
 if(!Array.isArray(supports)||!Array.isArray(loads)||!Array.isArray(sections))return failure('INVALID_INPUT','Expected support, load and section arrays.');
 if(supports.some(s=>!s.siteId||!finite(s.chainageMm)||!finite(s.gapMm??0)||(s.gapMm??0)<0)||new Set(supports.map(s=>s.siteId)).size!==supports.length||
 loads.some(l=>!finite(l.forceN)||(l.chainageMm!==undefined?!finite(l.chainageMm):!finite(l.startMm)||!finite(l.endMm)||l.endMm<=l.startMm))||
 sections.some(s=>!finite(s.startMm)||!finite(s.endMm)||s.endMm<=s.startMm||!(s.EINmm2>0)||!finite(s.EINmm2)))return failure('INVALID_INPUT','Non-finite or invalid beam inputs.');
 result.totalForceN=sum(loads,l=>l.forceN);
 if(!supports.length)return failure('NO_SUPPORT','No bearing supplied.');
 const totalMoment=sum(loads,l=>l.forceN*(centre(l)-supports[0].chainageMm));
 const loadScale=Math.max(1,sum(loads,l=>Math.abs(l.forceN))),tolN=input.toleranceN??loadScale*1e-8;
 const tolMm=input.toleranceMm??1e-7;
 if(!finite(tolN)||tolN<=0||!finite(tolMm)||tolMm<=0)return failure('INVALID_INPUT','Invalid contact tolerance.');
 const baseEI=input.EINmm2;
 const actualEI=finite(baseEI)&&baseEI>0;
 if(baseEI!=null&&!actualEI)return failure('INVALID_INPUT','EI must be finite and positive.');
 const xs=[...new Set([...supports.map(s=>s.chainageMm),...loads.flatMap(l=>l.chainageMm!==undefined?[l.chainageMm]:[l.startMm,l.endMm]),...sections.flatMap(s=>[s.startMm,s.endMm])])].sort((a,b)=>a-b);
 const index=new Map(xs.map((x,i)=>[x,i]));
 const groups=[];
 for(const s of supports){
   const twoWay=Boolean(s.twoWay||input.liftOff===false),gap=s.gapMm??0;
   const prev=groups.find(g=>g.x===s.chainageMm);
   if(prev){if(prev.gap!==gap||prev.twoWay!==twoWay)return failure('INVALID_INPUT','Coincident supports with different contact conditions require separate physical stations.');prev.ids.push(s.siteId);}
   else groups.push({x:s.chainageMm,node:index.get(s.chainageMm),gap,twoWay,ids:[s.siteId]});
 }
 if(groups.length===1){
   const g=groups[0],r=result.totalForceN;
   if(!g.twoWay&&r< -tolN)return {...failure('NO_STATIC_EQUILIBRIUM','Unilateral support cannot resist uplift.'),releasedSiteIds:g.ids,reactionsBySiteId:Object.fromEntries(g.ids.map(id=>[id,0])),unbalancedForceN:r};
   if(Math.abs(totalMoment)>tolN*Math.max(1,xs.at(-1)-xs[0]))return {...failure('SINGLE_SUPPORT_MOMENT_UNRESOLVED','One pin cannot resist net moment.'),unresolvedMomentNmm:totalMoment};
   return {...result,status:'REACTION_ONLY',reactionsBySiteId:Object.fromEntries(g.ids.map(id=>[id,r/g.ids.length])),warnings:['Single support: force balance only; rigid rotation/displacement not determined.']};
 }
 const spanEI=[];
 for(let i=0;i<xs.length-1;i++){
  const mid=(xs[i]+xs[i+1])/2, hits=sections.filter(s=>mid>=s.startMm&&mid<s.endMm);
  if(hits.length>1)return failure('INVALID_INPUT','Overlapping stiffness regions.');
  spanEI.push(hits[0]?.EINmm2??(actualEI?baseEI:null));
 }
 const absolute=spanEI.every(e=>finite(e)&&e>0);
 if(!absolute&&(sections.length||supports.some(s=>(s.gapMm??0)!==0)))return failure('MISSING_DATA','Absolute EI required for every span when gaps or variable stiffness are specified.');
 if(!absolute)warnings.push('Uniform relative stiffness used for reactions only; physical displacement unavailable without EI.');
 const nd=2*xs.length,K=sparseMatrix(nd),rhs=Array(nd).fill(0),spring=Array(nd).fill(0),els=[];
 for(let i=0;i<xs.length-1;i++){
   const L=xs[i+1]-xs[i],EI=spanEI[i]??1e12,fac=EI/L**3;
   const k=[[12,6*L,-12,6*L],[6*L,4*L*L,-6*L,2*L*L],[-12,-6*L,12,-6*L],[6*L,2*L*L,-6*L,4*L*L]].map(row=>row.map(v=>v*fac));
   const ix=[2*i,2*i+1,2*i+2,2*i+3],q=-sum(loads.filter(l=>l.chainageMm===undefined&&l.startMm<=xs[i]&&l.endMm>=xs[i+1]),l=>l.forceN/(l.endMm-l.startMm));
   const f=[q*L/2,q*L*L/12,q*L/2,-q*L*L/12];
   for(let a=0;a<4;a++){rhs[ix[a]]+=f[a];for(let b=0;b<4;b++)addSparse(K,ix[a],ix[b],k[a][b]);}
   els.push({i,L,EI,k,ix,f,q});
 }
 for(const l of loads)if(l.chainageMm!==undefined)rhs[2*index.get(l.chainageMm)]-=l.forceN;
 const active=new Set(groups.map((_,i)=>i)),visited=new Set();let solved=null,converged=false;
 const maxIterations=input.maxIterations??(8*groups.length+8);
 for(let i=0;i<maxIterations;i++){
  result.iterations=i+1;const key=[...active].sort((a,b)=>a-b).join(',');
  if(visited.has(key))break;visited.add(key);
  if(active.size<2)return {...failure('NO_STATIC_EQUILIBRIUM','Insufficient active supports after release; stable static solution unavailable.'),releasedSiteIds:groups.filter((_,j)=>!active.has(j)).flatMap(g=>g.ids),reactionsBySiteId:Object.fromEntries(groups.filter((_,j)=>!active.has(j)).flatMap(g=>g.ids.map(id=>[id,0])))};
  const fixed=new Map([...active].map(j=>[2*groups[j].node,-groups[j].gap])),free=Array.from({length:nd},(_,i)=>i).filter(i=>!fixed.has(i));
  try{const {u}=solveSparseSystem(K,rhs,free,fixed,spring);const R=sparseMultiply(K,u).map((v,i)=>v-rhs[i]);solved={u,R,active:new Set(active)};}catch(e){return failure('NO_STATIC_EQUILIBRIUM',e.message);}
  const releases=[...active].filter(j=>!groups[j].twoWay&&solved.R[2*groups[j].node]<-tolN).sort((a,b)=>solved.R[2*groups[a].node]-solved.R[2*groups[b].node]);
  if(releases.length){active.delete(releases[0]);continue;}
  const penetrations=groups.map((g,j)=>({j,gap:solved.u[2*g.node]+g.gap})).filter(v=>!active.has(v.j)&&v.gap< -tolMm).sort((a,b)=>a.gap-b.gap);
  if(penetrations.length){active.add(penetrations[0].j);continue;}
  converged=true;break;
 }
 if(!solved)return failure('NO_STATIC_EQUILIBRIUM','No beam solution obtained.');
 const {u,R}=solved,reactions={},gaps={},displacements={},released=[];
 for(const [j,g] of groups.entries()){
   const on=solved.active.has(j),r=on?R[2*g.node]:0,gap=u[2*g.node]+g.gap;
   for(const id of g.ids){reactions[id]=Math.abs(r)<tolN?0:r/g.ids.length;gaps[id]=absolute?gap:null;displacements[id]=absolute?u[2*g.node]:null;if(!on)released.push(id);}
 }
 const elementResults=els.map(e=>{
   const q=e.k.map((row,i)=>sum(row.map((v,j)=>v*u[e.ix[j]]),v=>v)-e.f[i]);
   // Internal bending moment M(x)=-q_left_moment+q_left_shear*x+q*x^2/2.
   const points=[0,e.L];if(e.q!==0){const x=-q[0]/e.q;if(x>0&&x<e.L)points.push(x);}
   const moments=points.map(x=>({chainageMm:xs[e.i]+x,momentNmm:-q[1]+q[0]*x+e.q*x*x/2}));
   const [v0,r0,v1,r1]=e.ix.map(i=>u[i]),L=e.L,f=e.q*L**4/(24*e.EI);
   const polynomial=[v0,L*r0,-3*v0-2*L*r0+3*v1-L*r1+f,2*v0+L*r0-2*v1+L*r1-2*f,f];
   const ts=[0,1,...roots01(polynomial.slice(1).map((v,i)=>v*(i+1)))];
   const displacement=absolute?ts.map(t=>({chainageMm:xs[e.i]+L*t,displacementMm:polynomial.reduceRight((s,v)=>s*t+v,0)})):[];
   return {startMm:xs[e.i],endMm:xs[e.i+1],EINmm2:absolute?e.EI:null,endForces:q,moments,maximumMomentNmm:maxAbs(moments.map(m=>m.momentNmm)),displacement,maximumDeflectionMm:absolute?maxAbs(displacement.map(v=>v.displacementMm)):null};
 });
 const forceResidual=sum(Object.values(reactions),v=>v)-result.totalForceN;
 const momentResidual=sum(groups,g=>sum(g.ids,id=>reactions[id])*(g.x-supports[0].chainageMm))-totalMoment;
 return {...result,status:converged?'CALCULATED':'LIFTOFF_NOT_CONVERGED',reactionsBySiteId:reactions,releasedSiteIds:released,clearanceBySiteId:gaps,displacementBySiteId:displacements,
   contactGapChecked:converged,forceResidualN:forceResidual,unresolvedMomentNmm:momentResidual,elementResults,
   maxMomentNmm:Math.max(0,...elementResults.map(e=>e.maximumMomentNmm)),maxDeflectionMm:absolute?Math.max(0,...elementResults.map(e=>e.maximumDeflectionMm)):null,nodeResults:xs.map((x,i)=>({chainageMm:x,displacementMm:absolute?u[2*i]:null,rotationRad:absolute?u[2*i+1]:null})),warnings};
}
