import test from 'node:test';
import assert from 'node:assert/strict';
import {solveContactHistoryKernel} from '../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactHistory.js';
import {solveContactHistoryKernel as precision} from '../src/core/ptsIso3d/precision-solvers/engine/frame/contactHistory.js';
import {cases,fixture,oracle,tolerances} from './fixtures/contact-event-c26-analytical.mjs';
const kernels=[['SA-vendored-JS',solveContactHistoryKernel],['SA-precision-overlay',precision]];
const near=(a,b,t,label)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,label+': '+a+' vs '+b+' (tol '+t+')');
for(const [app,run] of kernels){
 const counts={histories:0,increments:0,events:0,maxForceN:0,maxMm:0,maxMomentNmm:0,maxFraction:0,maxReferenceMm:0,unresolved:0};
 function cmp(a,b,t,key,label){counts[key]=Math.max(counts[key],Math.abs(a-b));near(a,b,t,label);}
 for(const c of cases)for(const [j,tol] of tolerances.entries())test(app+' independent C26 '+c.id+' tolerance '+(j+1),()=>{
  const {input,loads}=fixture(c,tol),expected=oracle(c,loads),before=structuredClone(input),r=run(input);
  assert.equal(r.status,'CALCULATED',r.warnings?.join('; '));assert.equal(r.results.steps.length,expected.length);assert.deepEqual(input,before);
  for(const [i,s] of r.results.steps.entries()){
   const label=c.id+' step '+i,frame=s.frame.results,a=frame.contact.records[0],x=frame.nodeResults.B.displacement,root=frame.nodeResults.A.reaction,e=expected[i];
   cmp(a.normalReactionN,e.R,1e-5,'maxForceN',label+' normal');cmp(a.frictionGlobalN[0],e.fr,1e-5,'maxForceN',label+' friction');
   cmp(x[0],e.x,1e-7,'maxMm',label+' axial');cmp(x[2],e.z,1e-7,'maxMm',label+' transverse');near(x[1],0,1e-7,label);
   cmp(root[0],e.rootX,1e-5,'maxForceN',label+' anchor axial');cmp(root[2],e.rootZ,1e-5,'maxForceN',label+' anchor Z');cmp(root[4],e.rootMy,.01,'maxMomentNmm',label+' anchor moment');
   cmp(a.plasticReferenceMm[0],e.p,1e-7,'maxReferenceMm',label+' plastic reference');
   assert.ok(a.normalReactionN>=-tol.contactToleranceN&&Math.hypot(...a.frictionGlobalN)<=a.frictionLimitN+tol.contactToleranceN);assert.ok(s.incrementDissipationNmm>=0);
   if(s.contactEventReceipt?.status==='UNRESOLVED')counts.unresolved++;
   if(e.event){const ev=s.contactEventReceipt?.events?.find(x=>x.kind===e.event.kind&&x.id==='shoe');assert.ok(ev,label+' missing physical '+e.event.kind+': '+JSON.stringify(s.contactEventReceipt));
    assert.equal(s.contactEventReceipt.status,'BRACKETED_NORMAL_EVENTS');cmp(ev.fraction,e.event.fraction,3e-7,'maxFraction',label+' fraction');cmp(ev.referenceDisplacementMm[0],e.event.referenceX,1e-7,'maxReferenceMm',label+' event origin');
    near(ev.clearanceMm,0,tol.contactToleranceMm,label+' event gap');near(ev.normalReactionN,0,tol.contactToleranceN,label+' event bearing');near(Math.hypot(...ev.frictionGlobalN),0,tol.contactToleranceN,label+' event traction');counts.events++;}
   counts.increments++;
  }
  counts.histories++;
 });
 test(app+' C26 critical total signed checkpoints and physical boundaries',()=>{
  console.log('C26_QUANTITATIVE '+app+' '+JSON.stringify(counts));assert.equal(counts.histories,40);assert.equal(counts.unresolved,0);assert.ok(counts.events>=100);
 });
 test(app+' C26 general deterministic result, unmodified source model and unsupported leg warning',()=>{
  const {input}=fixture(cases[0],tolerances[0]),before=structuredClone(input),a=run(input),b=run(input);assert.deepEqual(a,b);assert.deepEqual(input,before);
  input.steps[1].settings={...input.steps[1].settings,pressureMPa:1};
  const uncertain=run(input);assert.match(uncertain.warnings.join('; '),/not localized/);assert.ok(!uncertain.results.steps[1]?.contactEventReceipt?.events?.length);
 });
 test(app+' C26 critical rejected target retains only previous accepted reference and no event commit',()=>{
  const {input}=fixture(cases[0],tolerances[0]);input.steps[1].settings={...input.steps[1].settings,contactMaxIterations:1};
  // Tiny real contact budget on a closed/sliding target requires more than
  // one active-set iteration. No mocked solver or altered source.
  input.steps[1].settings.accelerationMmS2=[10000000,0,-40000];
  const r=run(input),prefix=run({...input,steps:input.steps.slice(0,1)});
  assert.notEqual(r.status,'CALCULATED');assert.equal(r.results.lastConvergedStep,'step-0');assert.deepEqual(r.results.steps[0],prefix.results.steps[0]);
  assert.equal(r.results.steps[1].incrementDissipationNmm,null);assert.equal(r.results.totalDissipationNmm,prefix.results.totalDissipationNmm);
 });
}
