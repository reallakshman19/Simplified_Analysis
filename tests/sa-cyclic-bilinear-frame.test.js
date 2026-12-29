import test from 'node:test';
import assert from 'node:assert/strict';
import {runCyclicBilinearFrame} from '../src/core/ptsIso3d/cyclicBilinearFrame.js';
import {createPrecisionReferenceEngine} from '../src/core/ptsIso3d/precision-solvers/precisionReferenceEngine.js';
import {nextFrictionReference} from '../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/finiteFriction.js';
import {prepareCyclicGravityInput} from '../src/core/ptsIso3d/cyclicGravityInput.js';
import {cyclicFixture,cyclicOracle} from './fixtures/cyclic-bilinear-analytical.mjs';
import {prepareReference} from '../src/3d-analysis/rust/runColdReference.js';
import {runAuthoredCyclicReference} from '../src/3d-analysis/rust/cyclicReference.js';
import {digestText} from '../src/3d-analysis/rust/adapter.js';
import {canonicalPriorEvidenceJson} from '../src/vendors/cfdei-rust-v13/pipeStressPriorEvidence.js';
const frame=createPrecisionReferenceEngine();
const run=input=>runCyclicBilinearFrame(input,{solveTrial:q=>{const result=frame.runSolver(q.methodId,q.input);return {status:result.status,result};},nextContactReference:nextFrictionReference});
const hash=x=>digestText(canonicalPriorEvidenceJson(x));
const near=(a,b,tol)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol,`${a} vs ${b} allowed ${tol}`);
async function verify(input){
 const original=structuredClone(input),expected=cyclicOracle(input),r=await run(input);
 assert.equal(r.status,'REFERENCE_CALCULATED',r.reason);assert.deepEqual(input,original);assert.equal(r.acceptedSteps,expected.length);assert.equal(r.engineeringQualified,false);
 const checks=[];
 for(const [i,step] of r.history.entries()){
  const e=expected[i];assert.equal(step.loadFactor,e.f);
  for(const [j,l] of step.lawChecks.entries()){
   const o=e.laws[j];assert.equal(l.id,o.id);assert.equal(l.branch,o.branch);
   near(l.actualReactionN,o.reactionN,1e-5);near(l.qMm,o.qMm,1e-7);near(l.tangentNPerMm,o.tangentNPerMm,1e-6);
   near(l.plasticDisplacementMm,o.plasticDisplacementMm,1e-7);near(l.backstressN,o.backstressN,1e-5);near(l.dissipationNmm,o.dissipationNmm,1e-5);
   checks.push(l.branch);
  }
  const A=step.frame.results.nodeResults.A;near(A.reaction[2],e.rootZ,1e-5);near(A.reaction[4],e.rootMomentY,.01);
 }
 const {resultSha256,...body}=r;assert.equal(await hash(body),resultSha256);
 return {r,checks};
}
test('critical 1-4: actual structural elastic, postyield, elastic unloading and reverse yielding with consistent tangent and dissipation',async()=>{
 const {r,checks}=await verify(cyclicFixture());
 assert.ok(checks.includes('YIELD_NEGATIVE')&&checks.includes('YIELD_POSITIVE')&&checks.includes('ELASTIC'));
 assert.equal(r.history[4].lawChecks[0].branch,'ELASTIC');
 assert.equal(r.history[4].lawChecks[0].plasticDisplacementMm,r.history[3].lawChecks[0].plasticDisplacementMm);
 assert.ok(r.history.at(-1).lawChecks[0].dissipationNmm>0);
});
test('critical 5: mirrored unilateral lift-off and recontact retain plastic settlement, no tensile restraint',async()=>{
 for(const direction of ['POSITIVE_FREE','NEGATIVE_FREE']){
  const {r,checks}=await verify(cyclicFixture({direction,reverseNormal:direction==='NEGATIVE_FREE',loadFactors:[0,.1,1,2,1.95,0,-1,0,2]}));
  assert.ok(checks.includes('OPEN')&&checks.includes('YIELD_NEGATIVE'));
  for(const step of r.history){const l=step.lawChecks[0];assert.ok(l.actualReactionN>=-1e-8);if(l.branch==='OPEN')near(l.actualReactionN,0,1e-8);}
 }
});
test('critical 6: two coupled frame restraints with different laws and shared equilibrium',async()=>{await verify(cyclicFixture({coupled:true}));});
test('critical 7: rejected nonlinear increment does not commit plastic state or later history',async()=>{
 const i=cyclicFixture({loadFactors:[0,1,-1],iterationLimit:1}),r=await run(i);assert.equal(r.status,'REFERENCE_REJECTED');assert.equal(r.acceptedSteps,1);assert.equal(r.history[0].lawChecks[0].plasticDisplacementMm,0);assert.match(r.reason,/budget exhausted/);
});
test('general 1: explicit basis, zero tangent and absent inputs never masquerade as qualified postyield',async()=>{
 for(const edit of [i=>{i.laws[0].cyclicBasis='MONOTONIC_ELASTIC_BRANCH';},i=>{i.laws[0].k2NPerMm=0;},i=>{i.loadFactors=[null];}]){
  const i=cyclicFixture();edit(i);const r=await run(i);assert.equal(r.status,'REFERENCE_REJECTED');assert.equal(r.acceptedSteps,0);assert.equal(r.engineeringQualified,false);
 }
});
test('general 2: actual SA live reviewed wrapper preserves model and axes, binds exact authored law digest',async()=>{
 const i=cyclicFixture(),n=i.geometry.nodes[1],seg=i.geometry.segments[0],m=seg.meta;
 const snapshot={nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[n.x,n.y,n.z],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',type:'PIPE',length_mm:n.x,pipe:{material:'AUTHORED',od_mm:seg.diameter,wall_mm:seg.thickness,materialDensity_kg_m3:m.densityKgM3},contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0},component:{componentWeight_kg:0}}],params:{E_psi:m.modulusMPa*1e6/6894.757293168},fittingData:{},verticalAxis:'Z',weightDefaults:{enabled:false},loadCases:{}};
 const prepared=await prepareReference({origin:'LIVE_MODEL',snapshot,review:{formula:'W',poisson:m.poisson,evidenceRef:'Independent authored cyclic frame test'},engine:'RUST'});
 assert.equal(prepared.status,'READY',JSON.stringify(prepared.issues));
 const lawRows=i.laws.map(({sourceCosines,...l})=>({...l,axis:'Z'})),loadFactors=i.loadFactors,iterationLimit=i.iterationLimit,authored={lawRows,loadFactors,iterationLimit};
 const input={prepared,...authored,acceptedBaseSha256:await hash(prepared.spec),acceptedCyclicSha256:await hash(authored)},before=structuredClone(input);
 const out=await runAuthoredCyclicReference(input);assert.equal(out.result.status,'REFERENCE_CALCULATED',out.result.reason);assert.deepEqual(input,before);assert.equal(out.solverRoute,'EXPLICIT_AUTHORED_EXISTING_PRECISION_FRAME');
 const e=cyclicOracle(i);for(const [j,s] of out.result.history.entries())near(s.lawChecks[0].actualReactionN,e[j].laws[0].reactionN,1e-5);
 input.loadFactors=[0,1];await assert.rejects(runAuthoredCyclicReference(input),/digest must match/);
});

test('general gravity projection: member pressure/wind and node terms cannot silently contaminate signed gravity history',async()=>{
 const i=cyclicFixture();i.geometry.segments[0].meta.pressure={internalMPa:1};i.geometry.segments[0].meta.wind={enabled:true};i.settings.nodeLoadTerms=[{nodeId:'B',valueN:100}];i.settings.nodeOverrides={B:{loads:{z:100}}};
 const before=structuredClone(i),rejected=await run(i);assert.equal(rejected.status,'REFERENCE_REJECTED');assert.match(rejected.reason,/Non-gravity action/);
 const projected=prepareCyclicGravityInput(i,{accelerationMmS2:i.settings.accelerationMmS2});
 assert.deepEqual(i,before);assert.ok(projected.omittedActions.length>=4);
 const r=await run(projected);assert.equal(r.status,'REFERENCE_CALCULATED',r.reason);
 const e=cyclicOracle(cyclicFixture());for(const [j,s] of r.history.entries())near(s.lawChecks[0].actualReactionN,e[j].laws[0].reactionN,1e-5);
});

import './sa-cyclic-c22-parity.test.js';

import './sa-contact-event-c26.test.js';
import './sa-contact-event-c27.test.js';
