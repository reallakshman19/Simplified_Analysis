import test from 'node:test';
import assert from 'node:assert/strict';
import {runCyclicBilinearFrame,UNILATERAL_SEPARATION_BASIS,cyclicWrenchOK} from '../src/core/ptsIso3d/cyclicBilinearFrame.js';
import {createPrecisionReferenceEngine} from '../src/core/ptsIso3d/precision-solvers/precisionReferenceEngine.js';
import {nextFrictionReference} from '../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/finiteFriction.js';
import {cyclicC22Cases,c22Fixture,c22Oracle} from './fixtures/cyclic-frame-c22-analytical.mjs';
const frame=createPrecisionReferenceEngine();
const run=i=>runCyclicBilinearFrame(i,{solveTrial:q=>{const result=frame.runSolver(q.methodId,q.input);return {status:result.status,result};},nextContactReference:nextFrictionReference});
const near=(v,e,t,label)=>assert.ok(Number.isFinite(v)&&Math.abs(v-e)<=t,label+': '+v+' vs '+e+' (allowed '+t+')');
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=async x=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(x)))).toString('hex');
const quantities={histories:0,steps:0,lawRows:0,surroundingRows:0,separationReseatHistories:0,deepReverseSeparationHistories:0,surroundingSeparationReseatHistories:0,force:0,moment:0,disp:0,plastic:0,backstress:0,dissipation:0,tangent:0};
function check(actual,expected,tol,key,label){quantities[key]=Math.max(quantities[key],Math.abs(actual-expected));near(actual,expected,tol,label);}
const reseated=modes=>modes.some((m,i)=>m==='OPEN'&&modes.slice(0,i).some(x=>x!=='OPEN')&&modes.slice(i+1).some(x=>x!=='OPEN'));
for(const c of cyclicC22Cases)test('C22 independent signed frame '+c.id,async()=>{
 const input=c22Fixture(c),before=structuredClone(input),expected=c22Oracle(input),r=await run(input);
 assert.equal(r.status,'REFERENCE_CALCULATED',r.reason);assert.equal(r.acceptedSteps,expected.length);assert.deepEqual(input,before);
 assert.equal(r.schema,'authored-cyclic-bilinear-frame/v2');assert.equal(r.method,'EXISTING_PRECISION_FRAME');assert.equal(r.unilateralSeparationBasis,UNILATERAL_SEPARATION_BASIS);assert.equal(r.engineeringQualified,false);
 const {resultSha256,...body}=r;assert.equal(await hash(body),resultSha256);assert.equal(await hash(input),r.inputSha256);
 let deep=false;
 for(const [k,s] of r.history.entries()){
  const e=expected[k],label=c.id+' factor '+s.loadFactor;assert.equal(s.loadFactor,e.factor);assert.ok(cyclicWrenchOK(s.equilibrium));
  assert.equal(s.lawChecks.length,e.laws.length);
  for(const [j,a] of s.lawChecks.entries()){
   const o=e.laws[j],law=input.laws[j];assert.equal(a.id,o.id);assert.equal(a.branch,o.branch,label);
   check(a.actualReactionN,o.reactionN,1e-5,'force',label);check(a.qMm,o.qMm,1e-7,'disp',label);
   check(a.plasticDisplacementMm,o.plasticDisplacementMm,1e-7,'plastic',label);check(a.backstressN,o.backstressN,1e-5,'backstress',label);check(a.dissipationNmm,o.dissipationNmm,1e-5,'dissipation',label);
   check(a.tangentNPerMm,o.tangentNPerMm,1e-6,'tangent',label);near(a.forceResidualN,0,1e-5,label);assert.ok(a.yieldResidualN<=1e-5);
   if(law.direction!=='DOUBLE_ACTING')assert.ok(a.actualReactionN>=-1e-8,label+' tension-free');
   if(a.branch==='OPEN'){near(a.actualReactionN,0,1e-8,label);assert.equal(a.frameTrialTangentNPerMm,law.k1NPerMm);assert.equal(a.tangentNPerMm,0);if(Math.abs(a.plasticIncrementMm)>1e-7)deep=true;}
   if(k>0)assert.ok(a.dissipationNmm>=r.history[k-1].lawChecks[j].dissipationNmm-1e-9,label+' dissipation monotonic');
   quantities.lawRows++;
  }
  const actualContacts=s.frame.results.contact.records;
  for(const o of e.contacts){const a=actualContacts.find(x=>x.id===o.id);assert.ok(a);assert.equal(a.mode,o.mode,label);check(a.normalReactionN,o.normalReactionN,1e-5,'force',label);if(o.mode==='OPEN')near(a.normalReactionN,0,1e-8,label);quantities.surroundingRows++;}
  const root=s.frame.results.nodeResults.A;check(root.reaction[2],e.rootZ,1e-5,'force',label);check(root.reaction[4],e.rootMomentY,.01,'moment',label);
  [0,1,3,5].forEach(i=>near(root.reaction[i],0,1e-6,label+' off-axis root'));
  for(const [id,q] of Object.entries(e.displacements)){const v=s.frame.results.nodeResults[id].displacement;check(v[2],q,1e-7,'disp',label+' '+id);near(v[0],0,1e-7,label);near(v[1],0,1e-7,label);}
  quantities.steps++;
 }
 const lawReseat=input.laws.some((_,j)=>reseated(r.history.map(s=>s.lawChecks[j].branch)));
 const contactReseat=input.settings.contacts.some(c=>reseated(r.history.map(s=>s.frame.results.contact.records.find(x=>x.id===c.id).mode)));
 if(lawReseat||contactReseat)quantities.separationReseatHistories++;
 if(contactReseat)quantities.surroundingSeparationReseatHistories++;
 if(deep)quantities.deepReverseSeparationHistories++;
 quantities.histories++;
});
test('C22 counts and signed maxima: 30 histories, at least ten real separation/reseat paths',()=>{
 assert.equal(quantities.histories,30);assert.ok(quantities.separationReseatHistories>=10,JSON.stringify(quantities));assert.ok(quantities.surroundingSeparationReseatHistories>=5);assert.ok(quantities.deepReverseSeparationHistories>=4);
 console.log('C22_QUANTITATIVE '+JSON.stringify(quantities));
});
test('C22 critical rollback: coupled contact rejected reseat preserves exactly accepted plastic energy history',async()=>{
 const c=cyclicC22Cases.find(q=>q.id==='coupled-ideal-gap-2'),input=c22Fixture(c,2);
 // Eight real assembled steps, including yielded, open and reversed states,
 // fit two tangent iterations; the coupled reseat takes three.
 input.loadFactors=[0,4,3.9,2.5,1,0,-2,0,3];const p=await run(input);
 assert.equal(p.status,'REFERENCE_REJECTED',p.reason);assert.equal(p.acceptedSteps,8);assert.match(p.reason,/budget exhausted/);
 const prefix={...input,loadFactors:input.loadFactors.slice(0,p.acceptedSteps),iterationLimit:32},accepted=await run(prefix);
 assert.equal(accepted.status,'REFERENCE_CALCULATED',accepted.reason);assert.deepEqual(p.history,accepted.history);
});
test('C22 general equal slopes and zero postyield tangent remain honest; no inferred CII basis',async()=>{
 const i=c22Fixture(cyclicC22Cases[0]);i.laws[0].k2NPerMm=i.laws[0].k1NPerMm;
 const r=await run(i);assert.equal(r.status,'REFERENCE_CALCULATED',r.reason);
 for(const s of r.history){const a=s.lawChecks[0];assert.equal(a.branch,'LINEAR_EQUAL_SLOPES');near(a.plasticDisplacementMm,0,1e-12,'plastic');near(a.dissipationNmm,0,1e-12,'diss');near(a.reactionN,-i.laws[0].k1NPerMm*a.qMm,1e-8,'reaction');}
 i.laws[0].k2NPerMm=0;assert.equal((await run(i)).acceptedSteps,0);
 i.laws[0].k2NPerMm=100;i.laws[0].cyclicBasis='INFERRED_CII';assert.equal((await run(i)).acceptedSteps,0);
});
test('C22 general: identical input matches result hash; surrounding gap and original model unchanged',async()=>{
 const i=c22Fixture(cyclicC22Cases.find(c=>c.id==='coupled-ideal-gap-1')),before=structuredClone(i),a=await run(i),b=await run(i);
 assert.equal(a.status,'REFERENCE_CALCULATED',a.reason);assert.equal(a.resultSha256,b.resultSha256);assert.deepEqual(i,before);
});
