import { sparseMatrix, addSparse, solveSparseSystem, sparseMultiply } from '../frame/sparseLdl.js';
import {loadDensityProfile,loadFirstMoment,hasVariableEI,hasVariableDensity,equilibriumElement,recoverEquilibrium,constantStiffness as localK} from './beamIntervals.js';

const positive = v => Number.isFinite(v) && v > 0;
const unique = values => [...new Set(values)].sort((a,b)=>a-b);
function rootsInInterval(c, L) {
  // Recursively isolate roots using derivative turning points (polynomial coefficients ascending).
  while(c.length>1 && c.at(-1)===0)c=c.slice(0,-1);
  if(c.length===1)return [];
  if(c.length===2){const x=-c[0]/c[1];return x>0 && x<L?[x]:[];}
  const evaluate=x=>c.reduceRight((v,k)=>v*x+k,0);
  const cuts=[0,...rootsInInterval(c.slice(1).map((v,i)=>v*(i+1)),L),L];
  const out=[];
  for(let j=1;j<cuts.length;j++){
    let a=cuts[j-1],b=cuts[j],fa=evaluate(a),fb=evaluate(b);
    if(fa===0 && a>0)out.push(a);
    if(fb===0 && b<L)out.push(b);
    if(fa*fb>=0)continue;
    for(let k=0;k<64;k++){const m=(a+b)/2,fm=evaluate(m);if(fa*fm<=0){b=m;fb=fm;}else{a=m;fa=fm;}}
    out.push((a+b)/2);
  }
  return unique(out);
}
function recover(el,u){
  if(el.mechanics)return recoverEquilibrium(el,el.ix.map(i=>u[i]));
  const {x0,x1,L,EI,q,ix}=el;
  const [v0,t0,v1,t1]=ix.map(i=>u[i]);
  // Cubic Hermite interpolation plus the exact quartic uniform-load particular solution.
  const a=3*(v1-v0)/L**2-(2*t0+t1)/L+q*L**2/(24*EI);
  const b=2*(v0-v1)/L**3+(t0+t1)/L**2-q*L/(12*EI);
  const c=q/(24*EI);
  const xs=unique([0,L,...rootsInInterval([t0,2*a,3*b,4*c],L),...rootsInInterval([6*b,24*c],L)]);
  const stations=xs.map(x=>({chainageMm:x0+x,displacementMm:v0+t0*x+a*x*x+b*x**3+c*x**4,rotationRad:t0+2*a*x+3*b*x*x+4*c*x**3,momentNmm:EI*(2*a+6*b*x+12*c*x*x),shearN:EI*(6*b+24*c*x)}));
  return {startMm:x0,endMm:x1,EI_Nmm2:EI,loadNPerMm:-q,stations,displacementPolynomial:[v0,t0,a,b,c]};
}
export function solvePhysicalBeam(input={}){
  const supports=input.supports||[],loads=input.loads||[],sections=input.sections||[];
  const unavailable=(status,message)=>({status,warnings:[message],reactionsBySiteId:{},releasedSiteIds:[],twoWaySiteIds:supports.filter(s=>s.twoWay).map(s=>s.siteId),iterations:0,totalForceN:loads.reduce((a,l)=>a+(Number.isFinite(l.forceN)?l.forceN:0),0)});
  if(!supports.length)return unavailable('NO_SUPPORT','No supports are defined.');
  if(supports.some(s=>!Number.isFinite(s.chainageMm)||!Number.isFinite(s.settlementMm??0)||!Number.isFinite(s.gapMm??0)||(s.gapMm??0)<0||(s.stiffnessNPerMm!=null&&!positive(s.stiffnessNPerMm))))return unavailable('UNDEFINED','Invalid support geometry or stiffness.');
  if(loads.some(l=>(l.chainageMm==null?!(Number.isFinite(l.forceN)&&l.momentNmm==null&&Number.isFinite(l.startMm)&&Number.isFinite(l.endMm)&&l.endMm>l.startMm):!Number.isFinite(l.chainageMm)||!(Number.isFinite(l.forceN)||Number.isFinite(l.momentNmm))||(l.forceN!=null&&!Number.isFinite(l.forceN))||(l.momentNmm!=null&&!Number.isFinite(l.momentNmm)))))return unavailable('UNDEFINED','Invalid load geometry or magnitude.');
  if(sections.some(s=>!(Number.isFinite(s.startMm)&&Number.isFinite(s.endMm)&&s.endMm>s.startMm&&positive(s.EI_Nmm2))))return unavailable('UNDEFINED','Invalid section stiffness interval.');
  if(new Set(supports.map(s=>s.siteId)).size!==supports.length||new Set(supports.filter(s=>s.stiffnessNPerMm==null).map(s=>s.chainageMm)).size!==supports.filter(s=>s.stiffnessNPerMm==null).length)return unavailable('UNDEFINED','Duplicate rigid supports require an explicit shared reaction/stiffness model.');
  const xs=unique([...supports.map(s=>s.chainageMm),...loads.flatMap(l=>l.chainageMm!=null?[l.chainageMm]:[l.startMm,l.endMm]),...sections.flatMap(s=>[s.startMm,s.endMm])]);
  if(xs.length<2)return unavailable('UNDEFINED','Beam requires a nonzero length.');
  const ids=new Map(xs.map((x,i)=>[x,i*2])),nd=2*xs.length,K=sparseMatrix(nd),f=Array(nd).fill(0),elements=[];
  for(let i=0;i<xs.length-1;i++){
    const x0=xs[i],x1=xs[i+1],L=x1-x0,mid=(x0+x1)/2;
    const matched=sections.filter(s=>mid>=s.startMm&&mid<s.endMm);
    if(matched.length>1)return unavailable('UNDEFINED','Overlapping section stiffness intervals.');
    if(sections.length&&!matched.length)return unavailable('UNDEFINED','Explicit section stiffness is missing for part of the beam.');
    const EI=matched[0]?.EI_Nmm2??input.EI_Nmm2;
    if(!positive(EI))return unavailable('UNDEFINED','Physical EI is missing for part of the beam.');
    const section=matched[0]??{startMm:x0,endMm:x1,EI_Nmm2:EI},profile=loadDensityProfile(loads,x0,x1).map(v=>-v);
    const ix=[2*i,2*i+1,2*i+2,2*i+3],q=profile[0];
    let mechanics=null;try{if(hasVariableEI(section)||hasVariableDensity(profile))mechanics=equilibriumElement(section,x0,x1,profile);}catch(e){return unavailable('UNDEFINED',e.message);}
    const k=mechanics?.k??localK(L,EI),p=mechanics?.p??[q*L/2,q*L*L/12,q*L/2,-q*L*L/12];
    ix.forEach((a,j)=>{f[a]+=p[j];ix.forEach((b,kj)=>addSparse(K,a,b,k[j][kj]));});
    elements.push({x0,x1,L,EI,q:mechanics?profile:q,ix,section,mechanics});
  }
  // External couples are positive counterclockwise, consistent with the rotation DOF.
  for(const l of loads)if(l.chainageMm!=null){const d=ids.get(l.chainageMm);f[d]-=l.forceN??0;f[d+1]+=l.momentNmm??0;}
  const totalForceN=loads.reduce((a,l)=>a+(l.forceN??0),0),totalAppliedMomentNmm=loads.reduce((a,l)=>a+(l.momentNmm??0),0),tolN=input.forceToleranceN??Math.max(1e-7,loads.reduce((a,l)=>a+Math.abs(l.forceN??0),0)*1e-9),tolMm=input.displacementToleranceMm??1e-7;
  const active=new Set(supports.map(s=>s.siteId)),bilateral=s=>s.twoWay||input.liftOff===false,target=s=>(s.settlementMm??0)-(s.gapMm??0);
  let solved,reactions,rotations,iterations=0,converged=false;
  const history=new Set();
  for(;iterations<8*supports.length+8;iterations++){
    const signature=supports.map(s=>Number(active.has(s.siteId))).join('');
    if(history.has(signature))break;
    history.add(signature);
    const fixed=new Map(),spring=Array(nd).fill(0),rhs=[...f];
    for(const s of supports){
      const d=ids.get(s.chainageMm);
      if(s.fixedRotation===true)fixed.set(d+1,s.rotationRad??0);
      if(!active.has(s.siteId))continue;
      if(s.stiffnessNPerMm!=null){spring[d]+=s.stiffnessNPerMm;rhs[d]+=s.stiffnessNPerMm*target(s);}
      else fixed.set(d,target(s));
    }
    const free=Array.from({length:nd},(_,i)=>i).filter(i=>!fixed.has(i));
    try{solved=solveSparseSystem(K,rhs,free,fixed,spring);}catch(e){return unavailable('MECHANISM',e.message);}
    const u=solved.u,ku=sparseMultiply(K,u);
    reactions={};rotations={};
    for(const s of supports){
      const d=ids.get(s.chainageMm);
      if(s.fixedRotation===true)rotations[s.siteId]=ku[d+1]-f[d+1];
      if(!active.has(s.siteId)){reactions[s.siteId]=0;continue;}
      if(s.stiffnessNPerMm!=null)reactions[s.siteId]=s.stiffnessNPerMm*(target(s)-u[d]);
      else reactions[s.siteId]=ku[d]-f[d]-supports.filter(t=>t!==s&&t.chainageMm===s.chainageMm&&active.has(t.siteId)&&t.stiffnessNPerMm!=null).reduce((v,t)=>v+t.stiffnessNPerMm*(target(t)-u[d]),0);
    }
    const release=supports.filter(s=>active.has(s.siteId)&&!bilateral(s)&&reactions[s.siteId]<-tolN).sort((a,b)=>reactions[a.siteId]-reactions[b.siteId])[0];
    if(release){active.delete(release.siteId);continue;}
    const contact=supports.filter(s=>!active.has(s.siteId)&&u[ids.get(s.chainageMm)]<target(s)-tolMm).sort((a,b)=>(target(b)-u[ids.get(b.chainageMm)])-(target(a)-u[ids.get(a.chainageMm)]))[0];
    if(contact){active.add(contact.siteId);continue;}
    converged=true;break;
  }
  if(!converged)return unavailable('LIFTOFF_NOT_CONVERGED','Contact active set did not converge.');
  const u=solved.u,memberResults=elements.map(e=>recover(e,u)),stations=memberResults.flatMap(e=>e.stations);
  const extreme=key=>stations.reduce((a,b)=>Math.abs(b[key])>Math.abs(a[key])?b:a);
  const supportDisplacementsMm=Object.fromEntries(supports.map(s=>[s.siteId,u[ids.get(s.chainageMm)]]));
  const releasedSiteIds=supports.filter(s=>!active.has(s.siteId)).map(s=>s.siteId);
  const forceResidualN=Object.values(reactions).reduce((a,b)=>a+b,0)-totalForceN;
  const totalForceFirstMomentNmm=loads.reduce((a,l)=>a+loadFirstMoment(l),0);
  const momentResidualNmm=supports.reduce((a,s)=>a+reactions[s.siteId]*s.chainageMm+(rotations[s.siteId]??0),0)-totalForceFirstMomentNmm+totalAppliedMomentNmm;
  return {status:'CALCULATED',method:'PHYSICAL_EULER_BERNOULLI_BEAM',reactionsBySiteId:reactions,rotationReactionsNmm:rotations,supportDisplacementsMm,releasedSiteIds,twoWaySiteIds:supports.filter(bilateral).map(s=>s.siteId),iterations:iterations+1,totalForceN,totalForceFirstMomentNmm,totalAppliedMomentNmm,unresolvedMomentNmm:momentResidualNmm,forceResidualN,memberResults,maxMoment:extreme('momentNmm'),maxDisplacement:extreme('displacementMm')};
}
