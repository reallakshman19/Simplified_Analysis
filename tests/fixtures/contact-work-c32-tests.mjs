import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {c27Cases,c27Input,c27Reference} from './contact-work-c32-analytical.mjs';
const {inputs,scalar}=JSON.parse(readFileSync(new URL('./contact-work-c32-sealed.json',import.meta.url),'utf8'));
const near=(a,b,t,label)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,label+': '+a+' vs '+b+' tol '+t);
const sum=a=>a.reduce((s,v)=>s+v,0),tolWork=1e-8;
const cert='CERTIFIED_AFFINE_COLLINEAR_CONTACT_PATH';
function receiptCheck(s){
 const r=s.contactEventReceipt;
 assert.equal(r.coverage,cert);assert.equal(r.workBasis,'PIECEWISE_AFFINE_COULOMB_PLASTIC_WORK');assert.ok(r.probeCalls<=r.budget);
 assert.equal(r.segments[0].from,0);assert.equal(r.segments.at(-1).to,1);
 const work=new Map(),modes=new Map();
 for(const [i,seg] of r.segments.entries()){
  if(i)assert.equal(seg.from,r.segments[i-1].to);
  assert.ok(seg.to>seg.from);
  for(const q of seg.contacts){
   assert.ok(q.plasticWorkNmm>=0);
   const slip=q.branch.startsWith('SLIP');
   const [a,b]=q.frictionN,[p,z]=q.plasticReferenceAlongMm;
   near(q.plasticWorkNmm,slip?Math.max(0,-.5*(a+b)*(z-p)):0,tolWork,'continuous integral');
   if(slip)assert.ok((q.branch==='SLIP_POSITIVE'?1:-1)*(z-p)<=1e-9,'plastic slip opposes support friction');
   work.set(q.id,(work.get(q.id)??0)+q.plasticWorkNmm);
   if(!modes.has(q.id))modes.set(q.id,new Set());modes.get(q.id).add(q.branch);
  }
 }
 for(const q of s.transitions)near(q.incrementalDissipationNmm,work.get(q.id),tolWork,'transition work');
 for(const e of r.tangentialEvents){
  assert.equal(e.equilibriumStatus,'CALCULATED');assert.equal(e.contactConverged,true);
  assert.ok(e.fraction>=0&&e.fraction<1);assert.notEqual(e.from,e.to);
  assert.ok(e.normalReactionN>=-1e-8);
 }
 return modes;
}
function scalarCheck(run,name){
 const input=structuredClone(inputs[name]),r=run(input);
 assert.equal(r.status,'CALCULATED',r.warnings.join('; '));
 for(const [i,s] of r.results.steps.entries()){
  const expected=name==='multi'?scalar.multiA.rows[i].D+scalar.multiB.rows[i].D:scalar[name].rows[i].D;
  near(s.totalDissipationNmm,expected,tolWork,name+' prefix work '+s.id);
  if(i&&s.equilibriumBasis!=='UNCHANGED_ACCEPTED_EQUILIBRIUM')receiptCheck(s);
 }
 return r;
}
export function c32Tests(app,run){
 const label=app+' C32';
 test(label+' K1 independent coupled work, contact allocation and exact mixed/reversal events',()=>{
  let histories=0,legs=0,events=0,reversals=0,maxPrefixError=0,maxContactError=0,maxProbes=0,workEvents=0;
  for(const c of c27Cases()){
   const input=c27Input(c),r=run(input),o=c27Reference(c),modes=new Map();
   assert.equal(r.status,'CALCULATED',r.warnings.join('; '));assert.equal(r.results.steps.length,o.history.length);
   for(const [i,s] of r.results.steps.entries()){
    const e=o.history[i],expected=sum(e.work);
    maxPrefixError=Math.max(maxPrefixError,Math.abs(s.totalDissipationNmm-expected));
    near(s.totalDissipationNmm,expected,tolWork,c.id+' prefix '+i);
    for(const [j,q] of s.transitions.entries()){
     const expected=e.work[j]-(i?o.history[i-1].work[j]:0);
     maxContactError=Math.max(maxContactError,Math.abs(q.incrementalDissipationNmm-expected));
     near(q.incrementalDissipationNmm,expected,tolWork,c.id+' contact '+j);
    }
    if(!i)continue;
    const r=s.contactEventReceipt,branch=receiptCheck(s);
    for(const [id,m] of branch){if(!modes.has(id))modes.set(id,new Set());for(const v of m)modes.get(id).add(v);}
    maxProbes=Math.max(maxProbes,r.probeCalls);legs++;events+=r.events.length;workEvents+=r.tangentialEvents.length;
    for(const v of e.events.filter(x=>x.kind==='TANGENT_BRANCH'))assert.ok(r.tangentialEvents.some(x=>Math.abs(x.fraction-v.t)<1e-7),c.id+' tangent branch fraction '+v.t);
   }
   if([...modes.values()].some(m=>m.has('SLIP_NEGATIVE')&&m.has('SLIP_POSITIVE')))reversals++;
   histories++;
  }
  console.log('C32_QUANTITATIVE '+app+' '+JSON.stringify({histories,legs,events,workEvents,reversals,maxPrefixError,maxContactError,maxProbes}));
  assert.equal(histories,20);assert.equal(legs,200);assert.equal(events,240);assert.ok(reversals>=10);assert.ok(workEvents>=20);
 });
 test(label+' K2 sealed reverse slip then separation carries nonzero plastic work',()=>{
  const r=scalarCheck(run,'reverse'),s=r.results.steps[2];
  near(r.results.totalDissipationNmm,.9988209574088303,tolWork,'sealed reversal total');
  assert.equal(s.frame.results.contact.records[0].mode,'OPEN');
  const onset=s.contactEventReceipt.tangentialEvents.find(e=>e.to.startsWith('SLIP'));
  near(onset.fraction,scalar.reverse.events.find(e=>e.kind==='SLIP_ONSET').fraction,1e-9,'hidden tangential slip onset');
  assert.ok(s.incrementDissipationNmm>0);
 });
 test(label+' K3 sealed constant-bearing slip reverses through stick, exact total and repeat',()=>{
  const r=scalarCheck(run,'slide'),event=r.results.steps[2].contactEventReceipt.tangentialEvents;
  assert.ok(event.some(e=>e.from==='SLIP_NEGATIVE'&&e.to==='STICK'&&e.fraction===0));
  assert.ok(event.some(e=>e.from==='STICK'&&e.to==='SLIP_POSITIVE'&&e.fraction>0&&e.fraction<1));
  near(r.results.totalDissipationNmm,763.6325653514673,tolWork,'sealed slide total');
  assert.equal(r.results.steps.at(-1).incrementDissipationNmm,0);
 });
 test(label+' K4 frozen simultaneous mixed contacts and exact work after prior rollback defect',()=>{
  const r=scalarCheck(run,'multi');
  near(r.results.totalDissipationNmm,31.57667666102279,tolWork,'sealed mixed total');
  const actual=r.results.steps[3].frame.results.contact.records.find(x=>x.id==='shoe');
  near(actual.frictionGlobalN[0],scalar.multiA.rows[3].fr,1e-5,'signed force');
 });
 test(label+' K5 physically identical mid-leg subdivision and dense/sparse work invariant',()=>{
  const c=c27Cases()[0],input=c27Input(c),fine=structuredClone(input);fine.steps=[];
  for(const [i,step] of input.steps.entries()){
   if(i){const a=input.steps[i-1].settings.accelerationMmS2,b=step.settings.accelerationMmS2;fine.steps.push({id:'mid-'+i,settings:{accelerationMmS2:a.map((v,j)=>(v+b[j])/2)}});}
   fine.steps.push(step);
  }
  const a=run(input),b=run(fine),sparse=run({...input,baseSettings:{...input.baseSettings,linearSolver:'sparse'}});
  assert.equal(a.status,'CALCULATED');assert.equal(b.status,'CALCULATED');assert.equal(sparse.status,'CALCULATED');
  for(const s of a.results.steps){
   near(b.results.steps.find(q=>q.id===s.id).totalDissipationNmm,s.totalDissipationNmm,tolWork,'subdivision invariance');
   near(sparse.results.steps.find(q=>q.id===s.id).totalDissipationNmm,s.totalDissipationNmm,tolWork,'dense-sparse invariance');
  }
 });
 test(label+' K6 actual noncollinear load reversal is not falsely certified',()=>{
  const input=structuredClone(inputs.slide);input.steps[2].settings.accelerationMmS2[1]=700000;
  // A second independent tangent direction and nonzero prior X friction
  // invalidate a scalar collinear branch proof.
  const r=run(input);assert.equal(r.status,'CALCULATED',r.warnings.join('; '));
  const q=r.results.steps[2].contactEventReceipt;
  assert.notEqual(q?.coverage,cert);assert.ok(!q?.workBasis);
  assert.match(r.warnings.join('; '),/approximation|not certified|estimate/);
 });
 test(label+' G1 repeat determinism, original input immutability and zero false work',()=>{
  const x=structuredClone(inputs.reverse),before=structuredClone(x),a=run(x),b=run(structuredClone(x));
  assert.deepEqual(a,b);assert.deepEqual(x,before);assert.equal(a.results.steps.at(-1).incrementDissipationNmm,0);
  scalarCheck(run,'coarse');scalarCheck(run,'explicit');
 });
 test(label+' G2 failed changed-contact normal preserves accepted exact work and frames',()=>{
  const x=structuredClone(inputs.reverse),a=run(x);
  x.steps[3].settings.contacts=structuredClone(x.baseSettings.contacts);x.steps[3].settings.contacts[0].normal=[0,1,0];
  const bad=run(x);assert.equal(bad.results.lastConvergedStep,'s2');
  assert.deepEqual(bad.results.steps.slice(0,3),a.results.steps.slice(0,3));
  near(bad.results.totalDissipationNmm,a.results.steps[2].totalDissipationNmm,tolWork,'rollback work');
  assert.ok(!bad.results.steps[3].contactEventReceipt?.segments);
 });
}
