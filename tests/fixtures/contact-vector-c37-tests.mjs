import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const frozen=JSON.parse(readFileSync(new URL('./contact-vector-c37-sealed.json',import.meta.url),'utf8'));
const scope='REFINED_VECTOR_COULOMB_FIXED_BEARING';
const norm=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const near=(a,b,abs,rel,label)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(abs,rel*Math.abs(b)),label+': '+a+' vs '+b);
const signed=(a,b,abs,rel,label)=>{assert.equal(a.length,b.length,label+' component count');a.forEach((v,i)=>near(v,b[i],abs,rel,label+' '+i));};
const subdivisions=(input,n)=>{
 const fine=structuredClone(input);fine.steps=[];
 for(let i=0;i<input.steps.length;i++){
  const s=input.steps[i],p=input.steps[i-1];
  if(p)for(let k=1;k<n;k++)fine.steps.push({id:'mid-'+i+'-'+k,settings:{...s.settings,accelerationMmS2:s.settings.accelerationMmS2.map((v,j)=>p.settings.accelerationMmS2[j]+(v-p.settings.accelerationMmS2[j])*k/n)}});
  fine.steps.push(structuredClone(s));
 }
 return fine;
};
function receipt(s,mu){
 const r=s.contactEventReceipt;
 assert.equal(r.coverage,scope);assert.equal(r.workEstimateBasis,'REFINEMENT_CONTROLLED_INCREMENTAL_VECTOR_COULOMB');
 assert.ok(!r.workBasis,'no scalar-exact basis label');assert.equal(r.scope,'NUMERICAL_ESTIMATE_NOT_EXACT; SINGLE_FINITE_CONTINUOUS_BEARING_DECOUPLED_AFFINE_NORMAL');
 assert.equal(r.events.length,0);assert.equal(r.acceptedEventFrames.length,0);assert.ok(r.normalReactionBoundsN[0]>0);
 assert.ok(r.probeCalls<=r.budget);assert.ok(r.integrationLevels.length>=3);assert.ok(r.refinementComparisons.length>=2);
 for(let i=1;i<r.integrationLevels.length;i++)assert.equal(r.integrationLevels[i].subdivisions,2*r.integrationLevels[i-1].subdivisions);
 assert.ok(r.refinementComparisons.at(-1).scaledMax<=1);assert.ok(r.refinementComparisons.at(-2).scaledMax<=2);
 assert.deepEqual(r.verifiedEquilibria.map(q=>q.fraction),[.5,1]);
 for(const q of r.verifiedEquilibria){
  assert.equal(q.status,'CALCULATED');assert.equal(q.contactConverged,true);
  assert.ok(q.normalReactionN>0);assert.ok(norm(q.frictionGlobalN)<=mu*q.normalReactionN+1e-7);
  assert.ok(['STICK','SLIP'].includes(q.pathEndpointMode));assert.ok(['STICK','SLIP'].includes(q.requestedEquilibriumMode));
 }
 const q=s.frame.results.contact.records[0],end=r.verifiedEquilibria[1];
 signed(end.frictionGlobalN,q.frictionGlobalN,1e-9,0,'requested witness');signed(end.plasticReferenceMm,q.plasticReferenceMm,1e-10,0,'requested plastic reference');
 near(r.plasticWorkNmm,s.incrementDissipationNmm,1e-10,1e-12,'nonnegative work receipt');
 assert.ok(s.incrementDissipationNmm>=0);
 return r;
}
function checkHistory(r,expected,label){
 assert.equal(r.status,'CALCULATED',r.warnings.join('; '));
 assert.equal(r.results.steps.length,expected.length);
 for(const [i,s] of r.results.steps.entries()){
  const e=expected[i],f=s.frame.results,q=f.contact.records[0];
  near(q.normalReactionN,e.normalReactionN,1e-6,1e-9,label+' normal');
  signed(q.frictionGlobalN,e.frictionGlobalN,1e-5,.005,label+' signed tangent');
  signed(f.nodeResults.B.displacement.slice(0,3),e.displacementMm,1e-7,.005,label+' signed displacement');
  signed(q.plasticReferenceMm,e.plasticReferenceMm,1e-7,.005,label+' carried reference');
  signed(f.nodeResults.A.reaction,e.anchorReaction,.01,.005,label+' independent wrench');
  near(s.totalDissipationNmm,e.totalWorkNmm,1e-5,.005,label+' work prefix');
  near(s.incrementDissipationNmm,e.incrementalWorkNmm,1e-5,.005,label+' work increment');
  assert.ok(s.incrementDissipationNmm>=0);
 }
}
export function c37Tests(route,run){
 const label=route+' C37';
 // Cache only actual complete runs within this test module; no mocked route.
 let baseRuns;
 const cases=()=>baseRuns??=frozen.cases.map((c,i)=>({c,oracle:frozen.references[i].fine.result,r:run(structuredClone(c.input))}));
 test(label+' K1 12 independently referenced genuine two-axis vector paths: signed force, displacement, plastic reference, wrench and work',()=>{
  let maxForce=0,maxRelForce=0,maxWork=0,maxRelWork=0,trajectories=0,steps=0;
  for(const {c,oracle,r} of cases()){
   checkHistory(r,oracle,c.id);trajectories++;
   for(const [i,s] of r.results.steps.entries()){
    steps++;const q=s.frame.results.contact.records[0],e=oracle[i];
    for(const [j,v] of q.frictionGlobalN.entries()){const d=Math.abs(v-e.frictionGlobalN[j]);maxForce=Math.max(maxForce,d);maxRelForce=Math.max(maxRelForce,d/Math.max(1,Math.abs(e.frictionGlobalN[j])));}
    const w=Math.abs(s.totalDissipationNmm-e.totalWorkNmm);maxWork=Math.max(maxWork,w);maxRelWork=Math.max(maxRelWork,w/Math.max(1,e.totalWorkNmm));
   }
  }
  assert.equal(trajectories,12);assert.equal(steps,108);
  console.log('C37_SIGNED '+route+' '+JSON.stringify({trajectories,steps,maxForce,maxRelForce,maxWork,maxRelWork}));
 });
 test(label+' K2 physical fixed-bearing span and adaptive numerical refinement, two actual equilibrium witnesses',()=>{
  let legs=0,witnesses=0,maxProbes=0,maxSubdivisions=0,rotatingSlipSubsteps=0;
  for(const {c,r} of cases()){
   for(const s of r.results.steps.slice(1)){
    const d=receipt(s,c.mu);legs++;witnesses+=d.verifiedEquilibria.length;
    maxProbes=Math.max(maxProbes,d.probeCalls);maxSubdivisions=Math.max(maxSubdivisions,d.subdivisions);
    rotatingSlipSubsteps+=d.rotatingSlipSubsteps;
   }
  }
  assert.equal(legs,96);assert.equal(witnesses,192);assert.ok(rotatingSlipSubsteps>100);
  console.log('C37_PROOF '+route+' '+JSON.stringify({legs,witnesses,maxProbes,maxSubdivisions,rotatingSlipSubsteps}));
 });
 test(label+' K3 mirror reversal changes signed traction direction and preserves cumulative work',()=>{
  for(let i=0;i<12;i+=2){
   const a=cases()[i].r,b=cases()[i+1].r;
   let reversals=0,rotation=0;
   for(let j=1;j<a.results.steps.length;j++){
    const p=a.results.steps[j-1].frame.results.contact.records[0].frictionGlobalN,
       x=a.results.steps[j].frame.results.contact.records[0].frictionGlobalN,
       y=b.results.steps[j].frame.results.contact.records[0].frictionGlobalN;
    signed([-x[0],x[1],x[2]],y,1e-6,1e-8,'mirror force');
    near(a.results.steps[j].totalDissipationNmm,b.results.steps[j].totalDissipationNmm,1e-6,1e-8,'mirror work');
    if(dot(p,x)<0)reversals++;
    if(Math.abs(p[0]*x[1]-p[1]*x[0])>1)rotation++;
   }
   assert.ok(reversals>=3);assert.ok(rotation>=6);
  }
 });
 test(label+' K4 user-authored two/four leg refinements and dense/sparse actual equilibrium agree with sealed reference',()=>{
  const {c,oracle,r}=cases()[0];
  for(const n of [2,4]){
   const t=run(subdivisions(c.input,n));assert.equal(t.status,'CALCULATED',t.warnings.join('; '));
   const selected=t.results.steps.filter(s=>s.id.startsWith('step-'));
   checkHistory({...t,results:{...t.results,steps:selected.map((s,i)=>({...s,incrementDissipationNmm:s.totalDissipationNmm-(i?selected[i-1].totalDissipationNmm:0)}))}},oracle,'authored refinement '+n);
   for(let i=0;i<selected.length;i++)near(selected[i].totalDissipationNmm,r.results.steps[i].totalDissipationNmm,1e-5,.005,'subdivision work invariance');
  }
  const sparse=structuredClone(c.input);sparse.baseSettings.linearSolver='sparse';
  checkHistory(run(sparse),oracle,'sparse actual');
 });
 test(label+' K5 coordinate rotation of anisotropic compliance: genuine off-diagonal tangent stiffness and vector work invariance',()=>{
  const {c,oracle}=cases()[2],input=structuredClone(c.input),a=.47,cos=Math.cos(a),sin=Math.sin(a);
  const rotate=v=>[cos*v[0]-sin*v[1],sin*v[0]+cos*v[1],v[2]];
  const n=input.geometry.nodes[1],[x,y,z]=rotate([n.x,n.y,n.z]);Object.assign(n,{x,y,z});
  for(const s of input.steps)s.settings.accelerationMmS2=rotate(s.settings.accelerationMmS2);
  const result=run(input);
  const rotated=oracle.map(q=>({...q,frictionGlobalN:rotate(q.frictionGlobalN),displacementMm:rotate(q.displacementMm),plasticReferenceMm:rotate(q.plasticReferenceMm),
   anchorReaction:[...rotate(q.anchorReaction.slice(0,3)),...rotate(q.anchorReaction.slice(3,6))]}));
  checkHistory(result,rotated,'rotated reference');
  const d=result.results.steps[2].contactEventReceipt;
  assert.equal(d.coverage,scope);assert.ok(Math.abs(d.tangentComplianceMmPerN[0][1])>1e-6);
 });
 test(label+' K6 unsupported coupled-normal and opening paths retain explicit approximation, not falsely certified vector',()=>{
  const {c}=cases()[0],slope=structuredClone(c.input);slope.geometry.nodes[1].z=240;
  const b=run(slope);
  assert.notEqual(b.results.steps[1]?.contactEventReceipt?.coverage,scope);assert.match(b.warnings.join('; '),/fallback|estimate|not certified|approximation/);
  const input=structuredClone(c.input),last=input.steps.at(-1);last.settings.accelerationMmS2[2]=30000;
  const r=run(input);assert.equal(r.status,'CALCULATED',r.warnings.join('; '));assert.equal(r.results.steps.at(-1).frame.results.contact.records[0].active,false);
  assert.notEqual(r.results.steps.at(-1).contactEventReceipt?.coverage,scope);assert.ok(r.results.steps.at(-1).incrementDissipationNmm>=0);
 });
 test(label+' G1 deterministic repeated actual history, immutability, unchanged load has zero extra work',()=>{
  const {c,r}=cases()[0],input=structuredClone(c.input),before=structuredClone(input);
  assert.deepEqual(run(input),r);assert.deepEqual(input,before);
  input.steps.push({...structuredClone(input.steps.at(-1)),id:'repeat'});
  const d=run(input);assert.equal(d.status,'CALCULATED');assert.equal(d.results.steps.at(-1).incrementDissipationNmm,0);
  near(d.results.totalDissipationNmm,r.results.totalDissipationNmm,1e-8,0,'repeat total');
 });
 test(label+' G2 failed identity and too-small probe budget retain accepted prefix / no vector certificate',()=>{
  const {c,r}=cases()[0],input=structuredClone(c.input);input.steps[3].settings.contacts=structuredClone(input.baseSettings.contacts);
  input.steps[3].settings.contacts[0].normal=[0,1,0];
  const f=run(input);assert.equal(f.results.lastConvergedStep,'step-2');assert.deepEqual(f.results.steps.slice(0,3),r.results.steps.slice(0,3));
  near(f.results.totalDissipationNmm,r.results.steps[2].totalDissipationNmm,1e-8,0,'failed prefix work');
  const limited=structuredClone(c.input);limited.baseSettings.contactMaxIterations=10;limited.steps=limited.steps.slice(0,2);
  const q=run(limited);
  assert.notEqual(q.results.steps[1]?.contactEventReceipt?.coverage,scope);
  assert.ok(q.warnings.some(w=>/budget|fallback|estimate|approximation|not certified/.test(w)));
 });
}
