/** Shared actual-WASM C21 checks; independent closed-form fixture provides all
 * signed expected quantities, accepted-state memory and equilibrium checks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {seatCases,sealedSeat,seatFixture} from './iso3d-seat-convergence.mjs';
const absError=(a,b)=>{assert.equal(a.length,b.length);assert.ok(a.every(Number.isFinite));return Math.max(...a.map((v,i)=>Math.abs(v-b[i])));};
function check(c,fixture,plan,options){
 const {expected,seat}=fixture,{result,scheduleReceipt:s,spec}=plan,r=result.caseResults[0],e=expected(1);
 const tip=r.supportReactions.find(q=>q.supportIndex===1),root=r.supportReactions.find(q=>q.supportIndex===0),rows=result.caseHistory.filter(h=>h.accepted);
 assert.equal(s.status,'APPLIED',plan.warnings.join(';'));assert.equal(s.physicalSeats.length,1);assert.equal(s.unverifiedSeats.length,0);
 const proof=s.physicalSeats[0],record=rows.find(h=>h.fraction===proof.fraction)?.exactContacts[0];
 assert.equal(proof.supportIndex,1);assert.ok(Math.abs(proof.fraction-seat)<=1e-6);assert.equal(record?.status,'OPEN');
 assert.ok(Math.abs(record.clearanceM)<=1e-15);assert.equal(record.normalForceN,0);assert.deepEqual(record.frictionN,[0,0]);
 assert.ok(absError(record.committedReferenceM,expected(seat).tangentReference)<=1e-12);
 assert.deepEqual(s.acceptedFractions,rows.map(h=>h.fraction));assert.deepEqual(spec.referenceCase.loadFractions,s.acceptedFractions);
 assert.ok(rows.every(h=>h.residual<=1e-6));assert.ok(r.equilibrium.forceRelative<=1e-6&&r.equilibrium.momentRelative<=1e-6);
 assert.ok(s.probes<=options.maxProbeCalls&&rows.length<=256);
 let historyForceErrorN=0,historyReferenceErrorM=0;
 for(const h of rows){const q=h.exactContacts[0],target=expected(h.fraction);
   assert.ok(q.normalForceN>=-1e-6);assert.ok(q.normalClosureResidualM<=1.001e-10&&q.coulombResidualN<=1.001e-6&&q.slipOppositionResidualN<=1.001e-6);
   historyForceErrorN=Math.max(historyForceErrorN,Math.abs(q.normalForceN-target.normal),absError(q.frictionN,target.friction));
   historyReferenceErrorM=Math.max(historyReferenceErrorM,absError(q.committedReferenceM,target.tangentReference));
 }
 const forceErrorN=Math.max(absError(tip.forceN,e.tipForce),absError(root.forceN,e.rootForce));
 const displacementErrorM=absError(r.nodeDofs[1].slice(0,3),e.tipU),rootMomentErrorNm=absError(root.momentNm,e.rootMoment);
 assert.ok(forceErrorN<=1e-5&&historyForceErrorN<=1e-5,JSON.stringify({forceErrorN,historyForceErrorN}));
 assert.ok(displacementErrorM<=1e-9&&rootMomentErrorNm<=1e-5&&historyReferenceErrorM<=1e-10);
 const observed=s.events.find(q=>q.observed.some(v=>v.supportIndex===1&&v.from==='OPEN'));
 assert.ok(observed&&observed.bracketWidth<=options.fractionTolerance);
 assert.equal(tip.status,'STICK');
 return {case:c.id,fractionTolerance:options.fractionTolerance,seat,verifiedPhysicalSeat:proof.fraction,
   clearanceM:proof.clearanceM,forceErrorN,historyForceErrorN,historyReferenceErrorM,displacementErrorM,rootMomentErrorNm,probes:s.probes,accepted:rows.length,
   signedActual:tip.forceN,signedExpected:e.tipForce,observed};
}
export function registerSeatConvergenceTests({solve,planEventAlignedPath}){
 for(const c of seatCases)test('C21 independent off-grid signed native history '+c.id,async()=>{
   const fixture=seatFixture(c),before=structuredClone(fixture.spec);
   for(const fractionTolerance of [1e-7,1e-9]){
     const options={fractionTolerance,maxProbeCalls:128},plan=await planEventAlignedPath(fixture.spec,solve,options);
     console.log('C21 actual native seat history',JSON.stringify(check(c,fixture,plan,options)));
   }
   assert.deepEqual(fixture.spec,before);
 });
 test('C21 sealed .463 small benchmark: force convergence despite much tighter observation tolerance',async()=>{
   const fixture=seatFixture(sealedSeat),e=fixture.expected(1);
   const exactSpec={...fixture.spec,referenceCase:{...fixture.spec.referenceCase,loadFractions:[fixture.seat,1]}};
   const exact=await solve(exactSpec),hand=exact.caseResults[0].supportReactions.find(q=>q.supportIndex===1).forceN;
   assert.ok(absError(hand,e.tipForce)<=1e-5);
   for(const fractionTolerance of [1e-7,1e-9,1e-10]){
     const options={fractionTolerance,maxProbeCalls:128},plan=await planEventAlignedPath(fixture.spec,solve,options),evidence=check(sealedSeat,fixture,plan,options);
     assert.ok(absError(evidence.signedActual,hand)<=1e-5);
     console.log('C21 exact independent .463 seat',JSON.stringify({...evidence,exactHandSplitForce:hand}));
   }
 });
 test('C21 critical negative: near-seat tiny pre-step can commit wrong tangential history in frozen vendor',async()=>{
   const f=seatFixture(sealedSeat),{spec,seat}=f;
   const exact=await solve({...spec,referenceCase:{...spec.referenceCase,loadFractions:[.375,seat,1]}});
   const biased=await solve({...spec,referenceCase:{...spec.referenceCase,loadFractions:[.375,seat-5e-10,seat,1]}});
   const physical=q=>q.caseResults[0].supportReactions.find(r=>r.supportIndex===1).forceN;
   assert.ok(absError(physical(exact),f.expected(1).tipForce)<=1e-5);
   assert.ok(absError(physical(biased),f.expected(1).tipForce)>1e-5);
   assert.equal(biased.caseHistory.find(h=>h.fraction===seat).exactContacts[0].status,'STICK');
   console.log('C21 near-seat numerical falsifier',JSON.stringify({exactForce:physical(exact),biasedForce:physical(biased)}));
 });
 test('C21 general: default untouched, rejected probe budget retains original accepted native path',async()=>{
   const {spec,expected}=seatFixture(sealedSeat),before=structuredClone(spec),bare=await solve(spec);
   const p=await planEventAlignedPath(spec,solve,{fractionTolerance:1e-9,maxProbeCalls:1});
   assert.deepEqual(spec,before);assert.equal(p.scheduleReceipt.status,'NOT_APPLIED');assert.equal(p.scheduleReceipt.physicalSeats.length,0);
   assert.deepEqual(p.result,bare);assert.deepEqual(p.scheduleReceipt.acceptedFractions,bare.caseHistory.filter(h=>h.accepted).map(h=>h.fraction));
   assert.ok(absError(bare.caseResults[0].supportReactions.find(q=>q.supportIndex===1).forceN,expected(1).tipForce)>.05);
 });
 test('C21 general: explicit prior path and its exact native history stay immutable',async()=>{
   const f=seatFixture(sealedSeat),spec={...f.spec,referenceCase:{...f.spec.referenceCase,loadFractions:[f.seat,1]}},before=structuredClone(spec),base=await solve(spec);
   const p=await planEventAlignedPath(spec,solve,{fractionTolerance:1e-9,maxProbeCalls:128});
   assert.deepEqual(spec,before);assert.deepEqual(p.spec,before);assert.deepEqual(p.result,base);assert.equal(p.scheduleReceipt.status,'NOT_APPLIED');assert.equal(p.scheduleReceipt.probes,0);
 });
}
