import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {Worker} from 'node:worker_threads';
import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';
import {compileExplicitRigidMassSnapshot,runNativeRigidMassWorker} from '../src/3d-analysis/run/ptsNativeRigidMass.js';
import {runPcdSolver,PCD_UPSTREAM} from '../src/core/pcd/pcdApi.js';
const {controls}=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-shared-tee-mass/oracle.json'));
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,b)=>a.map(x=>x*b),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],zero=[0,0,0],near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),a+' != '+b);
function analytical(request){
 const g=request.geometry,s=request.settings,points=Object.fromEntries(g.nodes.map(n=>[n.id,[n.x,n.y,n.z]])),lengths=g.segments.map(m=>Math.hypot(...sub(points[m.endNodeId],points[m.startNodeId]))),L=lengths.reduce((a,b)=>a+b,0),arm={};
 for(const [i,m] of g.segments.entries()){
  const p=m.meta,l=lengths[i],dry=p.massKg*l/L,fluid=p.fluidVolumeMm3*(s.fluidDensityOverrideKgM3??p.fluidDensityKgM3)*1e-9,ins=Math.PI/4*((p.insulationOdMm+2*p.insulationMm)**2-p.insulationOdMm**2)*l*p.insulationDensityKgM3*1e-9,total=dry+fluid+ins,center=mul(add(points[m.startNodeId],points[m.endNodeId]),.5),f=mul(s.accelerationMmS2,total/1000);
  arm[m.id]={dry,fluid,ins,total,center,f};
 }
 const all=Object.values(arm),sum=k=>all.reduce((a,b)=>a+b[k],0),force=all.map(a=>a.f).reduce(add,zero),moment=all.map(a=>cross(a.center,a.f)).reduce(add,zero),total=sum('total'),center=mul(all.map(a=>mul(a.center,a.total)).reduce(add,zero),1/total);
 for(const m of g.segments){
  const subtree=m.id==='T1'?all:[arm[m.id]],a=arm[m.id];a.force=subtree.map(a=>a.f).reduce(add,zero);a.moment=subtree.map(a=>cross(sub(a.center,points[m.startNodeId]),a.f)).reduce(add,zero);
 }
 return {total,dry:sum('dry'),fluid:sum('fluid'),ins:sum('ins'),center,force,moment,arm};
}
test('7 exact source shared TEE controls: 700 signed values against original ISO Draw and independent per-arm gravity wrench',async()=>{
 let checks=0;
 for(const {id,request,expected:e} of controls){
  const r=await runInWorker('native-explicit-rigid-mass',request,{workerFactory:worker}),f=r.frame.results,m=f.massProperties,row=m.rows[0],a=analytical(request);
  assert.deepEqual(r.engine,PCD_UPSTREAM);assert.equal(r.engineeringQualified,false);assert.equal(r.adapter,'SA_EXPLICIT_RIGID_SHARED_OWNER_MASS/v1');assert.equal(r.status,'CALCULATED');assert.equal(m.rows.length,1);assert.equal(row.count,1);assert.equal(m.complete,true);
  assert.deepEqual({id:row.id,count:row.count,memberIds:row.memberIds,issues:row.inputIssues,unavailableDry:row.unavailableDry,unavailableFluid:row.unavailableFluid,unavailableInsulation:row.unavailableInsulation},e.owners[0]);near(m.deltaKg,0);
  const cmp=(x,y,z)=>{near(x,y);near(x,z);checks++;},vec=(x,y,z)=>x.forEach((v,i)=>cmp(v,y[i],z[i]));
  cmp(m.knownMassKg,e.totalKg,a.total);cmp(row.knownDryKg,e.dryKg,a.dry);cmp(row.fluidKg,e.fluidKg,a.fluid);cmp(row.insulationKg,e.insKg,a.ins);vec(row.centerMm,e.center,a.center);vec(m.gravityForceN,e.force,a.force);vec(m.gravityMomentOriginNmm,e.moment,a.moment);
  for(const [sid,x] of Object.entries(f.rigidResults)){
   const b=a.arm[sid],q=e.rigids[sid],mass=x.mass;assert.equal(mass.generatedRigidArm,false);assert.equal(r.basis.find(y=>y.id===sid).sharedOwnerBasis,'EXPLICIT_NONOVERLAPPING_ARM_VOLUMES_AND_INSULATION');
   cmp(mass.steelKg,q.dry,b.dry);cmp(mass.fluidKg,q.fluid,b.fluid);cmp(mass.insKg,q.ins,b.ins);cmp(mass.totalKg,q.total,b.total);vec(mass.centerMm,q.center,b.center);vec(x.forceAtRootN,q.force,b.force);vec(x.momentAtRootNmm,q.moment,b.moment);
  }
  for(const [nid,n] of Object.entries(f.nodeResults)){vec(n.reaction,e.nodes[nid].reaction,nid==='A'?[...a.force,...a.moment].map(x=>-x):[0,0,0,0,0,0]);vec(n.displacement,e.nodes[nid].displacement,[0,0,0,0,0,0]);}
 }
 assert.equal(checks,700);
});
test('shared TEE correction adds actual insulation once, leaves original source and default unchanged',async()=>{
 const req=controls[0].request,copy=structuredClone(req),ordinary=runPcdSolver('spatial-frame-3d',{geometry:req.geometry,settings:req.settings});
 near(ordinary.results.massProperties.knownMassKg,46.8);const r=await runNativeRigidMassWorker(req);near(r.frame.results.massProperties.knownMassKg,47.894845039776044);assert.deepEqual(req,copy);
});
test('shared owner malformed or ambiguous allocation refuses instead of counting copied volume or dry masses',()=>{
 const q=controls[0].request;
 const invalid=[
  x=>x.sharedOwnerReviews=[],x=>x.sharedOwnerReviews[0].totalFluidVolumeMm3+=1,x=>x.sharedOwnerReviews[0].arms[1].fluidVolumeMm3+=1,x=>x.sharedOwnerReviews[0].arms[1].memberId='T1',
  x=>x.geometry.segments[1].meta.fluidVolumeMm3=null,x=>x.geometry.segments[1].meta.fluidMassKg=2,x=>x.geometry.segments[1].meta.teePortRole='EP1',x=>x.geometry.segments[1].meta.massKg=43,
  x=>x.geometry.segments[1].meta.massScope='CHILD',x=>x.geometry.segments[1].meta.sourceStartNodeId='A',x=>x.geometry.segments[1].meta.massCenterFraction=.3,x=>x.geometry.segments[1].meta.sourceSegmentId='other',
  x=>x.geometry.nodes.find(n=>n.id==='D').x=201,x=>x.geometry.segments[1].meta.insulationOdMm=null,
  x=>x.geometry.segments[1].meta.physicalLengthMm=123,x=>x.sharedOwnerReviews[0].basis='UNREVIEWED',
  x=>x.sharedOwnerReviews.push(structuredClone(x.sharedOwnerReviews[0]))
 ];
 for(const edit of invalid){const bad=structuredClone(q);edit(bad);assert.throws(()=>compileExplicitRigidMassSnapshot(bad.geometry,bad.settings,bad.sharedOwnerReviews));}
});
