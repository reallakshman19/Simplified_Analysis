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

test('actual retained source rigid root annulus and signed global hotspot match original AUTO recovery in all five cases; forged, stale and missing evidence fail closed',async()=>{
 const {prepareSourceImport}=await import('../src/core/geometry/adapters/prepareSourceImport.js'),{useSketchStore}=await import('../src/sketcher/SketcherStore.js'),{useAnalysisStore}=await import('../src/3d-analysis/AnalysisStore.js'),{pushSketchToCalc}=await import('../src/sketcher/adapters/pushSketchToCalc.js'),{lastBackgroundRun,lastCodeStressRun}=await import('../src/3d-analysis/store/runAnalysis.js'),{preparePtsNativeRigidRoute,runPtsNativeRigidRoute}=await import('../src/3d-analysis/run/ptsNativeRigidRouteHost.js');
 const raw=fs.readFileSync('tests/fixtures/uxml/pts-rigid-named-cases/source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-rigid-named-cases/root-oracle.json','utf8'));
 assert.ok(useSketchStore.getState().applySourceImport(prepareSourceImport('uxml',raw)));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
 const readState=useAnalysisStore.getState;let checks=0;
 for(const [id,e] of Object.entries(oracle.cases)){
  const options={confirmed:true,rootReview:e.review},p=preparePtsNativeRigidRoute(readState(),options);assert.equal(p.status,'READY',p.message);
  const r=await runPtsNativeRigidRoute({readState,options,workerFactory:worker});assert.equal(r.status,'CALCULATED_CASE_SNAPSHOTS_SIGNED_RANGES_ONLY',r.message);
  const c=r.result.cases[id],x=c.rootScreen;assert.equal(x.status,'PARTIAL_REFERENCE_SCREEN');assert.equal(x.engineeringQualified,false);assert.equal(r.receipt.sourceSha256,oracle.sourceSha256);assert.match(r.receipt.rootReviewSha256,/^[0-9a-f]{64}$/);assert.equal(c.rootWitness.pressure.internalMPa,e.pressure.internalMPa);
  for(const k of ['axialN','torsionNmm','bendingNmm','transverseN','transverseShearMPa','stressMPa','ratio']){near(x[k],e.expected.root[k],1e-5);checks++;}
  for(let j=0;j<4;j++)for(const k of ['axialMPa','hoopMPa','radialMPa','torsionMPa','vonMisesMPa']){near(x.fibers[j][k],e.expected.root.result.fibers[j][k],1e-5);checks++;}
  for(const k of ['stressMPa','ratio']){near(x.hotspots[0][k],e.expected.hotspots[0][k],1e-5);checks++;}
  for(const k of ['xx','yy','zz','xy','yz','zx']){near(x.hotspots[0].tensor[k],e.expected.hotspots[0].tensor[k],1e-5);checks++;}
  assert.equal(x.hotspots[0].status,'EXCEEDS_REFERENCE');assert.equal(Object.values(r.result.cases).filter(c=>c.rootScreen).length,1);
 }
 assert.equal(checks,175);
 const review=oracle.cases.OPE1.review;
 for(const edit of [q=>q.section.effectiveWallMm=q.section.odMm/2,q=>q.section.source='',q=>delete q.hotspots[0].coefficients.xx.Fx,q=>q.memberId='S1',q=>q.section.normalFactor=.9,q=>q.hotspots[0].allowableMPa=0]){const q=structuredClone(review);edit(q);assert.equal(preparePtsNativeRigidRoute(readState(),{confirmed:true,rootReview:q}).status,'NOT_QUALIFIED');}
 const wrong={...review,sourceSha256:'0'.repeat(64)};assert.equal((await runPtsNativeRigidRoute({readState,options:{confirmed:true,rootReview:wrong},workerFactory:worker})).status,'NOT_QUALIFIED');
 const options={confirmed:true,rootReview:review};const forged=await runPtsNativeRigidRoute({readState,options,run:async (name,input)=>{const r=await runInWorker(name,input,{workerFactory:worker});r.cases.OPE1.rootScreen.stressMPa=0;return r;}});assert.equal(forged.status,'NOT_QUALIFIED');
 const stale=await runPtsNativeRigidRoute({readState,options,run:async(name,input)=>{const r=await runInWorker(name,input,{workerFactory:worker});useAnalysisStore.setState({analysisRevision:readState().analysisRevision+1});return r;}});assert.equal(stale.status,'STALE');
 assert.equal(readState().overallResult,null);
});

test('independent rotated annulus axial/torsion/bending/transverse mechanics and signed pressure influence cancellation',async()=>{
 const {recoverReviewedRigidRoot,tensorKeys,loadKeys}=await import('../src/3d-analysis/run/ptsNativeRigidRootReview.js');
 const coefficients=Object.fromEntries(tensorKeys.map(t=>[t,Object.fromEntries(loadKeys.map(k=>[k,0]))]));coefficients.xx.Fy=2;coefficients.xx.internalMPa=-100;
 const review={sourceSha256:'a'.repeat(64),caseId:'OPE1',memberId:'V',section:{odMm:100,effectiveWallMm:10,normalFactor:1,torsionFactor:1,source:'Independent analytic control'},hotspots:[{name:'Cancellation',source:'Explicit control',allowableMPa:100,coefficients}]};
 const w={basis:'RIGID_SUBTREE_RESULTANT_AT_START',startPointMm:[10,20,30],endPointMm:[10,120,30],forceAtRootN:[300,50,400],momentAtRootNmm:[4000,-3000,0],pressure:{internalMPa:1,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'}},r=recoverReviewedRigidRoot(review,w);
 near(r.axialN,50);near(r.torsionNmm,-3000);near(r.bendingNmm,4000);near(r.transverseN,500);near(r.transverseShearMPa,500*(2500+2000+1600)/(3*Math.PI*(50**4-40**4)/4));near(r.hotspots[0].stressMPa,0);assert.equal(r.ratio,null);assert.equal(r.referenceStatus,'NO_REFERENCE_LIMIT');
});

test('actual offset COG and separately authored centered COG rigid local solid from native frame agree with source AUTO original kernel; mesh HOLD and scope retained',async()=>{
 const {prepareSourceImport}=await import('../src/core/geometry/adapters/prepareSourceImport.js'),{useSketchStore}=await import('../src/sketcher/SketcherStore.js'),{useAnalysisStore}=await import('../src/3d-analysis/AnalysisStore.js'),{pushSketchToCalc}=await import('../src/sketcher/adapters/pushSketchToCalc.js'),{lastBackgroundRun,lastCodeStressRun}=await import('../src/3d-analysis/store/runAnalysis.js'),{preparePtsNativeRigidRoute,runPtsNativeRigidRoute}=await import('../src/3d-analysis/run/ptsNativeRigidRouteHost.js');
 const root='tests/fixtures/uxml/pts-rigid-named-cases/',oracle=JSON.parse(fs.readFileSync(root+'local-solid-oracle.json','utf8')),readState=useAnalysisStore.getState;
 for(const [name,e] of Object.entries(oracle.reference)){
  const raw=fs.readFileSync(root+(name==='centered'?'centered-source-project.uxml':'source-project.uxml'),'utf8');
  assert.ok(useSketchStore.getState().applySourceImport(prepareSourceImport('uxml',raw)));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
  const options={confirmed:true,rootReview:e.review},p=preparePtsNativeRigidRoute(readState(),options);assert.equal(p.status,'READY',p.message);
  const r=await runPtsNativeRigidRoute({readState,options,workerFactory:worker});assert.equal(r.status,'CALCULATED_CASE_SNAPSHOTS_SIGNED_RANGES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,e.review.sourceSha256);
  const c=r.result.cases[e.review.caseId],x=c.rootLocalSolid,s=x.result,o=e.expected.solid;assert.equal(x.receipt.centered,name==='centered');assert.equal(x.receipt.engineeringQualified,false);assert.equal(s.status,'PARTIAL');assert.equal(s.basis,o.basis);assert.equal(s.withinFivePct,o.withinFivePct);assert.equal(s.withinFivePct,name==='centered');assert.match(x.receipt.localInputSha256,/^[a-f0-9]{64}$/);
  for(const k of ['stressMPa','meshChangePct'])near(s[k],o[k],1e-5);near(x.referenceMPa,e.expected.stressMPa,1e-5);near(x.ratio,e.expected.ratio,1e-7);
  for(const k of ['coarse','fine','peak']){for(const f of ['stressMPa','positionMm','radiusMm'])near(s[k][f],o[k][f],1e-5);assert.equal(s[k].elements,o[k].elements);}
  for(const k of ['centerMm','force'])c.rootWitness.mass[k].forEach((v,i)=>near(v,e.expected.mass[k][i],1e-5));near(c.rootWitness.mass.totalKg,e.expected.mass.totalKg);
  for(const k of ['forceAtRootN','momentAtRootNmm'])c.rootWitness[k].forEach((v,i)=>near(v,e.expected.wrench[k][i],.01));
  if(name==='centered')for(const k of ['uniform','tangential'])near(s.fine[k].stressMPa,o.fine[k].stressMPa,1e-5);else assert.equal(s.fine.uniform,undefined);
  assert.equal(readState().overallResult,null);
  for(const edit of [q=>q.profile.solidStations[0].odMm=170,q=>q.profile.solidStations.at(-1).odMm=170,q=>q.profile.solidStations[1].effectiveWallMm=0,q=>q.profile.source='',q=>q.profile.divisions=100]){const q=structuredClone(e.review);edit(q);assert.equal(preparePtsNativeRigidRoute(readState(),{confirmed:true,rootReview:q}).status,'NOT_QUALIFIED');}
 }
 const options={confirmed:true,rootReview:oracle.reference.centered.review};
 const forged=await runPtsNativeRigidRoute({readState,options,run:async(name,input)=>{const r=await runInWorker(name,input,{workerFactory:worker});if(name==='native-pts-rigid-local-solid-screen')r.inputSha256='0'.repeat(64);return r;}});assert.equal(forged.status,'NOT_QUALIFIED');
 const stale=await runPtsNativeRigidRoute({readState,options,run:async(name,input)=>{const r=await runInWorker(name,input,{workerFactory:worker});if(name==='native-pts-rigid-local-solid-screen')useAnalysisStore.setState({analysisRevision:readState().analysisRevision+1});return r;}});assert.equal(stale.status,'STALE');
});
