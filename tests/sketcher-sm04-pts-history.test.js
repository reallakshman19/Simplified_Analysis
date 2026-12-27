import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PTS_ISO_UPSTREAM} from '../src/core/ptsIso3d/ptsIso3dApi.js';
import {compilePtsContactHistoryPlan,validatePtsHistoryControls,validatePtsHistoryExecutionInput} from '../src/3d-analysis/run/ptsIsoHistoryPlan.js';
import {projectPtsHistoryReceipt,replayAcceptedPtsHistory,runPtsHistoryDiagnostic} from '../src/3d-analysis/run/ptsIsoHistoryReceipt.js';
// Exact pinned registry in SM02; these tests exercise the real vendored
// kernel directly. Worker adapter allowlist integration is separate.
import {createIso3dEngine} from '../src/vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js';
import {historyFixture,historyControls} from './fixtures/pts-iso3d/historyTrialFixture.mjs';
import {integratedCases,integratedComparisons} from './fixtures/pts-iso3d/eb20-multicontact-project.mjs';

const engine=createIso3dEngine();
const plan=(controls={},fixture={})=>{
 const source={...historyFixture({strain:0.0003,...fixture}),controls:historyControls(controls)};
 const before=structuredClone(source),out=compilePtsContactHistoryPlan(source);
 assert.ok(out.ok,out.issues.join('\n'));assert.deepEqual(source,before);
 assert.deepEqual(validatePtsHistoryExecutionInput(out.plan.request.input),[]);
 return out.plan;
};
const solve=p=>engine.runSolver('contact-history',p.request.input);
const near=(a,b,t=1e-7)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=t,a+' vs '+b);
const vec=(a,b,t=1e-7)=>{assert.equal(a.length,b.length);a.forEach((v,i)=>near(v,b[i],t));};
function compareHistory(a,b){
 assert.deepEqual(a.results.steps.map(x=>x.id),b.results.steps.map(x=>x.id));
 near(a.results.totalDissipationNmm,b.results.totalDissipationNmm,1e-6);
 for(const [i,s] of a.results.steps.entries()){
  const r=b.results.steps[i];
  assert.equal(s.referenceStep,r.referenceStep);
  for(const [id,node] of Object.entries(s.frame.results.nodeResults)){
   vec(node.displacement,r.frame.results.nodeResults[id].displacement,1e-7);
   // Moments Nmm are large; compare with relative 1e-10 + fixed 1e-5 Nmm.
   node.reaction.forEach((v,k)=>near(v,r.frame.results.nodeResults[id].reaction[k],k<3?1e-6:Math.max(1e-5,Math.abs(v)*1e-10)));
  }
  for(const [j,q] of s.transitions.entries()){
   const other=r.transitions[j];assert.equal(q.id,other.id);assert.equal(q.to,other.to);
   near(q.normalReactionN,other.normalReactionN,1e-6);vec(q.frictionGlobalN,other.frictionGlobalN,1e-6);vec(q.displacementMm,other.displacementMm);
   if(q.plasticReferenceMm!=null)vec(q.plasticReferenceMm,other.plasticReferenceMm);
   near(q.incrementalDissipationNmm,other.incrementalDissipationNmm,1e-6);
  }
 }
}
test('SM04 bounded explicit manual/auto controls reject implicit/invalid/load-changing history',()=>{
 assert.deepEqual(validatePtsHistoryControls(historyControls()),[]);
 const bad=[{operatingIncrements:0},{operatingIncrements:33},{warmStart:'yes'},{rampSustained:null},{maxIterations:0},{maxIterations:1001},{forceToleranceN:1e-5},{gapToleranceMm:0},{gapToleranceMm:1e-6},{thermalSubsteps:129},{reverseThermalFactor:0},{reverseThermalFactor:-2},{refine:1},{sustainedFriction:'off'}];
 for(const change of bad)assert.ok(validatePtsHistoryControls(historyControls(change)).length,JSON.stringify(change));
 const incomplete=historyControls();delete incomplete.operatingIncrements;assert.ok(validatePtsHistoryControls(incomplete).length);
 for(const change of [
  x=>x.hot.settings.pressureMPa=2,
  x=>x.hot.settings.pressure.internalMPa=2,
  x=>x.hot.settings.contacts[0].gapMm=2,
  x=>x.hot.settings.thermalEnabled=false,
  x=>x.hot.settings.forceRun=true,
  x=>x.geometry.segments[0].meta.thermalStrain=NaN,
  x=>x.hot.id=x.cold.id,
 ]){
  const x={...historyFixture(),controls:historyControls()};change(x);assert.equal(compilePtsContactHistoryPlan(x).ok,false);
 }
 const p=plan({operatingIncrements:3,rampSustained:false,reverseThermalFactor:-0.2,thermalSubsteps:2});
 assert.equal(p.request.input.adaptive.thermal,false);assert.equal(p.request.input.adaptive.sustained,false);
 assert.deepEqual(p.checkpoints.map(x=>[x.id,x.thermalFactor]),[['SUS',0],['OPE',1],['COOL',0],['REVERSE',-.2],['REHEAT',1]]);
 assert.equal(p.request.input.steps.length,13);assert.equal(p.request.input.steps[6].settings.caseThermalFactor,0);
 const altered=structuredClone(p.request.input);altered.steps[1].settings.contactMaxIterations=1000;assert.ok(validatePtsHistoryExecutionInput(altered).length);
 const auto=plan({operatingIncrements:null});assert.equal(auto.request.input.adaptive.thermal,true);assert.equal(auto.request.input.steps.length,2);
});
test('SM04 manual OPE refusal, automatic recovery, accepted-only replay and exact cutback chronology',()=>{
 const m=plan({maxIterations:4,operatingIncrements:1}),a=plan({maxIterations:4});
 const manual=solve(m),auto=solve(a),mr=projectPtsHistoryReceipt(m,manual),ar=projectPtsHistoryReceipt(a,auto);
 assert.equal(manual.status,'PARTIAL');assert.equal(mr.verified,true);assert.equal(mr.lastAcceptedStep,'SUS');
 assert.equal(mr.checkpoints.find(x=>x.id==='OPE').status,'UNAVAILABLE');assert.equal(mr.checkpointFrames.OPE,undefined);
 assert.equal(auto.status,'CALCULATED');assert.equal(ar.status,'COMPLETE_DIAGNOSTIC');assert.equal(ar.lastAcceptedStep,'OPE');
 assert.equal(ar.acceptedStages.length,12);assert.equal(ar.trials.filter(x=>!x.accepted).length,2);
 assert.equal(ar.limits.forceN,1e-6);assert.equal(ar.limits.gapMm,1e-7);assert.equal(ar.limits.maxIterations,4);
 const failed=ar.trials.findIndex(x=>!x.accepted&&x.id==='OPE@0.975'),retry=ar.trials[failed+1];
 assert.ok(failed>0);assert.equal(ar.trials[failed].referenceStep,'OPE@0.725');assert.equal(retry.referenceStep,'OPE@0.725');
 near(retry.thermalFactor,(.725+.975)/2,1e-12);
 assert.ok(ar.trials[failed].supports.some(x=>x.forceResidualN>1e-6||x.gapResidualMm>1e-7));
 const replay=replayAcceptedPtsHistory(a,auto);assert.ok(replay.ok,replay.issues.join('\n'));assert.equal(replay.plan.mode,'ACCEPTED_PREFIX_REPLAY');
 assert.equal(replay.plan.request.input.steps.length,12);
 assert.equal(replay.plan.request.input.steps.some(x=>x.id==='OPE@0.975'),false);
 const again=solve(replay.plan),rr=projectPtsHistoryReceipt(replay.plan,again);
 assert.equal(rr.status,'COMPLETE_DIAGNOSTIC');compareHistory(auto,again);
 const partialReplay=replayAcceptedPtsHistory(m,manual);assert.ok(partialReplay.ok);
 const pr=projectPtsHistoryReceipt(partialReplay.plan,solve(partialReplay.plan));
 assert.equal(pr.status,'PARTIAL_DIAGNOSTIC');assert.equal(pr.lastAcceptedStep,'SUS');assert.equal(pr.checkpointFrames.OPE,undefined);
 assert.equal(ar.engineeringQualified,false);
});
test('SM04 warm and cold numerical starts preserve physical history for finite and ideal friction',()=>{
 for(const stiffness of [100,null]){
  const w=plan({operatingIncrements:6,rampSustained:false,warmStart:true},{stiffness}),c=plan({operatingIncrements:6,rampSustained:false,warmStart:false},{stiffness});
  const a=solve(w),b=solve(c);assert.equal(a.status,'CALCULATED');assert.equal(b.status,'CALCULATED');
  compareHistory(a,b);const warm=projectPtsHistoryReceipt(w,a),cold=projectPtsHistoryReceipt(c,b);
  assert.equal(warm.verified,true);assert.equal(cold.verified,true);
  assert.ok(warm.trials.some(x=>x.start==='warm'||x.start==='warm retry'));
  assert.ok(cold.trials.every(x=>['cold','reused'].includes(x.start)));
  if(stiffness===100)assert.ok(warm.trials.reduce((n,x)=>n+x.iterations,0)<cold.trials.reduce((n,x)=>n+x.iterations,0));
 }
});
test('SM04 thermal cycle and substeps preserve fixed mechanical basis and each full named checkpoint',()=>{
 const p=plan({operatingIncrements:2,reverseThermalFactor:-.2,thermalSubsteps:2}),r=solve(p),receipt=projectPtsHistoryReceipt(p,r);
 assert.equal(receipt.status,'COMPLETE_DIAGNOSTIC',receipt.issues.join('\n'));
 assert.deepEqual(receipt.checkpoints.map(x=>[x.id,x.thermalFactor]),[['SUS',0],['OPE',1],['COOL',0],['REVERSE',-.2],['REHEAT',1]]);
 assert.ok(receipt.trials.some(x=>x.substeps.length===2));
 let last=null,work=0;
 for(const step of receipt.acceptedStages){
  assert.equal(step.referenceStep,last);assert.ok(step.totalDissipationNmm>=work);
  if(!step.id.startsWith('SUS'))assert.equal(step.mechanicalFactor,1);
  work=step.totalDissipationNmm;last=step.id;
 }
 assert.equal(last,'REHEAT');assert.equal(receipt.lastAcceptedStep,'REHEAT');
 const checkpoint=id=>receipt.acceptedStages.find(x=>x.id===id);
 assert.ok(checkpoint('OPE').transitions.some((x,i)=>x.frictionGlobalN[0]*checkpoint('COOL').transitions[i].frictionGlobalN[0]<0));
});
test('SM04 exhausted and tampered receipts never publish a full-load frame',()=>{
 const f=plan({maxIterations:1,rampSustained:false,operatingIncrements:1}),fr=projectPtsHistoryReceipt(f,solve(f));
 assert.equal(fr.verified,true);assert.equal(fr.status,'NO_ACCEPTED_HISTORY');assert.deepEqual(fr.checkpointFrames,{});
 const p=plan({maxIterations:4}),r=solve(p);
 for(const mutate of [
  x=>x.results.convergence.find(q=>!q.accepted).referenceStep='NOT-ACCEPTED',
  x=>x.results.convergence.find(q=>!q.accepted).accepted=true,
  x=>x.results.steps.at(-1).referenceStep='OPE@0.975',
  x=>x.results.stageFactors.at(-1).thermalFactor=.85,
  x=>x.results.totalDissipationNmm+=10,
  x=>x.results.convergence.find(q=>q.id==='OPE@0.1').thermalFactor=.2,
 ]){
  const copy=structuredClone(r);mutate(copy);const out=projectPtsHistoryReceipt(p,copy);
  assert.equal(out.status,'INVALID_RECEIPT',JSON.stringify(out.issues));assert.equal(out.verified,false);assert.deepEqual(out.checkpointFrames,{});
 }
 const incomplete=structuredClone(r);incomplete.results.steps.at(-1).status='PARTIAL';incomplete.results.steps.at(-1).frame.status='PARTIAL';incomplete.status='PARTIAL';
 const out=projectPtsHistoryReceipt(p,incomplete);
 assert.equal(out.verified,true);assert.equal(out.checkpoints.at(-1).status,'UNAVAILABLE');assert.equal(out.checkpointFrames.OPE,undefined);
});
test('SM04 warm and cold explicit frozen EB20 independent references, actual pinned registry',()=>{
 let matched=0;
 for(const {b,expected,mu} of integratedCases()){
  for(const warmStart of [true,false]){
   const controls={contactWarmStart:warmStart,trackContactTrials:true};
   const input={geometry:b.geometry,baseSettings:{...b.baseSettings,...controls},steps:b.steps.map(s=>({...s,settings:{...s.settings,...controls}})),adaptive:{sustained:false,thermal:false,refine:false,cycle:false}};
   const before=structuredClone(input),result=engine.runSolver('contact-history',input);
   assert.deepEqual(input,before);assert.equal(result.status,'CALCULATED');
   const rows=integratedComparisons(result,expected);assert.deepEqual(rows.filter(x=>!x.passed),[],b.id);matched+=rows.length;
   if(warmStart&&mu>0)assert.ok(result.results.convergence.some(x=>x.start==='warm'||x.start==='warm retry'||x.start==='reused'));
   else if(!warmStart)assert.ok(result.results.convergence.every(x=>!(x.trials??[]).some(t=>t.warm)));
  }
 }
 assert.equal(matched,2736);
});
const hash=request=>createHash('sha256').update(JSON.stringify(request,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)).digest('hex');
test('SM04 explicit host authority, input receipt binding, cancellation and stale-run suppression',async()=>{
 const p=plan({maxIterations:4});let called=0,current=false;
 // Direct registry test adapter. The actual app worker is wired separately
 // after the SM03 source gate and SM04 method-specific schema expansion.
 const invoke=async request=>{called++;const result=engine.runSolver('contact-history',request.input);return {receipt:{schema:'sa-pts-iso-receipt/v1',methodId:'contact-history',inputSha256:hash(request),engine:PTS_ISO_UPSTREAM,scope:request.scope,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',status:result.status},engineeringQualified:false,result};};
 let result=await runPtsHistoryDiagnostic({plan:p,isCurrent:()=>current,invoke});
 assert.equal(result.status,'HOLD');assert.equal(called,0);
 const controller=new AbortController();controller.abort();current=true;
 result=await runPtsHistoryDiagnostic({plan:p,isCurrent:()=>current,invoke,signal:controller.signal});
 assert.equal(result.status,'CANCELLED');assert.equal(called,0);
 result=await runPtsHistoryDiagnostic({plan:p,isCurrent:()=>current,invoke:async x=>{const out=await invoke(x);current=false;return out;}});
 assert.equal(result.status,'STALE');assert.deepEqual(result.checkpointFrames,{});
 current=true;result=await runPtsHistoryDiagnostic({plan:p,isCurrent:()=>current,invoke:async x=>({...await invoke(x),receipt:{methodId:'contact-history',inputSha256:'forged'}})});
 assert.equal(result.status,'INVALID_RECEIPT');assert.deepEqual(result.checkpointFrames,{});
 result=await runPtsHistoryDiagnostic({plan:p,isCurrent:()=>true,invoke});
 assert.equal(result.status,'COMPLETE_DIAGNOSTIC');assert.equal(result.engineeringQualified,false);
});

test('SM04 rejected warm predictor retries cold within one budget without changing physical predecessor',()=>{
 const p=plan({operatingIncrements:6,rampSustained:true,warmStart:true},{stiffness:null}),r=solve(p);
 const receipt=projectPtsHistoryReceipt(p,r);assert.equal(receipt.verified,true,receipt.issues.join('\n'));
 const retry=receipt.trials.filter(x=>x.start==='warm retry');
 assert.ok(retry.length>0);
 for(const trial of retry){
  const attempts=trial.numericalTrials;
  assert.deepEqual(attempts.map(x=>[x.warm,x.converged]),[[true,false],[false,true]]);
  assert.equal(trial.iterations,attempts.reduce((n,x)=>n+x.iterations,0));
  assert.ok(trial.iterations<=p.controls.maxIterations);
  const accepted=receipt.acceptedStages.find(x=>x.id===trial.id);
  assert.ok(accepted);assert.equal(accepted.referenceStep,trial.referenceStep);
 }
});

test('SM04 real worker bridge executes accepted-prefix replay after automatic recovery and manual refusal',async()=>{
 const {Worker}=await import('node:worker_threads');
 const {runInWorker}=await import('../src/3d-analysis/run/runInWorker.js');
 function workerFactory(){
  const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'});
  const proxy={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>proxy.onmessage?.({data}));w.on('error',error=>proxy.onerror?.(error));return proxy;
 }
 const invoke=(request,{signal}={})=>runInWorker('pts-iso-solver-diagnostic',request,{signal,workerFactory});
 for(const count of [1,null]){
  const f=historyFixture({strain:.0003,guide:false});
  // Same guide direction as the direct registry fixture, but explicit
  // bilateral reviewed face instead of an unreviewed native restraint meta.
  for(const v of [f.baseSettings,f.cold.settings,f.hot.settings])v.contacts.push({id:'N2:guide',nodeId:'N2',axis:'y',sign:1,gapMm:0,frictionCoefficient:0,bilateral:true});
  const built=compilePtsContactHistoryPlan({...f,controls:historyControls({operatingIncrements:count,maxIterations:count===null?80:4})});assert.ok(built.ok,built.issues.join('; '));const p=built.plan;
  const out=await invoke(p.request);assert.equal(out.status,count===null?'CALCULATED':'PARTIAL',JSON.stringify(out.diagnostics));
  const projected=projectPtsHistoryReceipt(p,out.result);assert.ok(projected.verified,projected.issues.join('; '));
  if(count===1){assert.ok(projected.checkpointFrames.SUS);assert.equal(projected.checkpointFrames.OPE,undefined);}
  const replay=replayAcceptedPtsHistory(p,out.result);assert.ok(replay.ok,replay.issues.join('; '));
  const again=await invoke(replay.plan.request);assert.equal(again.status,'CALCULATED',JSON.stringify(again.diagnostics));
  const r=projectPtsHistoryReceipt(replay.plan,again.result);assert.equal(r.verified,true);assert.equal(r.status,count===null?'COMPLETE_DIAGNOSTIC':'PARTIAL_DIAGNOSTIC');
  if(count===null)compareHistory(out.result,again.result);
 }
});
