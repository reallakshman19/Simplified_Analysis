import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {Worker} from 'node:worker_threads';
import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';import {runPcdSolver,PCD_UPSTREAM} from '../src/core/pcd/pcdApi.js';
import {prepareNativeRigidNamedCases} from '../src/3d-analysis/run/ptsNativeRigidNamedCases.js';
import {compileReviewedRigidCaseSeries} from '../src/3d-analysis/run/ptsNativeRigidMass.js';
const {request,expected}=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-rigid-named-cases/oracle.json','utf8'));
const near=(a,b,t=1e-7)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(t,1e-7*Math.abs(b)),a+' != '+b);
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
test('actual source registry case-dependent valve dry/fluid/insulation mass and signed named case/range values through independent native worker',async()=>{
 const req=structuredClone(request),r=await runInWorker('native-explicit-rigid-named-cases',req,{workerFactory:worker});assert.deepEqual(req,request);assert.deepEqual(r.engine,PCD_UPSTREAM);assert.equal(r.engineeringQualified,false);assert.equal(r.status,'CALCULATED_CASE_SNAPSHOTS_SIGNED_RANGES_ONLY');
 let checks=0;
 for(const [id,e] of Object.entries(expected)){const c=r.cases[id];assert.equal(c.frameStatus,e.frameStatus);assert.equal(c.caseStatus,e.caseStatus);near(c.knownMassKg,e.knownMassKg);checks++;
  const b=c.bodies.V;for(const k of ['dryKg','fluidKg','insulationKg','totalKg']){near(b[k],e.body[k]);checks++;}
  for(const k of ['centerMm','forceAtRootN','momentAtRootNmm'])b[k].forEach((v,i)=>{near(v,e.body[k][i],k==='momentAtRootNmm'?.01:1e-5);checks++;});
  const t=id==='OPE2'||id==='SUS2'?40:20,p=id==='OPE2'||id==='SUS2'?140:100,rho=id==='HYD'?1000:id==='OPE2'||id==='SUS2'?950:800;
  near(b.fluidKg,4e6*rho*1e-9);near(b.insulationKg,Math.PI*t*(320+t)*400*p*1e-9);near(b.totalKg,45+b.fluidKg+b.insulationKg);assert.deepEqual(b.centerMm,[1140,35,10]);
  for(const [nid,n] of Object.entries(e.nodes))for(const k of ['reaction','displacement'])c.nodes[nid][k].forEach((v,i)=>{near(v,n[k][i],k==='reaction'?(i<3?1e-5:.01):1e-7);checks++;});
  for(const [mid,m] of Object.entries(e.members))c.members[mid].forEach((v,i)=>{near(v,m[i],i%6<3?1e-5:.01);checks++;});
  for(const row of e.ownerMass){const rr=c.ownerMass.find(x=>x.id===row.id);for(const k of ['knownDryKg','fluidKg','insulationKg','knownMassKg']){near(rr[k],row[k]);checks++;}}
 }
 const diff=(a,b)=>b.map((v,i)=>v-a[i]);let ranges=0;
 for(const rr of request.ranges){const a=expected[rr.from],b=expected[rr.to],x=r.ranges[rr.id];assert.equal(x.status,'SIGNED_ENDPOINT_DIFFERENCES_ONLY');assert.equal(x.codeRatio,null);
  for(const [id,m] of Object.entries(a.members))diff(m,b.members[id]).forEach((v,i)=>{near(x.members[id][i],v,i%6<3?1e-5:.01);ranges++;});
  for(const [id,n] of Object.entries(a.nodes))for(const k of ['reaction','displacement'])diff(n[k],b.nodes[id][k]).forEach((v,i)=>{near(x.nodes[id][k][i],v,k==='reaction'?(i<3?1e-5:.01):1e-8);ranges++;});
  for(const k of ['forceAtRootN','momentAtRootNmm'])diff(a.body[k],b.body[k]).forEach((v,i)=>{near(x.bodies.V[k][i],v,k==='momentAtRootNmm'?.01:1e-5);ranges++;});
 }
 assert.equal(checks,490);assert.equal(ranges,234);
});
test('reproduces original fixed-insulation native case-series miss without changing kernel or tolerance',()=>{
 const base=compileReviewedRigidCaseSeries(request.geometry,[]),raw=runPcdSolver('piping-load-cases',{...request,geometry:base.geometry});const got=raw.results.cases.OPE2.frame.results.rigidResults.V.mass;
 near(got.insKg,expected.SUS.body.insulationKg);assert.ok(Math.abs(got.insKg-expected.OPE2.body.insulationKg)>1);
});
test('rejects unreviewed case geometry/body/COG/overrides and range authority',()=>{
 for(const edit of [r=>r.geometry.segments[1].meta.fluidVolumeMm3=null,r=>r.geometry.segments[1].meta.insulationOdMm=0,r=>r.geometry.segments[1].meta.massCenterFraction=2,r=>r.geometry.segments[1].meta.computedArmMass={},r=>r.geometry.nodes[1].meta={contacts:[{}]},r=>r.cases[2].settings.memberCaseOverrides.V.massKg=900,r=>r.cases[2].settings.memberCaseOverrides.V.insulationMm=-1,r=>r.cases[2].settings.nodeOverrides.D.restraint={z:true},r=>r.ranges[0].from='HYD',r=>r.baseSettings.contactWarmStart=true,r=>r.geometry.nodes[3].y=100]){
  const x=structuredClone(request);edit(x);assert.throws(()=>prepareNativeRigidNamedCases(x));
 }
});

test('actual original authored UXML through live Sketcher handoff, native worker and exact source replay',async()=>{
 const {prepareSourceImport}=await import('../src/core/geometry/adapters/prepareSourceImport.js'),{useSketchStore}=await import('../src/sketcher/SketcherStore.js'),{useAnalysisStore}=await import('../src/3d-analysis/AnalysisStore.js'),{pushSketchToCalc}=await import('../src/sketcher/adapters/pushSketchToCalc.js'),{lastBackgroundRun,lastCodeStressRun}=await import('../src/3d-analysis/store/runAnalysis.js'),{authoredMechanicsHolds}=await import('../src/3d-analysis/store/authoredMechanicsHold.js'),{preparePtsNativeRigidRoute,runPtsNativeRigidRoute}=await import('../src/3d-analysis/run/ptsNativeRigidRouteHost.js');
 const raw=fs.readFileSync('tests/fixtures/uxml/pts-rigid-named-cases/source-project.uxml','utf8'),ref=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-rigid-named-cases/source-oracle.json','utf8')),options={confirmed:true};
 assert.ok(useSketchStore.getState().applySourceImport(prepareSourceImport('uxml',raw)));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();const s=useAnalysisStore.getState(),p=preparePtsNativeRigidRoute(s,options);assert.equal(p.status,'READY',p.message);
 const r=await runPtsNativeRigidRoute({readState:useAnalysisStore.getState,options,workerFactory:worker});assert.equal(r.status,'CALCULATED_CASE_SNAPSHOTS_SIGNED_RANGES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,ref.sourceSha256);let count=0,rangeCount=0;
 for(const [id,e] of Object.entries(ref.expected)){const c=r.result.cases[id];assert.equal(c.caseStatus,e.caseStatus);assert.equal(c.frameStatus,e.frameStatus);near(c.knownMassKg,e.knownMassKg);count++;
  for(const k of ['dryKg','fluidKg','insulationKg','totalKg']){near(c.bodies.S2[k],e.body[k]);count++;}
  for(const k of ['centerMm','forceAtRootN','momentAtRootNmm'])c.bodies.S2[k].forEach((v,i)=>{near(v,e.body[k][i],k==='momentAtRootNmm'?.01:1e-5);count++;});
  for(const [nid,n] of Object.entries(e.nodes))for(const k of ['reaction','displacement'])c.nodes[nid][k].forEach((v,i)=>{near(v,n[k][i],k==='reaction'?(i<3?1e-5:.01):1e-7);count++;});
  for(const [mid,m] of Object.entries(e.members))c.members[mid].forEach((v,i)=>{near(v,m[i],i%6<3?1e-5:.01);count++;});
  for(const row of e.ownerMass){const rr=c.ownerMass.find(x=>x.id===row.id);for(const k of ['knownDryKg','fluidKg','insulationKg','knownMassKg']){near(rr[k],row[k]);count++;}}
 }
 for(const rr of p.request.ranges){const a=ref.expected[rr.from],b=ref.expected[rr.to],x=r.result.ranges[rr.id];for(const [mid,m] of Object.entries(b.members))m.forEach((v,i)=>{near(x.members[mid][i],v-a.members[mid][i],i%6<3?1e-5:.01);rangeCount++;});for(const [nid,n] of Object.entries(b.nodes))for(const k of ['reaction','displacement'])n[k].forEach((v,i)=>{near(x.nodes[nid][k][i],v-a.nodes[nid][k][i],k==='reaction'?(i<3?1e-5:.01):1e-8);rangeCount++;});for(const k of ['forceAtRootN','momentAtRootNmm'])b.body[k].forEach((v,i)=>{near(x.bodies.S2[k][i],v-a.body[k][i],k==='momentAtRootNmm'?.01:1e-5);rangeCount++;});assert.equal(x.codeRatio,null);}
 assert.equal(count,490);assert.equal(rangeCount,234);
 assert.equal(preparePtsNativeRigidRoute({...s,segments:s.segments.map(v=>v.id==='S2'?{...v,componentWeight_kg:90}:v)},options).status,'NOT_QUALIFIED');
 const bad=await runPtsNativeRigidRoute({readState:()=>s,options,run:async()=>({inputSha256:'bad'})});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
});
