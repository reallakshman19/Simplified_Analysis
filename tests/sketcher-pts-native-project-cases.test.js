import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {Worker} from 'node:worker_threads';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {preparePtsNativeProjectCases,runPtsNativeProjectCases} from '../src/3d-analysis/run/ptsNativeProjectCases.js';import {runNativeGuideWorker} from '../src/3d-analysis/run/ptsNativeGuideCases.js';
const base='tests/fixtures/uxml/pts-sample-loop/',raw=fs.readFileSync(base+'native-project.uxml','utf8'),ref=JSON.parse(fs.readFileSync(base+'source-oracle.json','utf8')),options={confirmed:true};
const near=(a,b,abs)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(abs,1e-7*Math.abs(b)),a+' != '+b);
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
async function setup(text=raw){assert.ok(useSketchStore.getState().applySourceImport(prepareSourceImport('uxml',text)));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();return useAnalysisStore.getState();}
test('actual lossless Sample Loop import through native Calc worker: 216 signed original-node values, known mass and unknown load custody match source',async()=>{
 const state=await setup(),p=preparePtsNativeProjectCases(state,options);assert.equal(p.status,'READY',p.message);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options,workerFactory:worker});assert.equal(r.status,'PARTIAL_KNOWN_LOADS',r.message);assert.equal(r.engineeringQualified,false);assert.equal(r.receipt.engine.repo,'reallakshman19/PipeComponentData');assert.equal(r.receipt.sourceSha256,ref.nativeProjectSha256);
 let comparisons=0;
 for(const c of r.result.cases){const o=ref.originalCases[c.id];assert.equal(c.status,'PARTIAL');assert.equal(c.equilibrium.refinement.method,'MEMBER_DEFORMATION_RESIDUAL');assert.ok(Math.hypot(...c.equilibrium.momentResidualNmm)<.01);near(c.knownMassKg,o.massKg,1e-7);assert.equal(c.members.filter(m=>m.knownDryKg===null).length,3);assert.ok(c.members.every(m=>!m.insulationKnown));
  for(const [id,n] of Object.entries(o.nodes)){const got=c.nodes[id];n.displacement.forEach((v,i)=>{near(got.displacement[i],v,i<3?1e-7:1e-8);comparisons++;});n.reaction.forEach((v,i)=>{near(got.reaction[i],v,i<3?1e-5:.01);comparisons++;});}
 }
 assert.equal(comparisons,216);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);assert.equal(useAnalysisStore.getState().supportLoads,null);assert.equal(useAnalysisStore.getState().overallResult,null);
});
test('partial project comparison refuses wrong exchange, extra source hold, changed input or support, stale/cancel/corrupt worker',async()=>{
 const s=await setup();
 for(const [state,o] of [[s,{confirmed:false}],[{...s,verticalAxis:'Y'},options],[{...s,sourceCriticalHolds:['Other HOLD']},options],[{...s,nodes:{...s.nodes,N5:{...s.nodes.N5,restraint:{x:false}}}},options],[{...s,segments:s.segments.map((v,i)=>i?v:{...v,fluidDensity_kg_m3:500})},options],[{...s,archivedSourceSketch:null},options]])assert.equal(preparePtsNativeProjectCases(state,o).status,'NOT_QUALIFIED');
 const bad=await runPtsNativeProjectCases({readState:()=>s,options,run:async req=>({...await runNativeGuideWorker(req),inputSha256:'bad'})});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);
 let current=s;const stale=await runPtsNativeProjectCases({readState:()=>current,options,run:async req=>{const r=await runNativeGuideWorker(req);current={...s,analysisRevision:s.analysisRevision+1};return r;}});assert.equal(stale.status,'STALE');assert.equal(stale.result,null);
 const c=new AbortController();c.abort();const cancelled=await runPtsNativeProjectCases({readState:()=>s,options,signal:c.signal});assert.equal(cancelled.status,'CANCELLED');assert.equal(cancelled.result,null);
 assert.equal(preparePtsNativeProjectCases(await setup(fs.readFileSync(base+'ordinary-exchange.uxml','utf8')),options).status,'NOT_QUALIFIED');
});

test('explicit complete mock variant: native frames calculate and all 216 source signed node quantities match; original partial cannot be relabelled complete',async()=>{
 const fixture=fs.readFileSync(base+'reviewed-complete-mock.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(base+'reviewed-complete-mock-oracle.json','utf8')),s=await setup(fixture),opts={confirmed:true,completeMock:true};
 assert.equal(preparePtsNativeProjectCases(s,options).status,'NOT_QUALIFIED');
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_FRAME_ONLY',r.message);assert.equal(r.receipt.sourceSha256,oracle.sourceSha256);assert.equal(r.engineeringQualified,false);
 let comparisons=0,memberComparisons=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(c.frameStatus,'CALCULATED');assert.equal(o.frameStatus,'CALCULATED');assert.equal(c.equilibrium.refinement.method,'MEMBER_DEFORMATION_RESIDUAL');assert.ok(Math.hypot(...c.equilibrium.momentResidualNmm)<.01);assert.equal(c.status,'PARTIAL');near(c.knownMassKg,o.massKg,1e-7);
  for(const m of c.members){assert.ok(m.knownDryKg>0&&m.insulationKnown);const expected=o.massLedger.find(q=>q.id===m.id);near(m.knownDryKg,expected.knownDryKg,1e-7);near(m.knownMassKg,expected.knownMassKg,1e-7);}
  for(const [id,n] of Object.entries(o.nodes)){const got=c.nodes[id];n.displacement.forEach((v,i)=>{near(got.displacement[i],v,i<3?1e-7:1e-8);comparisons++;});n.reaction.forEach((v,i)=>{near(got.reaction[i],v,i<3?1e-5:.01);comparisons++;});}
  assert.deepEqual(Object.keys(c.recovered).sort(),Object.keys(o.members).sort());
  for(const [id,m] of Object.entries(o.members)){const got=c.recovered[id];assert.equal(got.sourceMemberId,m.sourceMemberId);m.localEndForces.forEach((v,i)=>{near(got.localEndForces[i],v,i%6<3?1e-5:.01);memberComparisons++;});for(const key of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain']){near(got[key],m[key],key.endsWith('MPa')?1e-6:1e-9);memberComparisons++;}}
 }
 assert.equal(comparisons,216);assert.equal(memberComparisons,1872);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
 const initial=await setup(raw);assert.equal(preparePtsNativeProjectCases(initial,opts).status,'NOT_QUALIFIED');
});

test('retained original ISO Draw named profiles OPE2/SUS2/HYD and signed ranges through native actual worker',async()=>{
 const fixture=fs.readFileSync(base+'named-case-mock.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(base+'named-case-mock-oracle.json','utf8')),s=await setup(fixture),opts={confirmed:true,completeMock:true,namedSourceCases:true};
 assert.equal(preparePtsNativeProjectCases(s,{confirmed:true,completeMock:true}).status,'NOT_QUALIFIED');
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);
 assert.deepEqual(p.request.cases.map(x=>x.id),['SUS','OPE1','OPE2','SUS2','HYD']);assert.deepEqual(p.request.ranges.map(x=>[x.id,x.from,x.to]),[['EXP','SUS','OPE1'],['EXP2','SUS2','OPE2'],['EXP12','OPE1','OPE2']]);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_NAMED_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.equal(r.engineeringQualified,false);
 let comparisons=0,rangeCount=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(c.frameStatus,o.frameStatus);assert.equal(c.status,'PARTIAL');near(c.knownMassKg,o.massKg,1e-7);
 for(const [id,a] of Object.entries(o.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);comparisons++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);comparisons++;});}
 for(const [id,a] of Object.entries(o.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);comparisons++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);comparisons++;}}
 for(const a of o.ownerMass){const b=c.members.find(x=>x.id===a[0]);assert.ok(b.insulationKnown);for(const [i,k] of ['knownDryKg','fluidKg','insulationKg','knownMassKg'].entries())near(b[k],a[i+1],1e-7);}
 }
 for(const [id,z] of Object.entries(oracle.ranges)){const a=r.result.ranges[id];assert.equal(a.from,z.from);assert.equal(a.to,z.to);for(const [mid,v] of Object.entries(z.members)){near(a.members[mid],v,1e-6);rangeCount++;const lo=oracle.cases[z.from].members[mid][1],hi=oracle.cases[z.to].members[mid][1];hi.forEach((x,i)=>{near(a.localEndForceRanges[mid][i],x-lo[i],i%6<3?1e-5:.01);rangeCount++;});}}
 assert.equal(comparisons,3480);assert.equal(rangeCount,1521);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
});

test('source named-profile compiler rejects unsupported code/contact/support edits, invalid units/IDs and ambiguous ranges',async()=>{
 const s=await setup(fs.readFileSync(base+'named-case-mock.uxml','utf8')),p=preparePtsNativeProjectCases(s,{confirmed:true,completeMock:true,namedSourceCases:true});assert.equal(p.status,'READY');
 const {compilePtsNativeNamedCases}=await import('../src/3d-analysis/run/ptsNativeNamedCaseInputs.js'),g=p.request.geometry,raw={OPE2:{enabled:true,tOperate:250,memberOverrides:{S4:{internalMPa:1.4}},nodeOverrides:{N5:{loads:{y:250}}}},operatingRange:true,hydrotest:{fluidDensityKgM3:1050,internalMPa:2,memberPressuresMPa:{S4:2.2}}};
 const edits=[x=>x.registry={},x=>x.OPE2.foo=1,x=>x.OPE2.tOperate=-500,x=>x.OPE2.fluidDensityKgM3=-1,x=>x.OPE2.memberOverrides.BAD={internalMPa:2},x=>x.OPE2.memberOverrides.S4.massKg=12,x=>x.OPE2.nodeOverrides.N5.restraint={z:false},x=>x.OPE2.nodeOverrides.N5.loads.bad=1,x=>x.OPE2.nodeOverrides.BAD={loads:{y:1}},x=>x.OPE2.enabled=false,x=>x.hydrotest.memberPressuresMPa.BAD=2,x=>x.hydrotest.internalMPa=-2,x=>x.hydrotest.fluidDensityKgM3=NaN];
 for(const edit of edits){const b=structuredClone(raw);edit(b);assert.throws(()=>compilePtsNativeNamedCases(g,b));}
 const b=structuredClone(g);b.nodes[0].meta={contacts:[{id:'face'}]};assert.throws(()=>compilePtsNativeNamedCases(b,raw));
 const noChange=compilePtsNativeNamedCases(g,{OPE2:{enabled:true}});assert.deepEqual(noChange.cases.map(x=>x.id),['SUS','OPE1','OPE2','HYD']);assert.equal(noChange.ranges[1].from,'SUS');
});

test('reviewed arbitrary flexible source route: original application authored 11 nodes/10 members/4 arcs, per-member grade mass pressure, three supports and 5 named states',async()=>{
 const dir='tests/fixtures/uxml/pts-reviewed-flexible-route/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),s=await setup(raw),opts={confirmed:true,reviewedFlexibleSource:true};
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);assert.equal(p.nodeCount,11);assert.equal(p.memberCount,10);assert.equal(p.request.geometry.segments.filter(x=>x.meta.arc).length,4);assert.deepEqual(p.request.geometry.nodes.filter(x=>x.restraint!=='FREE').map(x=>x.restraint),['ANCHOR','STOP_Z','GUIDE_Z']);
 assert.equal(preparePtsNativeProjectCases(s,{confirmed:true,completeMock:true,namedSourceCases:true}).status,'NOT_QUALIFIED');
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.equal(r.engineeringQualified,false);
 let comparisons=0,rangeCount=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(c.frameStatus,o.frameStatus);assert.equal(c.status,'PARTIAL');near(c.knownMassKg,o.massKg,1e-7);
 for(const [id,a] of Object.entries(o.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);comparisons++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);comparisons++;});}
 assert.deepEqual(Object.keys(c.recovered).sort(),Object.keys(o.members).sort());
 for(const [id,a] of Object.entries(o.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);comparisons++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);comparisons++;}}
 for(const a of o.ownerMass){const b=c.members.find(x=>x.id===a[0]);assert.ok(b.insulationKnown);for(const [i,k] of ['knownDryKg','fluidKg','insulationKg','knownMassKg'].entries())near(b[k],a[i+1],1e-7);}
 }
 for(const [id,z] of Object.entries(oracle.ranges)){const a=r.result.ranges[id];assert.equal(a.from,z.from);assert.equal(a.to,z.to);for(const [mid,v] of Object.entries(z.members)){near(a.members[mid],v,1e-6);rangeCount++;const lo=oracle.cases[z.from].members[mid][1],hi=oracle.cases[z.to].members[mid][1];hi.forEach((x,i)=>{near(a.localEndForceRanges[mid][i],x-lo[i],i%6<3?1e-5:.01);rangeCount++;});}}
 assert.equal(comparisons,6900);assert.equal(rangeCount,3042);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
});

test('general flexible source refuses ambiguous physical source records, unsupported supports, changed native state and corrupted receipts',async()=>{
 const dir='tests/fixtures/uxml/pts-reviewed-flexible-route/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),opts={confirmed:true,reviewedFlexibleSource:true},s=await setup(raw);
 const {fromUxmlXml,toUxmlXml}=await import('../src/core/pcd/pcdApi.js');
 // Source-owned input mutations: update both canonical member and component
 // together so refusal is physical review, not merely inconsistent adapter.
 const mutations=[
  (m)=>{delete m.massKgPerM;delete m.densityKgM3;},
  m=>{m.catalogRowId='unloaded-row';delete m.massKgPerM;m.densityKgM3=7800;},
  m=>{m.fluidDensityKgM3=-1;},m=>{delete m.externalMPa;},m=>{m.axialBasis='MEMBRANE_ONLY';},
  m=>{m.insulationMm=10;delete m.insulationDensityKgM3;},m=>{m.corrosionMm=2;},m=>{m.massKg=5;}
 ];
 for(const edit of mutations){const g=fromUxmlXml(raw),a=g.segments.find(x=>x.id==='S1');edit(a.meta);g.components.find(x=>x.id==='S1').meta=structuredClone(a.meta);const state=await setup(toUxmlXml(g));assert.equal(preparePtsNativeProjectCases(state,opts).status,'NOT_QUALIFIED');}
 assert.equal(preparePtsNativeProjectCases(s,{confirmed:true,reviewedFlexibleSource:true,completeMock:true}).status,'NOT_QUALIFIED');
 for(const state of [{...s,sourceCriticalHolds:['Unrelated independent source HOLD']},{...s,nodes:{...s.nodes,N1:{...s.nodes.N1,type:'free'}}},{...s,segments:s.segments.map((m,i)=>i?m:{...m,fluidDensity_kg_m3:5})}])assert.equal(preparePtsNativeProjectCases(state,opts).status,'NOT_QUALIFIED');
 const result=await runPtsNativeProjectCases({readState:()=>s,options:opts,run:async req=>({...await runNativeGuideWorker(req),inputSha256:'invalid'})});assert.equal(result.status,'NOT_QUALIFIED');assert.equal(result.result,null);
 let current=s;const stale=await runPtsNativeProjectCases({readState:()=>current,options:opts,run:async req=>{const r=await runNativeGuideWorker(req);current={...s,analysisRevision:s.analysisRevision+1};return r;}});assert.equal(stale.status,'STALE');assert.equal(stale.result,null);
});

test('general explicit source compiler honors default case settings without a retained OPE2 profile',async()=>{
 const s=await setup(fs.readFileSync(base+'reviewed-complete-mock.uxml','utf8')),opts={confirmed:true,reviewedFlexibleSource:true},p=preparePtsNativeProjectCases(s,opts);
 assert.equal(p.status,'READY',p.message);assert.deepEqual(p.request.cases.map(x=>x.id),['SUS','OPE1','HYD']);assert.deepEqual(p.request.ranges.map(x=>[x.id,x.from,x.to]),[['EXP','SUS','OPE1']]);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',r.message);for(const c of r.result.cases)near(c.knownMassKg,541.6191465497316,1e-7);
 assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
});
