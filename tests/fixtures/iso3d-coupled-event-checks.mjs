/** Cross-application engineering falsifiers, using an independent analytical
 * compliance and branch enumeration oracle rather than peer solver results. */
import assert from 'node:assert/strict';
import {coupledOracle} from './iso3d-coupled-event.mjs';
const maxError=(a,b)=>{
 assert.equal(a.length,b.length);assert.ok(a.every(Number.isFinite)&&b.every(Number.isFinite));
 return Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
};
const mode=q=>q.status==='CONTACT_OPEN'?'OPEN':q.status==='SLIDING'?'SLIP':q.status;
export function checkCoupledEvent(c,{spec,result,scheduleReceipt:s,supports,rootForceN,rootMomentNmm,massKg,warnings=[]}){
 const oracle=coupledOracle(c,{steps:65536}),coarse=coupledOracle(c,{steps:32768}),
   convergenceN=Math.max(...oracle.support.map((q,i)=>maxError(q.reactionN,coarse.support[i].reactionN)));
 assert.ok(convergenceN<=.002,'independent oracle refinement mismatch: '+convergenceN);
 const accepted=result.caseHistory.filter(x=>x.accepted),byFraction=new Map(accepted.map((x,i)=>[x.fraction,i]));
 assert.equal(s.status,'APPLIED',warnings.join(';'));assert.equal(s.audit.status,'ACCEPTED_NATIVE_INTERIOR_REPLAY');
 assert.ok(s.probes<=s.maxProbeCalls&&s.audit.insertedFractions.length>0);
 assert.deepEqual(s.acceptedFractions,accepted.map(h=>h.fraction));assert.deepEqual(spec.referenceCase.loadFractions,s.acceptedFractions);
 assert.ok(accepted.length<=256&&accepted.at(-1).fraction===1);
 assert.ok(accepted.every(h=>h.residual<=1e-6&&h.exactContacts.length===c.contacts.length&&h.exactContacts.every(q=>
  q.normalClosureResidualM<=1.001e-10&&q.coulombResidualN<=1.001e-6&&q.slipOppositionResidualN<=1.001e-6&&
  (q.status!=='OPEN'||Math.abs(q.normalForceN)<=1e-6&&Math.hypot(...q.frictionN)<=1e-6)&&q.normalForceN>=-1e-6)));
 assert.ok(result.caseResults[0].equilibrium.forceRelative<=1e-6&&result.caseResults[0].equilibrium.momentRelative<=1e-6);
 // No provisional midpoint may appear as an accepted bracket. Actual adjacent
 // history records and the physical support identity determine every event.
 for(const e of s.events){
  const i=byFraction.get(e.toFraction);
  assert.ok(i!==undefined&&e.bracketWidth<=s.fractionTolerance);
  assert.equal(e.fromFraction,i===0?0:accepted[i-1].fraction);
  for(const x of e.observed){
   const target=accepted[i].exactContacts.find(q=>q.supportIndex===x.supportIndex);
   const prior=accepted[i-1]?.exactContacts.find(q=>q.supportIndex===x.supportIndex);
   assert.equal(target.status,x.to);
   assert.equal(prior?.status??(spec.supports[x.supportIndex].gapM>0?'OPEN':undefined),x.from);
  }
 }
 // Independent normal closure/reopening fractions allow oracle mesh size and
 // native dimensioned closure tolerance; not a claim of continuous friction
 // phase authority at zero normal load.
 let maxEventFractionError=0,closureChecks=0;
 for(const x of oracle.transitions.filter(q=>q.from!==q.to&&(q.from==='OPEN'||q.to==='OPEN')&&q.fraction>1e-4)){
  const found=s.events.filter(e=>e.observed.some(v=>spec.supports[v.supportIndex].nodeIndex===x.node&&
    (v.from==='OPEN')===(x.from==='OPEN')&&(v.to==='OPEN')===(x.to==='OPEN')));
  assert.ok(found.length,'missing independently observed normal event '+JSON.stringify(x));
  const n=Math.min(...found.map(e=>Math.abs((e.fromFraction+e.toFraction)/2-x.fraction)));
  assert.ok(n<=.00005,'normal event fraction error '+n);maxEventFractionError=Math.max(maxEventFractionError,n);closureChecks++;
 }
 assert.ok(closureChecks>=1);
 if(c.hanger)assert.ok(oracle.transitions.some(q=>q.to==='OPEN'&&q.from!=='OPEN'),'authored W+H must include actual reopening');
 if(c.id==='WH-hidden-horizontal'){
  const hidden=s.audit.sameEndpointWitnesses.find(q=>spec.supports[q.supportIndex].nodeIndex===2&&q.originalEndpointMode==='OPEN');
  assert.ok(hidden&&hidden.fromFraction===0&&hidden.toFraction===.125&&hidden.acceptedInteriorModes.some(q=>q.status==='STICK'),'actual accepted OPEN-STICK-OPEN within coarse interval required');
  const end=accepted[byFraction.get(hidden.toFraction)];
  assert.equal(end.exactContacts.find(q=>q.supportIndex===hidden.supportIndex).status,'OPEN');
 }
 assert.equal(supports.length,oracle.support.length);
 const errors=oracle.support.map(q=>{
  const actual=supports.find(v=>v.node===q.node);assert.ok(actual,'missing support node'+q.node);
  const forceErrorN=maxError(actual.reactionN,q.reactionN),displacementErrorMm=maxError(actual.displacementMm,q.displacementMm);
  assert.ok(forceErrorN<=.05&&displacementErrorMm<=.0001,JSON.stringify({node:q.node,forceErrorN,displacementErrorMm,actual,expected:q}));
  assert.equal(mode(actual),q.branch);
  return {node:q.node,expectedReactionN:q.reactionN,actualReactionN:actual.reactionN,forceErrorN,displacementErrorMm,branch:q.branch};
 });
 const rootForceErrorN=maxError(rootForceN,oracle.rootForceN),rootMomentErrorNmm=maxError(rootMomentNmm,oracle.rootMomentNmm);
 assert.ok(rootForceErrorN<=.05&&rootMomentErrorNmm<=50);assert.ok(Math.abs(massKg-oracle.massKg)<=1e-7);
 return {case:c.id,scope:c.hanger?'W+H':'W',status:s.status,probes:s.probes,acceptedSteps:accepted.length,
  auditSpacing:s.audit.maxSampleInterval,brackets:s.events.length,closureChecks,maxEventFractionError,convergenceN,
  sameEndpointWitnesses:s.audit.sameEndpointWitnesses,errors,rootForceErrorN,rootMomentErrorNmm};
}
