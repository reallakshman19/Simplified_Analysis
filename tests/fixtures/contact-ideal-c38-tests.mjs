import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {cases}=JSON.parse(readFileSync(new URL('./contact-ideal-c38-sealed.json',import.meta.url),'utf8'));
const clone=structuredClone,cert='CERTIFIED_AFFINE_COLLINEAR_CONTACT_PATH';
const near=(a,b,atol,rtol,label)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(atol,Math.abs(b)*rtol),label+': '+a+' vs '+b);
const force=(a,b,label)=>near(a,b,1e-5,1e-8,label),disp=(a,b,label)=>near(a,b,1e-7,1e-8,label),work=(a,b,label)=>near(a,b,5e-5,1e-5,label);
function replay(run,k,input=clone(cases[k].input)){
 const {expected,ids,nodes,g,settlement,invKn}=cases[k],before=JSON.stringify(input),r=run(input);
 assert.equal(r.status,'CALCULATED',k+': '+r.warnings.join('; '));
 assert.equal(JSON.stringify(input),before);assert.equal(r.results.steps.length,expected.length);
 let physicalEvents=0,certifiedLegs=0,deltaMax=0,repeat=false;
 for(const [i,s] of r.results.steps.entries()){
  const e=expected[i],f=s.frame.results,l=k+' '+s.id;
  assert.equal(s.status,'CALCULATED');assert.equal(f.contact.converged,true);assert.equal(s.id,e.id);
  work(s.totalDissipationNmm,e.totalWork,l+' total plastic work');work(s.incrementDissipationNmm,e.incrementalWork,l+' incremental plastic work');
  assert.ok(s.incrementDissipationNmm>=-1e-8);
  deltaMax=Math.max(deltaMax,Math.abs(s.totalDissipationNmm-e.totalWork));
  if(i===9){work(s.incrementDissipationNmm,0,l+' zero plastic work on repeated base load');if(JSON.stringify(input.steps[i].settings)===JSON.stringify(input.steps[i-1].settings))assert.equal(s.equilibriumBasis,'UNCHANGED_ACCEPTED_EQUILIBRIUM');repeat=true;}
  if(i&&s.equilibriumBasis!=='UNCHANGED_ACCEPTED_EQUILIBRIUM'){
   const p=s.contactEventReceipt;
   assert.equal(p?.coverage,cert,l+' exact contact law proof');assert.equal(p.workBasis,'PIECEWISE_AFFINE_COULOMB_PLASTIC_WORK');
   assert.ok(p.probeCalls<=p.budget);assert.equal(p.segments[0].from,0);assert.equal(p.segments.at(-1).to,1);certifiedLegs++;
  }
  for(const [j,id] of ids.entries()){
   const q=f.contact.records.find(x=>x.id===id),u=f.nodeResults[nodes[j]].displacement,t=s.transitions.find(x=>x.id===id);
   force(q.normalReactionN,e.forceZ[j],l+' normal');force(q.frictionGlobalN[0],e.forceX[j],l+' signed friction');
   disp(u[0],e.ux[j],l+' axial displacement');disp(u[2],e.uz[j],l+' normal displacement');disp(q.plasticReferenceMm[0],e.ref[j],l+' reference');
   work(t.incrementalDissipationNmm,e.work[j]-(i?expected[i-1].work[j]:0),l+' per-contact work');
   const clearance=u[2]+g[j]-settlement[j];assert.ok(q.normalReactionN>=-1e-8);
   if(q.active)disp(clearance+q.normalReactionN*invKn[j],0,l+' closed-face normal law');
   else {assert.ok(clearance>=-1e-7);force(q.normalReactionN,0,l+' open force');}
   assert.ok(Math.hypot(...q.frictionGlobalN)<=q.frictionLimitN+1e-5);
  }
  const w=f.equilibriumWrench;for(let i=0;i<3;i++){
   near(w.forceResidualN[i],0,Math.max(1e-5,w.forceScaleN[i]*1e-8),0,l+' force wrench');
   near(w.momentResidualNmm[i],0,Math.max(.01,w.momentScaleNmm[i]*1e-8),0,l+' moment wrench');
  }
  for(const event of e.normalEvents.filter(e=>i&&e.fraction>1e-9&&e.fraction<1-1e-9)){
   const result=s.contactEventReceipt.events.find(e=>e.id===event.contact&&e.kind===event.kind&&Math.abs(e.fraction-event.fraction)<=1e-7);
   assert.ok(result,l+' event '+event.contact);
   const frame=s.contactEventReceipt.acceptedEventFrames.find(q=>q.fraction===result.fraction)?.frame;
   assert.equal(frame?.status,'CALCULATED');assert.equal(frame.results.contact.converged,true);
   const row=frame.results.contact.records.find(q=>q.id===event.contact);
   near(row.normalReactionN,0,1e-6,0,l+' event normal');near(row.clearanceMm,0,1e-7,0,l+' event clearance');
   physicalEvents++;
  }
 }
 assert.ok(repeat);work(r.results.totalDissipationNmm,expected.at(-1).totalWork,k+' final work');
 return {r,physicalEvents,certifiedLegs,deltaMax,checkpoints:expected.length};
}
export function c38Tests(app,run){
 for(const group of ['IDEAL','MIXED'])test(app+' C38 '+group+' exact signed plastic path and physical unilateral normal boundaries',()=>{
  let histories=0,physicalEvents=0,certifiedLegs=0,maxWorkError=0,checkpoints=0;
  for(const k of Object.keys(cases).filter(k=>k.startsWith(group))){
   const v=replay(run,k);histories++;physicalEvents+=v.physicalEvents;certifiedLegs+=v.certifiedLegs;
   maxWorkError=Math.max(maxWorkError,v.deltaMax);checkpoints+=v.checkpoints;
  }
  assert.equal(histories,10);assert.equal(checkpoints,110);assert.equal(physicalEvents,group==='IDEAL'?96:120);assert.equal(certifiedLegs,group==='IDEAL'?96:100);
  console.log('C38_QUANTITATIVE '+app+' '+JSON.stringify({group,histories,checkpoints,physicalEvents,certifiedLegs,maxWorkError}));
 });
 test(app+' C38 sparse/dense invariance and rejected step rollback',()=>{
  const k='MIXED-05',input=clone(cases[k].input);input.baseSettings.linearSolver='sparse';
  replay(run,k,input);
  const bad=clone(cases[k].input);bad.steps[1].settings.contacts=clone(bad.baseSettings.contacts);bad.steps[1].settings.contacts[0].normal=[0,1,0];
  const r=run(bad);assert.equal(r.results.lastConvergedStep,'step-0');assert.ok(!r.results.steps.some(x=>x.id==='step-2'));work(r.results.totalDissipationNmm,0,'rejected work rollback');
 });
}
