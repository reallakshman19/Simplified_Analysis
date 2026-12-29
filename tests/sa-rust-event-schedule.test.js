import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {eventBenchmark,eventCases,eventOracle} from './fixtures/iso3d-event-analytical.mjs';
import {coupledEventCases} from './fixtures/iso3d-coupled-event.mjs';
import {checkCoupledEvent} from './fixtures/iso3d-coupled-event-checks.mjs';
import {prepareReference,runColdReference} from '../src/3d-analysis/rust/runColdReference.js';
import {digestText,coldInputText} from '../src/3d-analysis/rust/adapter.js';
import {canonicalPriorEvidenceJson} from '../src/vendors/cfdei-rust-v13/pipeStressPriorEvidence.js';
import {eventScheduleOptions,planEventAlignedPath} from '../src/3d-analysis/rust/eventSchedule.js';
import {solvePipeStressWasmCandidate} from '../src/vendors/cfdei-rust-v13/pipeStressWasmCandidate.js';
const wasmBytes=readFileSync(new URL('../src/vendors/cfdei-rust-v13/wasm-pkg-seq/fea_kernel_rs_bg.wasm',import.meta.url));
const hash=x=>digestText(canonicalPriorEvidenceJson(x));
const near=(a,b,tol)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol,`${a} vs ${b}, allowed ${tol}`);
const vector=(a,b,t)=>{assert.equal(a.length,b.length);a.forEach((v,i)=>near(v,b[i],t));};
function model(c){
 const {E,G,D,t,rho,fluid,ins,insrho,L,N}=eventBenchmark,cx=Math.cos(c.angle*Math.PI/180),sz=Math.sin(c.angle*Math.PI/180),nodes={},segments=[];
 for(let j=0;j<=N;j++){
  nodes['N'+j]={pos:[L*1000*cx*j/N,0,L*1000*sz*j/N],type:j===0?'anchor':'free'};
  if(j<N)segments.push({id:'P'+j,startNode:'N'+j,endNode:'N'+(j+1),type:'PIPE',length_mm:L*1000/N,pipe:{material:'AUTHORED-EXPLICIT',od_mm:D*1000,wall_mm:t*1000,materialDensity_kg_m3:rho},contents:{fluidDensity_kg_m3:fluid},insulation:{thickness_mm:ins*1000,density_kg_m3:insrho},component:{componentWeight_kg:0}});
 }
 Object.assign(nodes['N'+N],{type:'rest',supportType:'rest',gap_mm:c.gapM*1000,frictionFactor:c.mu});
 return {origin:'LIVE_MODEL',snapshot:{nodes,segments,fittingData:{},params:{E_psi:E/6894.757293168},loadCases:{includeFriction:true},weightDefaults:{enabled:false},verticalAxis:'Z'},review:{formula:'W',evidenceRef:'Independent inclined beam gravity event reference',poisson:E/(2*G)-1},engine:'RUST'};
}
async function run(c,options){
 const i=model(c),p=await prepareReference(i);assert.equal(p.status,'READY',JSON.stringify(p.issues));
 const original=coldInputText(i.snapshot);
 i.acceptedSpecSha256=await hash(p.spec);
 if(options!==undefined){i.scheduleMode='EVENT_ALIGNED';i.scheduleOptions=eventScheduleOptions(options);i.acceptedScheduleSha256=await hash({mode:i.scheduleMode,...i.scheduleOptions});}
 const r=await runColdReference(i,{wasmBytes});assert.equal(r.status,'REFERENCE_CALCULATED');assert.equal(coldInputText(i.snapshot),original);
 const tip=r.projected.nodeRows.at(-1),root=r.projected.nodeRows[0];
 return {i,p,r,tip,root};
}
test('20 actual native event schedules against independent inclined-cantilever signed clearance/stick/slip oracle',async()=>{
 const rows=[];
 for(const c of eventCases){
  const e=eventOracle(c),{p,r,tip,root}=await run(c,{}),s=r.scheduleReceipt,accepted=r.receipt.result.caseHistory.filter(x=>x.accepted);
  assert.ok(['APPLIED','NO_OBSERVED_EVENTS'].includes(s.status),c.id+' '+r.warnings.join(' '));
  if(s.status==='APPLIED')assert.deepEqual(r.receipt.spec.referenceCase.loadFractions,accepted.map(x=>x.fraction));
  assert.deepEqual(s.acceptedFractions,accepted.map(x=>x.fraction));
  if(e.eventFraction>0&&e.eventFraction<1){const b=s.events.find(q=>q.observed.some(x=>x.from==='OPEN'));assert.ok(b,c.id);near((b.fromFraction+b.toFraction)/2,e.eventFraction,2e-6);assert.ok(b.bracketWidth<=s.fractionTolerance);}
  vector(tip.reaction_N,e.reactionN,.05);vector(root.reaction_N,e.rootForceN,.05);vector(root.moment_Nm,e.rootMomentNmm.map(v=>v/1000),.05);
  vector(tip.displacement_mm,e.displacementMm,.0001);near(p.massKg,e.massKg,1e-7);
  assert.equal(accepted.at(-1).exactContacts[0].status,e.branch,c.id);
  assert.ok(accepted.every(x=>x.residual<=1e-6));assert.ok(r.projected.equilibrium.forceRelative<=1e-6);
  const {receiptSha256,...receiptBody}=r.receipt;assert.equal(receiptSha256,await hash(receiptBody));assert.equal(r.inputSha256,await hash(r.receipt.spec));
  const {scheduleReceiptSha256,...scheduleBody}=s;assert.equal(scheduleReceiptSha256,await hash(scheduleBody));
  rows.push({case:c.id,events:s.events.length,probes:s.probes,maxForceErrorN:Math.max(...tip.reaction_N.map((v,i)=>Math.abs(v-e.reactionN[i])))});
 }
 console.log('Independent SA native event comparisons',JSON.stringify(rows));assert.equal(rows.length,20);
});
test('default unchanged and event replay removes original first-contact friction bias',async()=>{
 const c=eventCases.find(x=>x.angle===30&&x.mu===.2),e=eventOracle(c),before=await run(c),after=await run(c,{});
 assert.equal(before.r.scheduleReceipt,undefined);assert.deepEqual(before.r.receipt.result.caseHistory.map(h=>h.fraction),[.125,.25,.375,.5,.625,.75,.875,1]);
 assert.ok(Math.abs(before.tip.reaction_N[0]-e.reactionN[0])>16);near(after.tip.reaction_N[0],e.reactionN[0],.05);
 assert.equal(after.r.receipt.engineeringQualified,false);
});
test('budget exhaustion and invalid controls warn and retain accepted native schedule',async()=>{
 const c=eventCases[1];for(const [options,pattern] of [[{maxProbeCalls:1},/budget exhausted/],[{fractionTolerance:0},/outside supported/]]){
  const {r}=await run(c,options);assert.equal(r.scheduleReceipt.status,'NOT_APPLIED');assert.match(r.warnings.join(' '),pattern);assert.deepEqual(r.scheduleReceipt.acceptedFractions,r.scheduleReceipt.originalAcceptedFractions);
 }
});
test('explicit prior schedule remains immutable and reviewed event policy tampering is rejected',async()=>{
 const {i,p}=await run(eventCases[1]);p.spec.referenceCase.loadFractions=[.2,1];
 const before=structuredClone(p.spec),r=await planEventAlignedPath(p.spec,solvePipeStressWasmCandidate,{});
 assert.deepEqual(p.spec,before);assert.equal(r.scheduleReceipt.status,'NOT_APPLIED');assert.deepEqual(r.spec.referenceCase.loadFractions,[.2,1]);
 i.scheduleMode='EVENT_ALIGNED';i.scheduleOptions=eventScheduleOptions({fractionTolerance:1e-7});i.acceptedScheduleSha256=await hash({mode:i.scheduleMode,...i.scheduleOptions});i.scheduleOptions.fractionTolerance=1e-6;
 await assert.rejects(runColdReference(i,{wasmBytes}),/policy changed or was not explicitly accepted/);
});

function coupledModel(c){
 const input=model({...c,gapM:0,mu:0}),nodes=input.snapshot.nodes;
 nodes['N'+eventBenchmark.N]={pos:nodes['N'+eventBenchmark.N].pos,type:'free'};
 for(const r of c.contacts)Object.assign(nodes['N'+r.node],{type:'rest',supportType:'rest',gap_mm:r.gapM*1000,frictionFactor:r.mu});
 if(c.hanger)Object.assign(nodes['N'+c.hanger.node],{type:'spring',supportType:'spring',spring_N_per_mm:0,spring_preload_N:c.hanger.forceN});
 input.review.formula=c.hanger?'W+H':'W';
 input.review.evidenceRef='Independent authored coupled beam contact compliance and proportional W/W+H reference';
 return input;
}
async function coupledRun(c,options={}){
 const i=coupledModel(c),p=await prepareReference(i);assert.equal(p.status,'READY',JSON.stringify(p.issues));
 const original=coldInputText(i.snapshot);i.acceptedSpecSha256=await hash(p.spec);
 if(options!==null){i.scheduleMode='EVENT_ALIGNED';i.scheduleOptions=eventScheduleOptions(options);i.acceptedScheduleSha256=await hash({mode:i.scheduleMode,...i.scheduleOptions});}
 const r=await runColdReference(i,{wasmBytes});assert.equal(r.status,'REFERENCE_CALCULATED');assert.equal(coldInputText(i.snapshot),original);
 return {i,p,r};
}
for(const c of coupledEventCases)test('C19 coupled signed analytical '+c.id,async()=>{
 const {p,r}=await coupledRun(c),root=r.projected.nodeRows.find(v=>v.id==='N0');
 const supports=c.contacts.map(q=>{const id='N'+q.node,actual=r.projected.supportRows.find(v=>v.nodeId===id),node=r.projected.nodeRows.find(v=>v.id===id);
  return {node:q.node,reactionN:actual.force_N,displacementMm:node.displacement_mm,status:actual.status};});
 const evidence=checkCoupledEvent(c,{spec:r.receipt.spec,result:r.receipt.result,scheduleReceipt:r.scheduleReceipt,supports,
  rootForceN:root.reaction_N,rootMomentNmm:root.moment_Nm.map(v=>v*1000),massKg:p.massKg,warnings:r.warnings});
 const {scheduleReceiptSha256,...body}=r.scheduleReceipt;assert.equal(scheduleReceiptSha256,await hash(body));
 console.log('C19 independent SA coupled evidence',JSON.stringify(evidence));
});
test('C19 critical: original same-endpoint path misses the independently verified actual interior lift-off history',async()=>{
 const c=coupledEventCases.find(x=>x.id==='WH-hidden-horizontal'),before=await coupledRun(c,null),after=await coupledRun(c);
 const support=before.p.spec.supports.findIndex(q=>q.kind==='normal_constraint'&&q.nodeIndex===2);
 assert.equal(before.r.scheduleReceipt,undefined);
 assert.ok(before.r.receipt.result.caseHistory.filter(h=>h.accepted).every(h=>h.exactContacts.find(q=>q.supportIndex===support).status==='OPEN'));
 const witness=after.r.scheduleReceipt.audit.sameEndpointWitnesses.find(w=>w.supportIndex===support);
 assert.ok(witness&&witness.acceptedInteriorModes.some(w=>w.status==='STICK'));
});
test('C19 general: bounded partial multi-contact audit retains exact accepted native path and warns',async()=>{
 const c=coupledEventCases.find(x=>x.id==='WH-hidden-horizontal'),base=await coupledRun(c,null);
 for(const maxProbeCalls of [1,16]){
  const {r}=await coupledRun(c,{maxProbeCalls}),s=r.scheduleReceipt;
  assert.ok(s.probes<=maxProbeCalls);assert.match(r.warnings.join(' '),/budget exhausted/);
  assert.equal(s.status,maxProbeCalls===1?'NOT_APPLIED':'PARTIAL');
  assert.deepEqual(s.acceptedFractions,r.receipt.result.caseHistory.filter(h=>h.accepted).map(h=>h.fraction));
  assert.equal(s.acceptedFractions.at(-1),1);
  if(maxProbeCalls===1)assert.deepEqual(s.acceptedFractions,base.r.receipt.result.caseHistory.filter(h=>h.accepted).map(h=>h.fraction));
  else assert.deepEqual(s.acceptedFractions,r.receipt.spec.referenceCase.loadFractions);
 }
});
test('C19 general: reviewed multi-contact explicit prior schedule is never expanded or mutated',async()=>{
 const c=coupledEventCases[0],{p}=await coupledRun(c,null);p.spec.referenceCase.loadFractions=[.2,.5,1];
 const before=structuredClone(p.spec),r=await planEventAlignedPath(p.spec,solvePipeStressWasmCandidate,{});
 assert.deepEqual(p.spec,before);assert.equal(r.scheduleReceipt.status,'NOT_APPLIED');assert.equal(r.scheduleReceipt.audit.status,'NOT_RUN');
 assert.equal(r.scheduleReceipt.probes,0);assert.deepEqual(r.spec.referenceCase.loadFractions,[.2,.5,1]);
});

import {registerSeatConvergenceTests} from './fixtures/iso3d-seat-convergence-checks.mjs';
registerSeatConvergenceTests({planEventAlignedPath,solve:async spec=>{
  const init=(await import('../src/vendors/cfdei-rust-v13/wasm-pkg-seq/fea_kernel_rs.js')).default;
  await init({module_or_path:wasmBytes});return solvePipeStressWasmCandidate(spec);
}});
