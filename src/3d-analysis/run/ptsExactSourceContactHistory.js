// Exact source-bound ideal REST contact history. Separate from the native
// case results and source-independent authored support diagnostic.
import {prepareExactSourceHistoryGeometry} from './ptsExactSourceWeightDiagnostic.js';
import {runInWorker,isCancelled} from './runInWorker.js';
import {PTS_ISO_INPUT_SCHEMA,PTS_ISO_UPSTREAM,ptsIsoDiagnosticInputSha,validatePtsIsoDiagnosticRequest} from '../../core/ptsIso3d/ptsIso3dApi.js';
const finite=Number.isFinite,sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x,same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
const hold=(status,message)=>({status,message,engineeringQualified:false,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',result:null});
const requireIt=(ok,m)=>{if(!ok)throw Error(m);};
const hash=async t=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),v=>v.toString(16).padStart(2,'0')).join('');
const vec=p=>Array.isArray(p)&&p.length===3&&p.every(finite),norm=p=>Math.hypot(...p),sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),scale=(v,s)=>v.map(x=>x*s),add=(a,b)=>a.map((x,i)=>x+b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const near=(a,b)=>finite(a)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
const nearVec=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((x,i)=>near(x,b[i]));
export const exampleSourceHistoryStages=()=>[['COLD',0,0],['HOT',.001,0],['HOLD',.001,0],['COOL',0,0],['REVERSE',-.001,0],['LIFT',-.001,600],['RECONTACT',-.001,0],['REHEAT',.001,0]].map(([id,thermalStrain,upwardForce_N])=>({id,thermalStrain,upwardForce_N}));
export function prepareExactSourceContactHistory(s,options,settings=null){
 const p=prepareExactSourceHistoryGeometry(s,options,settings);if(p.status!=='READY')return p;
 try{
  const a=options.stages;
  requireIt(Array.isArray(a)&&a.length>=2&&a.length<=32,'Enter 2–32 explicit ordered total-load history stages.');
  const ids=new Set();
  for(const row of a){
   requireIt(row&&Object.keys(row).length===3&&/^[A-Za-z0-9_-]{1,40}$/.test(row.id??'')&&!ids.has(row.id)&&finite(row.thermalStrain)&&Math.abs(row.thermalStrain)<=.01&&finite(row.upwardForce_N),'Each stage needs a unique ID, explicit signed strain (within ±0.01), and signed upward force in N.');ids.add(row.id);
  }
  requireIt(a[0].thermalStrain===0&&a[0].upwardForce_N===0,'First stage must be explicit cold gravity without added force.');
  const up=['X','Y','Z'].indexOf(p.scope.upAxis),axis=['x','y','z'][up],base={...p.baseSettings,contacts:[p.contact],pressure:{internalMPa:0,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'}};
  const steps=a.map(row=>({id:row.id,settings:{...base,thermalEnabled:true,thermalStrain:row.thermalStrain,nodeOverrides:{[p.contact.nodeId]:{loads:{[axis]:row.upwardForce_N}}}}}));
  const request={schema:PTS_ISO_INPUT_SCHEMA,methodId:'contact-history',scope:p.scope,input:{geometry:p.geometry,baseSettings:base,steps}};
  const expected=independentIdealHistory(p,a);
  requireIt(expected.rows.every(r=>norm(r.displacement)<expected.lengthMm*.05),'Linear small-displacement reference envelope exceeded.');
  return {...p,request,expected};
 }catch(e){return hold('NOT_QUALIFIED',e.message);}
}
// Independent 1D axial spring plus Euler–Bernoulli terminal compatibility.
// Each stage is a total load; previous accepted travel is ideal Coulomb reference.
function independentIdealHistory(p,stages){
 const n=id=>{const q=p.geometry.nodes.find(q=>q.id===id);return [q.x,q.y,q.z];},base=n(p.anchor),d=sub(n(p.contact.nodeId),base),L=norm(d),axis=scale(d,1/L),u=[0,0,0];u[['X','Y','Z'].indexOf(p.scope.upAxis)]=1;
 const m=p.geometry.segments[0],D=m.diameter,di=D-2*m.thickness,t=m.meta.insulationMm,A=Math.PI/4*(D**2-di**2),Ai=Math.PI/4*di**2,I=Math.PI/64*(D**4-di**4),E=p.baseSettings.modulusMPa;
 const mass=L*1e-9*(A*m.meta.densityKgM3+Ai*m.meta.fluidDensityKgM3+(t>0?Math.PI/4*((D+2*t)**2-D**2)*m.meta.insulationDensityKgM3:0)),W=mass*norm(p.baseSettings.accelerationMmS2)/1000;
 const K=E*A/L,Kz=3*E*I/L**3,freeZ=-W/L*L**4/(8*E*I),rows=[];let ref=0,total=0;
 for(const stage of stages){
  const P=stage.upwardForce_N,free=freeZ+P/Kz,R=Math.max(0,Kz*(-p.contact.gapMm-free)),cap=p.contact.frictionCoefficient*R,freeX=stage.thermalStrain*L;
  const Ftrial=K*(ref-freeX),mode=R<=1e-8?'OPEN':Math.abs(Ftrial)<=cap+1e-6?'STICK':'SLIP';
  const F=mode==='OPEN'?0:mode==='STICK'?Math.max(-cap,Math.min(cap,Ftrial)):-Math.sign(freeX-ref)*cap;
  const x=mode==='STICK'?ref:freeX+F/K,z=free+R/Kz,work=mode==='SLIP'?Math.max(0,-F*(x-ref)):0;total+=work;
  const netVertical=W-R-P,anchorForce=add(scale(axis,-F),scale(u,netVertical)),anchorMoment=cross(d,scale(u,W/2-R-P));
  const allNodeDisplacements=Object.fromEntries(p.geometry.nodes.map(q=>{const l=dot(sub([q.x,q.y,q.z],base),axis),v=-W/L*l*l*(6*L*L-4*L*l+l*l)/(24*E*I)+(R+P)*l*l*(3*L-l)/(6*E*I);return [q.id,add(scale(axis,x*l/L),scale(u,v))];}));
  rows.push({id:stage.id,mode,normalReaction_N:R,frictionLimit_N:cap,clearance_mm:Math.max(0,z+p.contact.gapMm),friction_N:scale(axis,F),displacement:add(scale(axis,x),scale(u,z)),allNodeDisplacements,referenceAlongPipe_mm:ref,referenceDisplacement_mm:scale(axis,ref),incrementWork_Nmm:work,totalWork_Nmm:total,anchorWrench:[...anchorForce,...anchorMoment]});ref=x;
 }
 return {lengthMm:L,massKg:mass,rows,totalWork_Nmm:total};
}
export async function runExactSourceContactHistory({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 const start=readState(),frozen=structuredClone(options),p=prepareExactSourceContactHistory(start,frozen,readEngineeringSettings());if(p.status!=='READY')return p;
 try{
  const sourceSha256=await hash(p.rawText);p.request.scope={...p.scope,sourceSha256};const valid=validatePtsIsoDiagnosticRequest(p.request);if(!valid.ok)return hold('NOT_QUALIFIED',valid.diagnostics.map(d=>d.message).join('; '));
  const sha=await ptsIsoDiagnosticInputSha(p.request),result=await run('pts-iso-solver-diagnostic',p.request,{workerFactory,signal});
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  const live=readState(),again=prepareExactSourceContactHistory(live,frozen,readEngineeringSettings());
  if(again.status!=='READY'||live.analysisRevision!==start.analysisRevision||!p.snapshot.matches(live,readEngineeringSettings())||again.rawText!==p.rawText||!same(again.memberRows,p.memberRows)||!same(again.contact,p.contact)||!same(again.expected,p.expected))return hold('STALE','Reviewed raw source or current Calc changed.');
  if(result.receipt?.inputSha256!==sha||!same(result.receipt?.engine,PTS_ISO_UPSTREAM)||!same(result.receipt?.scope,p.request.scope)||result.receipt?.methodId!=='contact-history'||result.receipt?.status!==result.status)return hold('NOT_QUALIFIED','Worker receipt mismatch.');
  const history=result.result?.results,actual=history?.steps,exp=p.expected.rows;
  if(result.status!=='CALCULATED'||!Array.isArray(actual)||actual.length!==exp.length||history.lastConvergedStep!==exp.at(-1).id||!near(history.totalDissipationNmm,p.expected.totalWork_Nmm))return hold('NOT_QUALIFIED','History did not fully converge or dissipation mismatch.');
  for(let i=0;i<exp.length;i++){
   const b=exp[i],a=actual[i],frame=a.frame?.results,n=frame?.nodeResults?.[p.contact.nodeId],anchor=frame?.nodeResults?.[p.anchor],q=frame?.contact?.records?.[0],w=frame?.equilibriumWrench;
   if(a.id!==b.id||a.referenceStep!==(i?exp[i-1].id:null)||a.status!=='CALCULATED'||a.frame.status!=='CALCULATED'||frame.contactConverged!==true||frame.contact.records.length!==1||q.id!==p.contact.id||q.nodeId!==p.contact.nodeId||q.mode!==b.mode||!nearVec(q.normal,['x','y','z'].map(k=>k===p.contact.axis?1:0))||q.active!==(b.mode!=='OPEN')||!near(q.clearanceMm,b.clearance_mm)||!nearVec(q.referenceDisplacementMm,b.referenceDisplacement_mm)||!same(Object.keys(frame.nodeResults??{}).sort(),Object.keys(b.allNodeDisplacements).sort())||Object.entries(b.allNodeDisplacements).some(([id,v])=>!nearVec(frame.nodeResults[id]?.displacement?.slice(0,3),v))||!near(q.normalReactionN,b.normalReaction_N)||!near(q.frictionLimitN,b.frictionLimit_N)||!nearVec(q.frictionGlobalN,b.friction_N)||!nearVec(n.displacement.slice(0,3),b.displacement)||!nearVec(anchor.reaction,b.anchorWrench)||!near(frame.totalMassKg,p.expected.massKg)||!near(a.incrementDissipationNmm,b.incrementWork_Nmm)||!near(a.totalDissipationNmm,b.totalWork_Nmm)||!finite(frame.freeResidualMax)||Math.abs(frame.freeResidualMax)>1e-6||!vec(w?.forceResidualN)||!vec(w?.momentResidualNmm)||norm(w.forceResidualN)>1e-6||norm(w.momentResidualNmm)>.001||frame.omittedGeometry?.nodeIds?.length||frame.omittedGeometry?.memberIds?.length)return hold('NOT_QUALIFIED','Independent signed contact/anchor/displacement/work coverage failed at '+b.id+'.');
  }
  return {...result,receipt:{...result.receipt,scopeBinding:'HOST_CHECKED_EXACT_SOURCE_IDEAL_CONTACT_HISTORY'},sourceReview:{sourceSha256,memberRows:p.memberRows,anchor:p.anchor,contact:p.contact,basis:'EXACT_SOURCE_LAW_EXPLICIT_HYPOTHETICAL_TOTAL_STAGES',stageInputs:frozen.stages,modulusMPa:frozen.modulusMPa,poisson:frozen.poisson,accelerationMmS2:p.baseSettings.accelerationMmS2,pressure:{internalMPa:0,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'},independent:p.expected,engineeringQualified:false}};
 }catch(e){return hold(isCancelled(e)?'CANCELLED':'NOT_QUALIFIED',e.message);}
}
