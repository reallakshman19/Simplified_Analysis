import test from 'node:test';
import assert from 'node:assert/strict';
import {c36Cases,c36Input,c36Reference} from './contact-scale-c36-analytical.mjs';
const cases=c36Cases().map(c=>({c,input:c36Input(c),oracle:c36Reference(c)}));
const cert='CERTIFIED_AFFINE_COLLINEAR_CONTACT_PATH';
const near=(actual,expected,tolerance,message)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=tolerance,message+': '+actual+' versus '+expected+' ('+tolerance+')');
const total=x=>x.reduce((s,v)=>s+v,0);
const tolN=1e-5,tolU=1e-7,tolW=(v)=>Math.max(5e-5,Math.abs(v)*1e-5);
function stateCheck(c,actual,e,message,max){
 for(let j=0;j<c.n;j++){
  const a=actual.contact.records.find(x=>x.id==='bearing-'+j),u=actual.nodeResults['B'+(j+1)].displacement;
  near(a.normalReactionN,e.r[j],tolN,message+' normal');
  near(a.frictionGlobalN[0],e.f[j],tolN,message+' friction x');
  near(a.frictionGlobalN[1],0,tolN,message+' friction y');
  near(a.frictionGlobalN[2],0,tolN,message+' friction z');
  near(u[0],(e.ux??e.u)[j],tolU,message+' axial displacement');
  near(u[2],e.uz[j],tolU,message+' vertical displacement');
  assert.ok(a.normalReactionN>=-1e-6&&Math.hypot(...a.frictionGlobalN)<=c.mu[j]*a.normalReactionN+tolN,message+' unilateral Coulomb cap');
  if(c.mu[j]>0){const p=a.active?a.plasticReferenceMm[0]:u[0];near(p,e.p[j],tolU,message+' plastic reference');max.reference=Math.max(max.reference,Math.abs(p-e.p[j]));}
  max.force=Math.max(max.force,Math.abs(a.normalReactionN-e.r[j]),Math.abs(a.frictionGlobalN[0]-e.f[j]));
  max.displacement=Math.max(max.displacement,Math.abs(u[0]-(e.ux??e.u)[j]),Math.abs(u[2]-e.uz[j]));
 }
 if('rx' in e){
  near(actual.nodeResults.A.reaction[0],e.rx,tolN,message+' anchor axial');
  near(actual.nodeResults.A.reaction[2],e.rz,tolN,message+' anchor vertical');
  near(actual.nodeResults.A.reaction[4],e.my,.01,message+' anchor moment');
  max.moment=Math.max(max.moment,Math.abs(actual.nodeResults.A.reaction[4]-e.my));
 }
 const g=actual.globalEquilibrium;
 if(g?.length===6){for(let k=0;k<6;k++)near(g[k],0,k<3?tolN:.01,message+' global balance '+k);}
}
function receiptCheck(receipt,n,label){
 assert.equal(receipt?.coverage,cert,label);assert.equal(receipt.workBasis,'PIECEWISE_AFFINE_COULOMB_PLASTIC_WORK');
 assert.ok(receipt.probeCalls<=receipt.budget,'proof exceeded authored force-column and witness budget');
 assert.equal(receipt.scalableBranchProof?.method,'MONOTONE_BLOCK_VI_CONTRACTION');
 assert.equal(receipt.scalableBranchProof.enumeratedCartesianProduct,false);
 assert.ok(receipt.scalableBranchProof.couplingBound<1);
 assert.ok(receipt.scalableBranchProof.branchEvaluations<=receipt.segments.length*(8*n+8),label+' bounded active-set effort');
 assert.equal(receipt.segments[0].from,0);assert.equal(receipt.segments.at(-1).to,1);
 for(const [i,s] of receipt.segments.entries()){
  assert.ok(s.to>s.from);if(i)assert.equal(s.from,receipt.segments[i-1].to);
  for(const d of s.contacts){
   const [v1,v2]=d.frictionN,[p1,p2]=d.plasticReferenceAlongMm,slip=d.branch.startsWith('SLIP');
   const w=slip?-.5*(v1+v2)*(p2-p1):0;
   assert.ok(d.plasticWorkNmm>=0);near(d.plasticWorkNmm,Math.max(0,w),1e-8,label+' per-segment exact dissipation');
   if(slip)assert.ok((d.branch==='SLIP_POSITIVE'?1:-1)*(p2-p1)<=1e-9,label+' traction opposes plastic slip');
  }
 }
}
function compareRun(a,b,label,ids=a.results.steps.map(s=>s.id)){
 assert.equal(a.status,'CALCULATED');assert.equal(b.status,'CALCULATED');
 for(const id of ids){
  const s=a.results.steps.find(s=>s.id===id),t=b.results.steps.find(s=>s.id===id);
  near(t.totalDissipationNmm,s.totalDissipationNmm,5e-5,label+' work '+id);
  for(const q of s.transitions){
   const r=t.transitions.find(d=>d.id===q.id);assert.ok(r);
   near(r.normalReactionN,q.normalReactionN,tolN,label+' signed normal '+id);
   q.frictionGlobalN.forEach((v,k)=>near(r.frictionGlobalN[k],v,tolN,label+' signed friction'));
   q.displacementMm.forEach((v,k)=>near(r.displacementMm[k],v,tolU,label+' displacement'));
  }
 }
}
export function c36Tests(app,run){
 const cache=new Map(),result=x=>{if(!cache.has(x.c.id))cache.set(x.c.id,run(structuredClone(x.input)));return cache.get(x.c.id);},label=app+' C36';
 test(label+' K1 twenty scalable coupled four-to-eight bearing histories, signed wrench and exact work',()=>{
  const max={force:0,displacement:0,reference:0,moment:0,work:0,probes:0,evaluations:0};let checkpoints=0,legs=0,normalEvents=0;
  for(const x of cases){
   const {c,input,oracle}=x,r=result(x);assert.equal(r.status,'CALCULATED',r.warnings.join('; '));assert.equal(r.results.steps.length,oracle.rows.length);
   for(const [i,s] of r.results.steps.entries()){
    const e=oracle.rows[i],expected=total(e.work),message=c.id+' '+s.id;
    assert.equal(s.status,'CALCULATED');stateCheck(c,s.frame.results,e,message,max);checkpoints++;
    near(s.totalDissipationNmm,expected,tolW(expected),message+' cumulative work');
    max.work=Math.max(max.work,Math.abs(s.totalDissipationNmm-expected));
    for(const t of s.transitions){
     const j=Number(t.id.split('-')[1]),w=e.work[j]-(i?oracle.rows[i-1].work[j]:0);
     near(t.incrementalDissipationNmm,w,tolW(w),message+' contact work');assert.ok(t.incrementalDissipationNmm>=0);
    }
    if(i&&s.equilibriumBasis!=='UNCHANGED_ACCEPTED_EQUILIBRIUM'){
     const receipt=s.contactEventReceipt;receiptCheck(receipt,c.n,message);legs++;normalEvents+=receipt.events.length;
     max.probes=Math.max(max.probes,receipt.probeCalls);max.evaluations=Math.max(max.evaluations,receipt.scalableBranchProof.branchEvaluations);
    }
   }
  }
  console.log('C36_QUANTITATIVE '+app+' '+JSON.stringify({histories:cases.length,checkpoints,legs,normalEvents,...max}));
  assert.equal(cases.length,20);assert.equal(checkpoints,180);assert.equal(legs,140);assert.ok(normalEvents>=200);
 });
 test(label+' K2 exact simultaneous/hidden normal boundaries with actual accepted equilibrium frames',()=>{
  let matched=0,simultaneous=0,maxFraction=0;
  const max={force:0,displacement:0,reference:0,moment:0};
  for(const x of cases){
   const {c,oracle}=x;let simultaneousHistory=false;
   for(const [i,s] of result(x).results.steps.entries()){
    const e=oracle.rows[i],expected=e.events.filter(v=>v.kind!=='TANGENT'),q=s.contactEventReceipt,actual=q?.events??[],seen=new Set();
    assert.equal(actual.length,expected.length,c.id+' event count '+s.id);
    for(const a of actual){
     const j=expected.findIndex((v,j)=>!seen.has(j)&&a.kind===v.kind&&a.id==='bearing-'+v.contact&&Math.abs(a.fraction-v.t)<=1e-7);
     assert.ok(j>=0,c.id+' unmatched normal event '+JSON.stringify(a));seen.add(j);matched++;
     const v=expected[j];maxFraction=Math.max(maxFraction,Math.abs(a.fraction-v.t));
     near(a.normalReactionN,0,tolN,'actual event normal');near(a.clearanceMm,0,tolU,'actual event gap');near(Math.hypot(...a.frictionGlobalN),0,tolN,'actual event friction');
     const f=q.acceptedEventFrames.find(f=>f.fraction===a.fraction&&f.eventIds.includes(a.id));assert.equal(f?.frame?.status,'CALCULATED');
     assert.equal(f.frame.results.contact.converged,true);
     const witness=e.witness.find(w=>Math.abs(w.t-v.t)<=1e-7)??(v.t===0?oracle.rows[i-1]:null);
     assert.ok(witness,c.id+' independent boundary state missing');stateCheck(c,f.frame.results,witness,c.id+' event '+a.id,max);
    }
    if(expected.some((v,j)=>expected.some((w,k)=>k!==j&&Math.abs(v.t-w.t)<=1e-9)))simultaneousHistory=true;
   }
   if(simultaneousHistory)simultaneous++;
  }
  console.log('C36_BOUNDARIES '+app+' '+JSON.stringify({matched,simultaneous,maxFraction,...max}));
  assert.ok(simultaneous>=4);assert.ok(matched>=200);
 });
 test(label+' K3 reversal/reseat and all exact internal tangential cap events',()=>{
  let histories=0,tangentEvents=0;
  for(const x of cases){
   const modes=new Map(),normals=new Map(),{c,oracle}=x;
   for(const [i,s] of result(x).results.steps.entries()){
    const q=s.contactEventReceipt;if(!q)continue;
    for(const seg of q.segments)for(const d of seg.contacts){if(!modes.has(d.id))modes.set(d.id,new Set());modes.get(d.id).add(d.branch);}
    for(const a of q.events){if(!normals.has(a.id))normals.set(a.id,[]);normals.get(a.id).push(a.kind);}
    for(const e of oracle.rows[i].events.filter(e=>e.kind==='TANGENT')){
     assert.ok(q.tangentialEvents.some(a=>Math.abs(a.fraction-e.t)<=1e-7),c.id+' unmatched internal tangent breakpoint '+e.t);tangentEvents++;
    }
    for(const a of q.tangentialEvents)assert.equal(a.contactConverged,true);
   }
   if([...modes.values()].some(m=>m.has('SLIP_POSITIVE')&&m.has('SLIP_NEGATIVE'))&&[...normals.values()].some(m=>m.filter(v=>v==='SEAT').length>=2&&m.includes('LIFT_OFF')))histories++;
  }
  console.log('C36_REVERSALS '+app+' '+JSON.stringify({histories,tangentEvents}));assert.ok(histories>=10);assert.ok(tangentEvents>=100);
 });
 test(label+' K4 contact-order permutation does not change physical state or result',()=>{
  const x=cases[18],input=structuredClone(x.input);input.baseSettings.contacts.reverse();
  const p=run(input);compareRun(result(x),p,label+' permutation');
  assert.ok(p.results.steps.filter(s=>s.contactEventReceipt?.coverage===cert).length===7);
 });
 test(label+' K5 dense/sparse and physically identical authored mid-leg subdivision',()=>{
  // Four contacts for the dense/sparse route (which can differ only in
  // matrix numerics), eight for explicit finer authored steps.
  const x=cases[0],sparse=structuredClone(x.input);sparse.baseSettings.linearSolver='sparse';
  compareRun(result(x),run(sparse),label+' sparse');
  const y=cases[8],fine=structuredClone(y.input);
  fine.steps=y.input.steps.flatMap((s,i)=>i?[{id:'mid-'+i,settings:{nodeLoadTerms:s.settings.nodeLoadTerms.map((l,j)=>({...l,value:(l.value+y.input.steps[i-1].settings.nodeLoadTerms[j].value)/2}))}},s]:[s]);
  compareRun(result(y),run(fine),label+' equivalent subdivision');
 });
 test(label+' K6 ineligible many-contact cross coupling is never falsely certified',()=>{
  const input=structuredClone(cases[0].input);
  // Inclined planar beam couples normal/tangent forces; the conservative
  // contraction certificate need not hold. Keep fallback visible without
  // rejecting the underlying calculated equilibrium.
  input.geometry.nodes.forEach(n=>{n.z=n.x*.5;});
  const r=run(input);assert.ok(['CALCULATED','PARTIAL'].includes(r.status));
  assert.ok(r.results.steps.length>1);
  assert.ok(r.results.steps.every(s=>!s.contactEventReceipt?.scalableBranchProof));
  assert.match(r.warnings.join('; '),/not established|approximation|not certified|estimate/);
 });
 test(label+' G1 deterministic replay, unchanged accepted equilibrium, no input mutation',()=>{
  const x=structuredClone(cases[0].input),before=structuredClone(x),a=run(x),b=run(structuredClone(x));assert.deepEqual(a,b);assert.deepEqual(x,before);
  assert.equal(a.results.steps.at(-1).equilibriumBasis,'UNCHANGED_ACCEPTED_EQUILIBRIUM');assert.equal(a.results.steps.at(-1).incrementDissipationNmm,0);
 });
 test(label+' G2 smaller authored probe budget and changed contact rollback preserve existing policy',()=>{
  const x=cases[0],input=structuredClone(x.input);input.baseSettings.contactMaxIterations=25;
  const r=run(input);assert.ok(r.results.steps.every(s=>!s.contactEventReceipt?.scalableBranchProof));assert.match(r.warnings.join('; '),/approximation|not certified|estimate|unresolved/);
  const bad=structuredClone(x.input);bad.steps[3].settings.contacts=structuredClone(bad.baseSettings.contacts);bad.steps[3].settings.contacts[0].normal=[0,1,0];
  const p=run(bad),a=result(x);assert.equal(p.results.lastConvergedStep,'step-2');assert.deepEqual(p.results.steps.slice(0,3),a.results.steps.slice(0,3));near(p.results.totalDissipationNmm,a.results.steps[2].totalDissipationNmm,1e-8,'accepted prefix work');
 });
}
