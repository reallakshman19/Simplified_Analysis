import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runNativeCyclicReference,solveNativeCyclicMatrix,NATIVE_CYCLIC_SHA256} from '../src/core/ptsIso3d/native-cyclic/nativeCyclicReference.js';
import {createPrecisionReferenceEngine} from '../src/core/ptsIso3d/precision-solvers/precisionReferenceEngine.js';
import {cyclicFixture,cyclicOracle} from './fixtures/native-cyclic-analytical.mjs';
const frame=createPrecisionReferenceEngine();
const wasm=()=>readFile(new URL('../src/core/ptsIso3d/native-cyclic/authored_cyclic_condensed.wasm',import.meta.url));
const run=(input,getWasm=wasm)=>runNativeCyclicReference(input,{getWasm,solveTrial:q=>{const result=frame.runSolver(q.methodId,q.input);return {status:result.status,result};}});
const near=(a,b,tol)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol,`${a} vs ${b} allowed ${tol}`);
const sequences=[
 [0,.1,1,2,1.95,1,0,-1,-2,-1.95,0,1],
 [0,.3,1.4,1.1,-.2,-1.7,-.7,0,1.2],
 [0,-.5,-2,-1.9,-.25,.8,1.8,.6,0],
 [0,1.5,-1.5,1.5,-1.5,0,.3,-.3,0],
 [0,.01,.02,.05,.25,.9,1.8,0,-1.8,0]
];
const variants=[
 {direction:'DOUBLE_ACTING'}, {direction:'DOUBLE_ACTING',coupled:true},
 {direction:'POSITIVE_FREE',coupled:true},{direction:'NEGATIVE_FREE',reverseNormal:true,coupled:true}
];
for(const [i,variant] of variants.entries())for(const [j,loadFactors] of sequences.entries())test('independent actual frame history '+(i*5+j+1),async()=>{
 const input=cyclicFixture({...variant,loadFactors}),before=structuredClone(input),expected=cyclicOracle(input),r=await run(input);
 assert.equal(r.status,'REFERENCE_CALCULATED',r.reason);assert.equal(r.acceptedSteps,expected.length);assert.deepEqual(input,before);
 assert.equal(r.nativeKernelSha256,NATIVE_CYCLIC_SHA256);assert.equal(r.engineeringQualified,false);
 for(const [s,step] of r.history.entries()){
  const e=expected[s];
  for(const [k,l] of step.lawChecks.entries()){
   const o=e.laws[k];assert.equal(l.branch,o.branch);near(l.qMm,o.qMm,1e-7);near(l.actualReactionN,o.reactionN,1e-5);
   near(l.plasticDisplacementMm,o.plasticDisplacementMm,1e-7);near(l.backstressN,o.backstressN,1e-5);near(l.dissipationNmm,o.dissipationNmm,1e-5);
   near(l.frameRecoveredQMm,o.qMm,1e-7);near(l.forceResidualN,0,1e-5);
  }
  const anchor=step.frame.results.nodeResults.A;near(anchor.reaction[2],e.rootZ,1e-5);near(anchor.reaction[4],e.rootMomentY,.01);
 }
});
test('critical: nonconvergent increment retains only accepted states',async()=>{
 const r=await run(cyclicFixture({loadFactors:[0,1,-1],iterationLimit:1}));assert.equal(r.status,'REFERENCE_REJECTED');assert.equal(r.history.length,1);assert.match(r.reason,/budget exhausted/);
});
test('critical: native SHA verification prevents changed byte execution',async()=>{
 const r=await run(cyclicFixture(),async()=>{const b=await wasm();b[b.length-1]^=1;return b;});assert.match(r.reason,/digest mismatch/);assert.equal(r.acceptedSteps,0);
});
test('critical: signed unilateral surrounding contact is not spuriously condensed',async()=>{
 const i=cyclicFixture();i.settings.contacts=[{id:'external',nodeId:'B',normal:[0,1,0],gapMm:1,frictionCoefficient:0,bilateral:false}];
 const r=await run(i);assert.match(r.reason,/linear surrounding frame/);assert.equal(r.acceptedSteps,0);
});
test('critical: nonreciprocal matrix rejected by compiled kernel',async()=>{
 await assert.rejects(solveNativeCyclicMatrix({C:[[.01,.005],[.007,.01]],q0:[-1,-1],laws:[{k1:1,k2:1,fy:1,bilateral:true},{k1:1,k2:1,fy:1,bilateral:true}],loadFactors:[1],iterationLimit:32},wasm),/code -3/);
});
test('critical: equal K1 K2 remains elastic and signed through reversal',async()=>{
 const i=cyclicFixture({loadFactors:[0,1,-1,0]});i.laws[0].k2NPerMm=i.laws[0].k1NPerMm;
 const r=await run(i);assert.equal(r.status,'REFERENCE_CALCULATED',r.reason);
 for(const s of r.history){const q=s.lawChecks[0];assert.equal(q.branch,'LINEAR_EQUAL_SLOPES');near(q.plasticDisplacementMm,0,1e-10);near(q.dissipationNmm,0,1e-10);near(q.reactionN,-i.laws[0].k1NPerMm*q.qMm,1e-7);}
});
test('general: invalid input and unrepresented source basis stay explicit',async()=>{
 const i=cyclicFixture();i.laws[0].cyclicBasis='INFERRED';assert.equal((await run(i)).acceptedSteps,0);
 i.laws[0].cyclicBasis='EXPLICIT_KINEMATIC_HARDENING';i.laws[0].k2NPerMm=0;assert.equal((await run(i)).acceptedSteps,0);
});
test('general: identical input produces identical accepted evidence hash',async()=>{
 const input=cyclicFixture({coupled:true}),a=await run(input),b=await run(input);
 assert.equal(a.status,'REFERENCE_CALCULATED',a.reason);
 assert.equal(a.resultSha256,b.resultSha256);
});
