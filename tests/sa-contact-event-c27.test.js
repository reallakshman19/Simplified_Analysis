import test from 'node:test';
import assert from 'node:assert/strict';
import {solveContactHistoryKernel} from '../src/core/ptsIso3d/precision-solvers/engine/frame/contactHistory.js';
import {c27Cases,c27Input,c27Reference} from './fixtures/contact-event-c27-analytical.mjs';
import {hiddenInput,hiddenReference} from './fixtures/contact-event-hidden-analytical.mjs';
import {fallbackFixture} from './fixtures/contact-event-fallback.mjs';
const kernels=[['SA-precision-overlay',solveContactHistoryKernel]];
const near=(a,b,t,label)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,label+': '+a+' vs '+b+' (tol '+t+')');
for(const [app,run] of kernels){
 const counts={histories:0,checkpoints:0,completeProofs:0,expectedEvents:0,events:0,unresolved:0,liftReseatHistories:0,force:0,disp:0,ref:0,moment:0,frictionWorkEstimateNmm:0};
 function cmp(a,b,t,k,label){counts[k]=Math.max(counts[k],Math.abs(a-b));near(a,b,t,label);}
 for(const c of c27Cases())test(app+' C27 mechanically coupled two-station '+c.id,()=>{
  const input=c27Input(c),before=structuredClone(input),ref=c27Reference(c),r=run(input);
  assert.equal(r.status,'CALCULATED',r.warnings.join('; '));assert.deepEqual(input,before);assert.equal(r.results.steps.length,ref.history.length);
  for(const [i,s] of r.results.steps.entries()){
   const e=ref.history[i],f=s.frame.results,label=c.id+' '+s.id;
   for(const [j,id] of ['B','C'].entries()){
    const a=f.contact.records.find(x=>x.id==='bearing-'+j),u=f.nodeResults[id].displacement;
    cmp(a.normalReactionN,e.forceZ[j],1e-5,'force',label);cmp(a.frictionGlobalN[0],e.forceX[j],1e-5,'force',label);cmp(u[0],e.ux[j],1e-7,'disp',label);cmp(u[2],e.uz[j],1e-7,'disp',label);cmp(a.plasticReferenceMm[0],e.ref[j],1e-7,'ref',label);
    assert.ok(a.normalReactionN>=-1e-8&&Math.hypot(...a.frictionGlobalN)<=a.frictionLimitN+1e-8);assert.ok(s.incrementDissipationNmm>=0);
   }
   cmp(f.nodeResults.A.reaction[0],e.rx,1e-5,'force',label);cmp(f.nodeResults.A.reaction[2],e.rz,1e-5,'force',label);cmp(f.nodeResults.A.reaction[4],e.my,.01,'moment',label);
   const expected=e.events.filter(x=>x.kind!=='TANGENT_BRANCH'),receipt=s.contactEventReceipt,actual=receipt?.events??[];
   counts.expectedEvents+=expected.length;
   let matched=0;
   for(const ev of actual){
    const event=expected.find(x=>ev.id==='bearing-'+x.contact&&ev.kind===(x.kind==='LIFT'?'LIFT_OFF':x.kind)&&Math.abs(ev.fraction-x.t)<=3e-7);
    assert.ok(event,label+' no spurious physical event');matched++;
    near(ev.clearanceMm,0,1e-9,label+' event clearance');near(ev.normalReactionN,0,1e-8,label+' event normal');near(Math.hypot(...ev.frictionGlobalN),0,1e-8,label+' event traction');
    const actualFrame=receipt.acceptedEventFrames.find(q=>q.fraction===ev.fraction);assert.equal(actualFrame?.frame.status,'CALCULATED');assert.equal(actualFrame.frame.results.contact.converged,true);
   }
   if(matched!==expected.length){assert.equal(receipt?.status,'UNRESOLVED',label+' must not misrepresent missing event');assert.ok(!receipt.acceptedEventFrames?.length);assert.match(r.warnings.join('; '),/event localization unresolved/);counts.unresolved++;}
   else counts.completeProofs++;
   counts.events+=matched;counts.checkpoints++;
  }
  assert.ok(ref.liftReseat>0);counts.liftReseatHistories++;counts.histories++;counts.frictionWorkEstimateNmm+=r.results.totalDissipationNmm;
 });
 test(app+' C27 scoped complete signed history/event agreement',()=>{
  console.log('C27_QUANTITATIVE '+app+' '+JSON.stringify(counts));assert.equal(counts.histories,20);assert.ok(counts.liftReseatHistories>=10);assert.equal(counts.checkpoints,220);assert.ok(counts.completeProofs/counts.checkpoints>=.95);assert.ok(counts.events/counts.expectedEvents>=.95);
 });
 test(app+' C27 critical hidden short intermediate bearing from independent nodal load path',()=>{
  const input=hiddenInput(),r=run(input);assert.equal(r.status,'CALCULATED');assert.equal(r.results.steps.length,2);
  const ev=r.results.steps[1].contactEventReceipt;assert.equal(ev.status,'BRACKETED_NORMAL_EVENTS');assert.equal(ev.events.length,3);
  const expected=[['inner','SEAT',.18181818181818],['outer','SEAT',.45723049863445],['inner','LIFT_OFF',.5381332467]];
  assert.ok(ev.acceptedEventFrames.some(s=>s.frame.results.contact.records.find(x=>x.id==='inner').normalReactionN>2000));
  for(const [i,e] of ev.events.entries()){assert.equal(e.id,expected[i][0]);assert.equal(e.kind,expected[i][1]);near(e.fraction,expected[i][2],1e-7,'event location');near(e.normalReactionN,0,1e-8,'event force');near(e.clearanceMm,0,1e-9,'event clearance');}
  const all=[{fraction:0,frame:r.results.steps[0].frame},...ev.acceptedEventFrames,{fraction:1,frame:r.results.steps[1].frame}];
  for(const s of all){
   const o=hiddenReference(s.fraction),f=s.frame.results;assert.equal(s.frame.status,'CALCULATED');
   for(const [i,id] of ['M','T'].entries()){near(f.contact.records[i].normalReactionN,o.reaction[i],1e-5,'hidden force');near(f.nodeResults[id].displacement[2],o.u[i],1e-7,'hidden deflection');}
   near(f.nodeResults.A.reaction[2],o.rootZ,1e-5,'hidden root');near(f.nodeResults.A.reaction[4],o.rootMy,.01,'hidden root moment');
  }
 });
 test(app+' C27 general real unresolved predictor fallback retains physical requested checkpoint, no false accepted event',()=>{
  const input=fallbackFixture(),before=structuredClone(input),r=run(input);
  assert.equal(r.status,'CALCULATED',r.warnings.join('; '));assert.deepEqual(input,before);assert.equal(r.results.lastConvergedStep,'s5');
  const s=r.results.steps.find(q=>q.id==='s3');assert.ok(s);assert.equal(s.status,'CALCULATED');assert.equal(s.frame.results.contact.converged,true);
  assert.equal(s.contactEventReceipt?.status,'UNRESOLVED');assert.ok(!s.contactEventReceipt.events?.length&&!s.contactEventReceipt.acceptedEventFrames?.length);
  assert.match(r.warnings.join('; '),/original requested-increment equilibrium\/reference policy retained/);
  assert.ok(r.results.steps.every(q=>q.status==='CALCULATED'));assert.ok(!r.results.steps.some(q=>q.warnings?.some(w=>/Cannot read properties/.test(w))));
 });
 test(app+' C27 general deterministic exact input immutability and rejected normal rollback',()=>{
  const input=c27Input(c27Cases()[0]),before=structuredClone(input),a=run(input),b=run(input);assert.deepEqual(a,b);assert.deepEqual(input,before);
  const bad=structuredClone(input);bad.steps[1].settings.contacts=structuredClone(input.baseSettings.contacts);bad.steps[1].settings.contacts[0].normal=[0,1,0];
  const failed=run(bad),prefix=run({...input,steps:input.steps.slice(0,1)});
  assert.equal(failed.results.lastConvergedStep,'step-0');assert.deepEqual(failed.results.steps[0],prefix.results.steps[0]);assert.equal(failed.results.steps.length,2);assert.equal(failed.results.totalDissipationNmm,prefix.results.totalDissipationNmm);assert.ok(!failed.results.steps[1].contactEventReceipt?.acceptedEventFrames);
 });
}
