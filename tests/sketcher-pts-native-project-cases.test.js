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

test('reviewed original concentric reducer source outlet projects exactly and explicit local-cylinder screen matches actual original AUTO and independent taper integral',async()=>{
 const dir='tests/fixtures/uxml/pts-reviewed-reducer-route/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),s=await setup(raw),opts={confirmed:true,reviewedFlexibleSource:true};
 assert.deepEqual(s.segments.find(x=>x.id==='S2').reducerOutlet,{od_mm:168.3,wall_mm:7.11});assert.equal(s.overallResult,null);
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);assert.equal(p.hasTaper,true);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_TAPER_FRAME_PARTIAL',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.equal(r.engineeringQualified,false);
 let comparisons=0,rangeCount=0,screenCount=0,held=0,stationCount=0,peakCount=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(c.frameStatus,'PARTIAL');assert.equal(c.frameStatus,o.frameStatus);assert.equal(c.status,'PARTIAL');near(c.knownMassKg,o.massKg,1e-7);
 for(const [id,a] of Object.entries(o.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);comparisons++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);comparisons++;});}
 assert.deepEqual(Object.keys(c.recovered).sort(),Object.keys(o.members).sort());for(const [id,a] of Object.entries(o.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);comparisons++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);comparisons++;}}
 for(const a of o.ownerMass){const b=c.members.find(x=>x.id===a[0]);assert.ok(b.insulationKnown);for(const [i,k] of ['knownDryKg','fluidKg','insulationKg','knownMassKg'].entries())near(b[k],a[i+1],1e-7);}
 const a=c.taperScreens.S2,b=o.reducerPressure;assert.equal(a.taperBasis,b.basis);assert.deepEqual(a.warnings,b.warnings);
 const n=2048,integrand=t=>{const D=219.1+(168.3-219.1)*t,w=8.18+(7.11-8.18)*t,I=D-2*w;return (a.internalMPa*I**2-a.externalMPa*D**2)/(D**2-I**2);};
 const mean=[...Array(n+1)].reduce((sum,_,i)=>sum+integrand(i/n)*(i===0||i===n?1:i%2?4:2),0)/(3*n);near(a.meanClosedEndAxialMPa,mean,1e-9);near(a.extensionStrain,.4*mean/a.modulusMPa,1e-10);
 for(const k of ['internalMPa','externalMPa','meanClosedEndAxialMPa','extensionStrain','modulusMPa']){near(a[k],b[k],1e-9);screenCount++;}
 const e=a.envelope,ref=o.reducerRecovery;assert.equal(e.count,ref.count);assert.equal(e.basis,ref.basis);assert.equal(e.status,'PARTIAL');assert.deepEqual(e.warnings,ref.warnings);assert.equal(e.stations.length,o.reducerStations.length);
 for(const [i,q] of e.stations.entries()){const source=o.reducerStations[i];assert.equal(q.side,source.side);for(const k of ['positionMm','axialN','bendingResultantNmm','torsionNmm']){near(q[k],source[k],k==='positionMm'?1e-9:k==='axialN'?1e-5:.01);stationCount++;}}
 assert.equal(e.peak.side,ref.peak.side);for(const k of ['positionMm','odMm','effectiveWallMm']){near(e.peak[k],ref.peak[k],1e-9);peakCount++;}
 for(const [i,f] of e.peak.result.fibers.entries()){const g=ref.peak.result.fibers[i];assert.equal(f.surface,g.surface);assert.equal(f.fiber,g.fiber);for(const k of ['axialMPa','hoopMPa','radialMPa','torsionMPa','vonMisesMPa']){near(f[k],g[k],1e-6);peakCount++;}}
 assert.equal(e.peak.result.governing.surface,ref.peak.result.governing.surface);assert.equal(e.peak.result.governing.fiber,ref.peak.result.governing.fiber);near(e.peak.result.governing.vonMisesMPa,ref.peak.result.governing.vonMisesMPa,1e-6);peakCount++;
 }
 const baseline=await runNativeGuideWorker(p.request);const expectedNativeScalar={EXP:10.35659532061626,EXP2:13.83671554049156,EXP12:3.384778199872362};
 for(const [id,z] of Object.entries(oracle.ranges)){const a=r.result.ranges[id];assert.equal(a.from,z.from);assert.equal(a.to,z.to);for(const [mid,v] of Object.entries(z.members)){if(mid==='S2'){const raw=baseline.run.results.ranges[id].members[mid].stressMPa,screen=a.reducerRangeScreens[mid];near(a.members[mid],raw,1e-9);near(raw,expectedNativeScalar[id],1e-6);near(screen.mechanicalRangeMPa,raw,1e-9);near(screen.sourceStyleEnvelopeMPa,v,1e-6);assert.equal(screen.codeRatio,null);assert.equal(screen.status,'PARTIAL');assert.ok(Math.abs(raw-v)>1);held++;}else {near(a.members[mid],v,1e-6);rangeCount++;}const lo=oracle.cases[z.from].members[mid][1],hi=oracle.cases[z.to].members[mid][1];hi.forEach((x,i)=>{near(a.localEndForceRanges[mid][i],x-lo[i],i%6<3?1e-5:.01);rangeCount++;});}}
 assert.equal(comparisons,2120);assert.equal(rangeCount,855);assert.equal(held,3);assert.equal(screenCount,25);assert.equal(stationCount,1300);assert.equal(peakCount,120);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
});

test('reviewed reducer local screen refuses missing selection, nonconcentric or mismatched ports rather than inferring pressure or outlet dimensions',async()=>{
 const raw=fs.readFileSync('tests/fixtures/uxml/pts-reviewed-reducer-route/source-project.uxml','utf8'),opts={confirmed:true,reviewedFlexibleSource:true},s=await setup(raw);
 const {fromUxmlXml,toUxmlXml}=await import('../src/core/pcd/pcdApi.js');
 for(const edit of [m=>delete m.taperPressureModel,m=>m.subtype='ECCENTRIC',m=>m.outletOdMm=170,m=>m.outletWallMm=8]){
  const g=fromUxmlXml(raw),r=g.segments.find(x=>x.id==='S2');edit(r.meta);g.components.find(x=>x.id==='S2').meta=structuredClone(r.meta);const current=await setup(toUxmlXml(g));assert.equal(preparePtsNativeProjectCases(current,opts).status,'NOT_QUALIFIED');
 }
 const changed={...s,segments:s.segments.map(x=>x.id==='S2'?{...x,reducerOutlet:{od_mm:170,wall_mm:7.11}}:x)};assert.equal(preparePtsNativeProjectCases(changed,opts).status,'NOT_QUALIFIED');
});

test('reviewed general source contact and spring route matches original ISO Draw achieved frictionless equilibrium in all named cases',async()=>{
 const dir='tests/fixtures/uxml/pts-reviewed-contact-route/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),s=await setup(raw),opts={confirmed:true,reviewedFlexibleSource:true};
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);assert.equal(p.request.baseSettings.contacts.length,3);assert.equal(p.request.geometry.nodes.find(x=>x.id==='N2').meta.springs.z,250);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.equal(r.engineeringQualified,false);
 let comparisons=0,faces=0,rangeCount=0,lawCount=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(c.frameStatus,o.frameStatus);near(c.knownMassKg,o.massKg,1e-7);near(c.nodes.N2.reaction[2],-250*c.nodes.N2.displacement[2],1e-7);lawCount++;
 for(const [id,a] of Object.entries(o.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);comparisons++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);comparisons++;});}
 for(const [id,a] of Object.entries(o.members)){const b=c.recovered[id];assert.equal(a[0],b.sourceMemberId);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);comparisons++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);comparisons++;}}
 for(const [id,node,mode,normalReactionN,clearanceMm] of o.faces){const b=c.faces.find(x=>x.id===id);assert.equal(b.nodeId,node);assert.equal(b.mode,mode);near(b.normalReactionN,normalReactionN,1e-5);near(b.clearanceMm,clearanceMm,1e-7);const q=p.request.baseSettings.contacts.find(x=>x.id===id),u=c.nodes[node].displacement[['x','y','z'].indexOf(q.axis)];near(b.clearanceMm,q.gapMm+q.sign*u,1e-7);lawCount++;faces+=2;}
 }
 for(const [id,z] of Object.entries(oracle.ranges)){const a=r.result.ranges[id];for(const [mid,v] of Object.entries(z.members)){near(a.members[mid],v,1e-6);rangeCount++;const lo=oracle.cases[z.from].members[mid][1],hi=oracle.cases[z.to].members[mid][1];hi.forEach((x,i)=>{near(a.localEndForceRanges[mid][i],x-lo[i],i%6<3?1e-5:.01);rangeCount++;});}}
 assert.equal(comparisons,480);assert.equal(faces,30);assert.equal(rangeCount,117);assert.equal(lawCount,20);assert.equal(r.result.cases.find(c=>c.id==='OPE1').faces.find(x=>x.id==='N3:Y:1').mode,'OPEN');assert.equal(r.result.cases.find(c=>c.id==='OPE2').faces.find(x=>x.id==='N3:Y:1').mode,'NORMAL');assert.equal(preparePtsNativeProjectCases({...s,nodes:{...s.nodes,N2:{...s.nodes.N2,spring_N_per_mm:350}}},opts).status,'NOT_QUALIFIED');assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
});

test('source OPE2 group blank-fill variant: actual pinned original bulk operation and AUTO vs current immutable archived native worker',async()=>{
 const dir='tests/fixtures/uxml/pts-ope2-group/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),s=await setup(raw),base={confirmed:true,reviewedFlexibleSource:true},opts={...base,ope2Group:{key:oracle.group,values:{temperature_C:160,pressure_barg:22,fluidDensity_kg_m3:900}}};
 const before=JSON.stringify(s.archivedSourceSketch.document),p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);assert.deepEqual(p.groupReview.rows.map(r=>r.id),['S2']);assert.deepEqual(p.groupReview.rows[0].fields,{tOperate:320,internalMPa:2.2});assert.equal(p.groupReview.skipped.find(r=>r.id==='S1'&&r.field==='internalMPa').value,2.1);
 const ordinary=preparePtsNativeProjectCases(s,base);assert.equal(ordinary.status,'READY',ordinary.message);assert.deepEqual(p.request.cases.find(c=>c.id==='OPE1'),ordinary.request.cases.find(c=>c.id==='OPE1'));assert.equal(ordinary.groupReview,undefined);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.equal(r.receipt.ope2GroupReview.basis,'SEPARATE_REVIEWED_DIAGNOSTIC_VARIANT_NOT_SOURCE_CHANGE');assert.match(r.receipt.ope2GroupReview.sha256,/^[0-9a-f]{64}$/);assert.equal(r.engineeringQualified,false);
 let signed=0,range=0,mass=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(c.frameStatus,o.frameStatus);near(c.knownMassKg,o.massKg,1e-7);for(const [id,a] of Object.entries(o.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);signed++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);signed++;});}
 for(const [id,a] of Object.entries(o.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);signed++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);signed++;}}
 for(const a of o.ownerMass){const b=c.members.find(x=>x.id===a[0]);for(const [i,k] of ['knownDryKg','fluidKg','insulationKg','knownMassKg'].entries()){near(b[k],a[i+1],1e-7);mass++;}}
 for(const [id,node,mode,R,g] of o.faces){const b=c.faces.find(x=>x.id===id);assert.equal(b.nodeId,node);assert.equal(b.mode,mode);near(b.normalReactionN,R,1e-5);near(b.clearanceMm,g,1e-7);signed+=2;}
 }
 for(const [id,z] of Object.entries(oracle.ranges)){const a=r.result.ranges[id];for(const [mid,v] of Object.entries(z.members)){near(a.members[mid],v,1e-6);range++;const lo=oracle.cases[z.from].members[mid][1],hi=oracle.cases[z.to].members[mid][1];hi.forEach((x,i)=>{near(a.localEndForceRanges[mid][i],x-lo[i],i%6<3?1e-5:.01);range++;});}}
 assert.equal(signed,510);assert.equal(range,117);assert.equal(mass,60);assert.equal(JSON.stringify(useAnalysisStore.getState().archivedSourceSketch.document),before);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
 for(const v of [{key:'missing',values:{temperature_C:160}},{key:oracle.group,values:{fluidDensity_kg_m3:900}},{key:oracle.group,values:{pressure_barg:-1}},{key:oracle.group,values:{massKg:10}}])assert.equal(preparePtsNativeProjectCases(s,{...base,ope2Group:v}).status,'NOT_QUALIFIED');
});
import {reviewedNativeTaperClearance} from '../src/3d-analysis/run/ptsNativeTaperClearance.js';
test('original actual AUTO taper/parallel pipe case: native true 1x straight-envelope clearance and exact achieved motions across 5 cases',async()=>{
 const dir='tests/fixtures/uxml/pts-taper-clearance/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),s=await setup(raw),opts={confirmed:true,reviewedFlexibleSource:true,taperClearanceMm:oracle.requiredMm};
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);assert.equal(p.nodeCount,8);assert.equal(p.memberCount,7);assert.equal(p.taperClearanceMm,75);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_TAPER_FRAME_PARTIAL',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.match(r.receipt.taperClearanceReviewSha256,/^[0-9a-f]{64}$/);assert.equal(r.engineeringQualified,false);
 let motion=0,distances=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id],q=c.taperClearance;assert.equal(q.status,'PARTIAL_STRAIGHT_TAPER_CLEARANCE_SCREEN');assert.equal(q.deformed.checked,5);assert.equal(q.drawn.checked,5);assert.equal(q.total,7);assert.equal(q.excluded.length,2);assert.equal(q.engineeringQualified,false);assert.deepEqual(q.deformed.insulationAssumed,[]);near(c.knownMassKg,o.knownMassKg,1e-7);
  for(const [id,v] of Object.entries(o.nodes))v.forEach((x,i)=>{near(c.nodes[id].displacement[i],x,i<3?1e-7:1e-8);motion++;});
  assert.deepEqual(q.rows.map(x=>x.ids),o.rows.map(x=>x.ids));
  for(const a of q.rows){const b=o.rows.find(v=>v.ids.join(',')===a.ids.join(','));assert.ok(b);assert.equal(a.severity,b.severity);assert.equal(a.change,b.change);for(const k of ['drawnMm','caseMm']){near(a[k],b[k],1e-8);distances++;}}
  const taper=q.rows.find(x=>x.ids.join(',')==='S2,S6');assert.ok(taper);assert.equal(q.witnesses.find(x=>x.id==='S2').caseInsulationMm,['OPE2','SUS2'].includes(c.id)?25:20);near(taper.drawnMm,300-(219.1+168.3)/2-40,1e-9);assert.ok(taper.caseMm<75);
 }
 assert.equal(motion,240);assert.equal(distances,40);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
 const actual=await runNativeGuideWorker(p.request),f=actual.run.results.cases.OPE1.frame,c=p.request.cases.find(c=>c.id==='OPE1');assert.equal(reviewedNativeTaperClearance(p.request.geometry,f,c,75).deformed.checked,5);
 for(const mutate of [f=>{f.results.elementResults.S2.recoverySection.taper.end.od+=1;},f=>{f.results.nodeResults.N2.pointMm[0]+=1;},f=>{f.results.nodeResults.N3.displacement[3]=.1;},f=>{f.results.contactConverged=false;},f=>{delete f.results.elementResults.S2;}]){const bad=structuredClone(f);mutate(bad);assert.throws(()=>reviewedNativeTaperClearance(p.request.geometry,bad,c,75),/Native taper clearance/);}
 for(const v of [-1,NaN])assert.equal(preparePtsNativeProjectCases(s,{...opts,taperClearanceMm:v}).status,'NOT_QUALIFIED');
 const changed={...s,analysisRevision:s.analysisRevision+1};let current=s;const stale=await runPtsNativeProjectCases({readState:()=>current,options:opts,run:async req=>{const rr=await runNativeGuideWorker(req);current=changed;return rr;}});assert.equal(stale.status,'STALE');assert.equal(stale.result,null);
});

test('exact reviewed source local solid profile runs pinned migrated kernel against independently achieved native taper frame',async()=>{
 const raw=fs.readFileSync('tests/fixtures/uxml/pts-taper-clearance/source-project.uxml','utf8'),o=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-native-local-solid/source-oracle.json','utf8')),s=await setup(raw),opts={confirmed:true,reviewedFlexibleSource:true,localSolidReview:{memberId:o.memberId,caseId:o.caseId,profile:o.profile}};
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_TAPER_FRAME_PARTIAL',r.message);assert.equal(r.receipt.sourceSha256,o.sourceSha256);assert.equal(r.receipt.localSolidReview.engine.repo,'reallakshman19/PipingTools_Analysis');assert.equal(r.receipt.engine.repo,'reallakshman19/PipeComponentData');assert.match(r.receipt.localSolidReview.localInputSha256,/^[0-9a-f]{64}$/);assert.equal(r.engineeringQualified,false);
 const c=r.result.cases.find(c=>c.id===o.caseId),a=c.localSolid.result,b=o.solid;assert.equal(a.status,'PARTIAL');assert.equal(a.withinFivePct,b.withinFivePct);assert.equal(a.withinFivePct,false);assert.ok(a.meshChangePct>5);
 for(const field of ['stressMPa','meshChangePct'])near(a[field],b[field],1e-5);for(const mesh of ['coarse','fine','peak']){near(a[mesh].stressMPa,b[mesh].stressMPa,1e-5);near(a[mesh].positionMm,b[mesh].positionMm,1e-5);}for(const shear of ['uniform','tangential']){near(a.fine[shear].stressMPa,b.fine[shear].stressMPa,1e-5);near(a.fine[shear].positionMm,b.fine[shear].positionMm,1e-5);}
 o.localEndForces.forEach((v,i)=>near(c.recovered.S2.localEndForces[i],v,i%6<3?1e-5:.01));assert.equal(r.result.cases.filter(c=>c.localSolid).length,1);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
 for(const mutate of [q=>q.memberId='S1',q=>q.caseId='EXP',q=>q.profile.source='',q=>q.profile.solidStations[0].odMm+=1,q=>q.profile.layers=16,q=>q.profile.solidStations[1].effectiveWallMm=-1]){const bad=structuredClone(opts);mutate(bad.localSolidReview);assert.equal(preparePtsNativeProjectCases(s,bad).status,'NOT_QUALIFIED');}
 const {runReviewedNativeLocalSolidWorker}=await import('../src/3d-analysis/run/ptsNativeLocalSolidReview.js');const forged=await runPtsNativeProjectCases({readState:()=>s,options:opts,run:async (task,req)=>task==='native-pts-project-cases'?runNativeGuideWorker(req):{...await runReviewedNativeLocalSolidWorker(req),inputSha256:'invalid'}});assert.equal(forged.status,'NOT_QUALIFIED');assert.equal(forged.result,null);
 let current=s;const stale=await runPtsNativeProjectCases({readState:()=>current,options:opts,run:async (task,req)=>{if(task==='native-pts-project-cases')return runNativeGuideWorker(req);const v=await runReviewedNativeLocalSolidWorker(req);current={...s,analysisRevision:s.analysisRevision+1};return v;}});assert.equal(stale.status,'STALE');assert.equal(stale.result,null);
});

test('reviewed source OPE2 variant export/reopen is exact original source writer output and reproduces independently solved variant; source-bound draft refuses stale or tampered input',async()=>{
 const {buildNativeOpe2Variant,restoreNativeOpe2VariantDraft}=await import('../src/3d-analysis/run/ptsNativeOpe2VariantDraft.js'),dir='tests/fixtures/uxml/pts-ope2-group/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),o=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),state=await setup(raw),request={key:o.group,values:{temperature_C:160,pressure_barg:22,fluidDensity_kg_m3:900}},base={confirmed:true,reviewedFlexibleSource:true},before=JSON.stringify(state.archivedSourceSketch.document);
 const b=await buildNativeOpe2Variant(state,request);assert.equal(b.status,'READY',b.message);assert.equal(b.draft.sourceSha256,o.nativeSha256);assert.equal(b.draft.variantSha256,o.variantSha256);assert.equal(b.xml,fs.readFileSync(dir+'source-variant.uxml','utf8'));assert.equal(JSON.stringify(useAnalysisStore.getState().archivedSourceSketch.document),before);
 const restored=await restoreNativeOpe2VariantDraft(state,JSON.parse(JSON.stringify(b.draft)));assert.equal(restored.status,'READY',restored.message);assert.equal(restored.xml,b.xml);
 for(const k of ['sourceSha256','variantSha256','ledgerSha256','nativeInputSha256'])assert.equal((await restoreNativeOpe2VariantDraft(state,{...b.draft,[k]:'0'.repeat(64)})).status,'NOT_QUALIFIED');
 assert.equal((await restoreNativeOpe2VariantDraft(state,{...b.draft,groupRequest:{...request,values:{temperature_C:161}}})).status,'NOT_QUALIFIED');
 const expected=preparePtsNativeProjectCases(state,{...base,ope2Group:request});assert.equal(expected.status,'READY');
 const s2=await setup(b.xml),actual=preparePtsNativeProjectCases(s2,base);assert.equal(actual.status,'READY',actual.message);assert.deepEqual(actual.request,expected.request);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:base,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,b.draft.variantSha256);assert.equal(r.receipt.inputSha256,b.draft.nativeInputSha256);assert.equal(r.receipt.ope2GroupReview,undefined);assert.equal(r.engineeringQualified,false);
 for(const c of r.result.cases){near(c.knownMassKg,o.cases[c.id].massKg,1e-7);for(const [id,n] of Object.entries(o.cases[c.id].nodes)){n[0].forEach((v,i)=>near(c.nodes[id].reaction[i],v,i<3?1e-5:.01));n[1].forEach((v,i)=>near(c.nodes[id].displacement[i],v,i<3?1e-7:1e-8));}}
 assert.equal((await restoreNativeOpe2VariantDraft(s2,b.draft)).status,'NOT_QUALIFIED');assert.equal(useAnalysisStore.getState().overallResult,null);
});

test('reviewed explicit original source Sc/Sh registry, exact original case references and independent native signed range, no solver code authority',async()=>{
 const {reviewedAllowableReference,mappedAllowable,validateAllowableRegistry}=await import('../src/3d-analysis/run/ptsReviewedAllowableReference.js'),{fromUxmlXml}=await import('../src/core/pcd/pcdApi.js');
 const dir='tests/fixtures/uxml/pts-reviewed-allowable-reference/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),o=JSON.parse(fs.readFileSync(dir+'oracle.json','utf8')),s=await setup(raw),base={confirmed:true,reviewedFlexibleSource:true},opts={...base,allowableReference:true};
 assert.equal(preparePtsNativeProjectCases(s,base).status,'NOT_QUALIFIED');const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);
 assert.equal(p.request.geometry.segments[0].meta.scMaterialId,undefined);assert.equal(p.request.geometry.segments[0].meta.hotAllowableMPa,undefined);assert.equal(p.request.baseSettings.engineeringData,undefined);assert.ok(p.request.cases.every(c=>c.memberAllowablesMPa===undefined));
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,o.sourceSha256);assert.match(r.receipt.allowableReviewSha256,/^[0-9a-f]{64}$/);assert.equal(r.engineeringQualified,false);
 let comparisons=0;
 for(const c of r.result.cases){const e=o.cases[c.id],a=c.sourceAllowableReferences.S1,b=o.allowables[c.id];near(c.knownMassKg,e.mass,1e-7);comparisons++;near(c.recovered.S1.nominalMaxEquivalentStressMPa,e.stress,1e-6);comparisons++;
  for(const [nid,n] of Object.entries(e.nodes))for(const k of ['reaction','displacement'])n[k].forEach((v,i)=>{near(c.nodes[nid][k][i],v,k==='reaction'?(i<3?1e-5:.01):1e-7);comparisons++;});
  near(a.allowableMPa,b.value,1e-8);near(a.sc.value,b.sc.value,1e-8);near(a.sh.value,b.sh.value,1e-8);comparisons+=3;assert.equal(a.sc.basis,b.sc.basis);assert.equal(a.sh.basis,b.sh.basis);assert.equal(a.provisional,b.provisional);assert.equal(a.sc.source.locator,'fixture points');assert.equal(a.engineeringQualified,false);
 }
 for(const [id,x] of Object.entries(r.result.ranges)){const e=o.ranges[id],a=x.sourceAllowableReferences.S1,b=o.allowables[id];assert.equal(x.from,e.from);assert.equal(x.to,e.to);near(x.members.S1,e.stress,1e-6);near(a.mechanicalRangeMPa,e.stress,1e-6);near(a.allowableMPa,b.value,1e-8);near(a.referenceRatio,e.stress/b.value,1e-8);comparisons+=4;assert.equal(a.equation,b.equation);assert.equal(a.provisional,b.provisional);assert.equal(a.codeRatio,null);assert.equal(a.engineeringQualified,false);}
 assert.equal(comparisons,157);assert.equal(r.result.ranges.EXP.sourceAllowableReferences.S1.allowableMPa,225);assert.equal(r.result.ranges.EXP2.sourceAllowableReferences.S1.allowableMPa,250);
 const g=fromUxmlXml(raw),m=g.segments[0],registry=g.adapter.isoDocState.caseInputs.registry;assert.equal(reviewedAllowableReference(m,null,'EXP').allowableMPa,o.legacy.value);assert.equal(reviewedAllowableReference(m,null,'EXP').provisional,true);assert.equal(mappedAllowable(registry,{...m,thickness:11,meta:{...m.meta,pipe:{...m.meta.pipe,wall_mm:11}}},70),null);assert.equal(mappedAllowable(registry,m,100),null);assert.equal(mappedAllowable(registry,m,40),null);assert.equal(mappedAllowable(registry,{...m,type:'VALVE'},70),null);assert.equal(mappedAllowable(registry,{...m,meta:{...m.meta,codeEdition:'wrong'}},70),null);
 const denied=structuredClone(registry);denied.sources[0].accessBasis='REPOSITORY_UNRECONCILED';assert.equal(mappedAllowable(denied,m,70),null);const bad=structuredClone(registry);bad.materials[0].properties.basicAllowable.points[1][0]=60;assert.throws(()=>validateAllowableRegistry(bad));
 const unassessed=reviewedAllowableReference({...m,meta:{...m.meta,bundledMaterialUnavailable:true,hotAllowableMPa:null,scMaterialId:'missing'}},registry,'EXP');assert.equal(unassessed.allowableMPa,null);assert.equal(unassessed.status,'UNASSESSED');assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
});

test('actual separate whole OPE2/HYD source case profile edit export matches original writer, restores draft and solves source-signed endpoints',async()=>{
 const {buildNativeCaseProfileVariant,restoreNativeCaseProfileVariant,readNativeCaseProfile}=await import('../src/3d-analysis/run/ptsNativeCaseProfileDraft.js'),raw=fs.readFileSync('tests/fixtures/uxml/pts-ope2-group/source-project.uxml','utf8'),dir='tests/fixtures/uxml/pts-case-profile-variant/',o=JSON.parse(fs.readFileSync(dir+'oracle.json','utf8')),s=await setup(raw),base={confirmed:true,reviewedFlexibleSource:true},before=JSON.stringify(s.archivedSourceSketch.document);
 const original=readNativeCaseProfile(s);assert.equal(original.status,'READY',original.message);const p=await buildNativeCaseProfileVariant(s,o.profile);assert.equal(p.status,'READY',p.message);assert.equal(p.draft.variantSha256,o.variantSha256);assert.equal(p.xml,fs.readFileSync(dir+'variant.uxml','utf8'));assert.equal(JSON.stringify(useAnalysisStore.getState().archivedSourceSketch.document),before);
 assert.ok(p.ledger.some(x=>x.field==='OPE2.nodeOverrides.N4.loads.y'&&x.after===-1200));assert.ok(p.ledger.some(x=>x.field==='hydrotest.memberPressuresMPa.S2'&&x.after===2.9));assert.ok(p.ledger.some(x=>x.field==='operatingRange'&&x.after===false));
 const restored=await restoreNativeCaseProfileVariant(s,JSON.parse(JSON.stringify(p.draft)));assert.equal(restored.status,'READY',restored.message);assert.equal(restored.xml,p.xml);
 for(const k of ['sourceSha256','variantSha256','ledgerSha256','nativeInputSha256'])assert.equal((await restoreNativeCaseProfileVariant(s,{...p.draft,[k]:'0'.repeat(64)})).status,'NOT_QUALIFIED');
 for(const mutate of [q=>q.OPE2.memberOverrides.BAD={tOperate:10},q=>q.OPE2.nodeOverrides.N4.springs={z:1},q=>q.OPE2.memberOverrides.S2.internalMPa=-1,q=>q.hydrotest.memberPressuresMPa.BAD=1,q=>q.OPE2.nodeOverrides.N4.loads.y='-1200',q=>q.OPE2.axialBasis='OPEN_END']){const q=structuredClone(o.profile);mutate(q);assert.equal((await buildNativeCaseProfileVariant(s,q)).status,'NOT_QUALIFIED');}
 const s2=await setup(p.xml),a=preparePtsNativeProjectCases(s2,base);assert.equal(a.status,'READY',a.message);assert.deepEqual(a.request,p.nativeRequest);assert.equal((await restoreNativeCaseProfileVariant(s2,p.draft)).status,'NOT_QUALIFIED');
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:base,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,p.draft.variantSha256);assert.equal(r.receipt.inputSha256,p.draft.nativeInputSha256);assert.equal(r.engineeringQualified,false);let checks=0;
 for(const c of r.result.cases){const x=o.cases[c.id];near(c.knownMassKg,x.mass,1e-7);checks++;for(const [nid,n] of Object.entries(x.nodes))for(const k of ['reaction','displacement'])n[k].forEach((v,i)=>{near(c.nodes[nid][k][i],v,k==='reaction'?(i<3?1e-5:.01):1e-7);checks++;});for(const [mid,m] of Object.entries(x.members))m.forEach((v,i)=>{near(c.recovered[mid].localEndForces[i],v,i%6<3?1e-5:.01);checks++;});for(const [id,mode,R,gap] of x.contacts){const v=c.faces.find(x=>x.id===id);assert.equal(v.mode,mode);near(v.normalReactionN,R,1e-5);near(v.clearanceMm,gap,1e-7);checks+=2;}}
 assert.deepEqual(Object.keys(r.result.ranges).sort(),['EXP','EXP2']);for(const [id,x] of Object.entries(r.result.ranges)){const e=o.ranges[id];assert.equal(x.from,e.from);assert.equal(x.to,e.to);for(const [mid,v] of Object.entries(e.members)){near(x.members[mid],v,1e-6);checks++;o.cases[e.to].members[mid].forEach((f,i)=>{near(x.localEndForceRanges[mid][i],f-o.cases[e.from].members[mid][i],i%6<3?1e-5:.01);checks++;});}}
 assert.equal(checks,533);assert.equal(useAnalysisStore.getState().overallResult,null);
});

test('exact modern frictionless finite REST source bearing and lift-off match original AUTO, with independent normal spring closure',async()=>{
 const dir='tests/fixtures/uxml/pts-reviewed-finite-rest/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),s=await setup(raw),opts={confirmed:true,reviewedFlexibleSource:true};
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);assert.deepEqual(p.request.baseSettings.contacts.map(q=>[q.id,q.axis,q.sign,q.gapMm,q.normalStiffnessNPerMm]),[['N2:rest','z',1,.25,500],['N3:rest','z',1,.75,1100]]);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.equal(r.engineeringQualified,false);
 let signed=0,range=0,faceValues=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(o.caseStatus,'CALCULATED');assert.equal(c.frameStatus,o.frameStatus);near(c.knownMassKg,o.massKg,1e-7);
  for(const [id,a] of Object.entries(o.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);signed++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);signed++;});}
  for(const [id,a] of Object.entries(o.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);signed++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);signed++;}}
  for(const [id,node,mode,R,g,k,E] of o.faces){const b=c.faces.find(x=>x.id===id),q=p.request.baseSettings.contacts.find(x=>x.id===id);assert.equal(b.nodeId,node);assert.equal(b.mode,mode);near(b.normalReactionN,R,1e-5);near(b.clearanceMm,g,1e-7);near(b.normalStiffnessNPerMm,k,1e-9);near(b.normalSpringEnergyNmm,E,1e-6);near(b.compressionMm,Math.max(0,-g),1e-7);near(b.normalReactionN,k*b.compressionMm,1e-5);near(b.clearanceMm,q.gapMm+c.nodes[node].displacement[2],1e-7);near(b.normalSpringEnergyNmm,.5*k*b.compressionMm**2,1e-6);near(c.nodes[node].reaction[2],b.normalReactionN,1e-5);faceValues+=9;}
 }
 for(const [id,z] of Object.entries(oracle.ranges)){const a=r.result.ranges[id];for(const [mid,v] of Object.entries(z.members)){near(a.members[mid],v,1e-6);range++;const lo=oracle.cases[z.from].members[mid][1],hi=oracle.cases[z.to].members[mid][1];hi.forEach((x,i)=>{near(a.localEndForceRanges[mid][i],x-lo[i],i%6<3?1e-5:.01);range++;});}}
 assert.equal(signed,480);assert.equal(range,117);assert.equal(faceValues,90);assert.ok(r.result.cases.find(c=>c.id==='OPE2').faces.every(f=>f.mode==='OPEN'&&f.compressionMm===0));assert.ok(r.result.cases.find(c=>c.id==='OPE1').faces.every(f=>f.mode==='NORMAL'&&f.compressionMm>0));assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
 const {reviewedNativeSupport}=await import('../src/3d-analysis/run/ptsNativeReviewedSupports.js');const a=p.request.geometry.nodes.find(n=>n.id==='N2');
 for(const edit of [q=>q.normalStiffnessNPerMm=0,q=>q.normalStiffnessNPerMm=-1,q=>q.normalStiffnessNPerMm=null,q=>q.normalStiffnessNPerMm=Infinity,q=>q.sign=-1,q=>q.frictionCoefficient=.2,q=>q.tangentialStiffnessNPerMm=20]){const b=structuredClone(a);edit(b.meta.contacts[0]);assert.throws(()=>reviewedNativeSupport(b));}
 for(const edit of [q=>q.normalReactionN+=10,q=>q.normalStiffnessNPerMm+=100,q=>q.normalSpringEnergyNmm+=1]){const bad=await runPtsNativeProjectCases({readState:()=>s,options:opts,run:async req=>{const v=await runNativeGuideWorker(req);edit(v.run.results.cases.OPE1.frame.results.contact.records[0]);return v;}});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);}
});

test('exact modern opposed finite hold-down source bearing and uplift match original AUTO, with independent normal spring closure',async()=>{
 const dir='tests/fixtures/uxml/pts-reviewed-finite-holddown/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),s=await setup(raw),opts={confirmed:true,reviewedFlexibleSource:true};
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);assert.deepEqual(p.request.baseSettings.contacts.map(q=>[q.id,q.axis,q.sign,q.gapMm,q.normalStiffnessNPerMm]),[['N2:Z:-1','z',1,.25,500],['N2:Z:1','z',-1,.4,500],['N3:Z:-1','z',1,.75,1100],['N3:Z:1','z',-1,.5,1100]]);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.equal(r.engineeringQualified,false);
 let signed=0,range=0,faceValues=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(o.caseStatus,'CALCULATED');assert.equal(c.frameStatus,o.frameStatus);near(c.knownMassKg,o.massKg,1e-7);
  for(const [id,a] of Object.entries(o.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);signed++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);signed++;});}
  for(const [id,a] of Object.entries(o.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);signed++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);signed++;}}
  for(const [id,node,mode,R,g,k,E] of o.faces){const b=c.faces.find(x=>x.id===id),q=p.request.baseSettings.contacts.find(x=>x.id===id);assert.equal(b.nodeId,node);assert.equal(b.mode,mode);near(b.normalReactionN,R,1e-5);near(b.clearanceMm,g,1e-7);near(b.normalStiffnessNPerMm,k,1e-9);near(b.normalSpringEnergyNmm,E,1e-6);near(b.compressionMm,Math.max(0,-g),1e-7);near(b.normalReactionN,k*b.compressionMm,1e-5);near(b.clearanceMm,q.gapMm+q.sign*c.nodes[node].displacement[2],1e-7);near(b.normalSpringEnergyNmm,.5*k*b.compressionMm**2,1e-6);near(b.signedForceN[2],q.sign*R,1e-5);faceValues+=9;}
 }
 for(const [id,z] of Object.entries(oracle.ranges)){const a=r.result.ranges[id];for(const [mid,v] of Object.entries(z.members)){near(a.members[mid],v,1e-6);range++;const lo=oracle.cases[z.from].members[mid][1],hi=oracle.cases[z.to].members[mid][1];hi.forEach((x,i)=>{near(a.localEndForceRanges[mid][i],x-lo[i],i%6<3?1e-5:.01);range++;});}}
 assert.equal(signed,480);assert.equal(range,117);assert.equal(faceValues,180);assert.ok(r.result.cases.find(c=>c.id==='OPE2').faces.find(f=>f.id==='N3:Z:1').signedForceN[2]<0);assert.ok(r.result.cases.find(c=>c.id==='OPE1').faces.find(f=>f.id==='N3:Z:-1').signedForceN[2]>0);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
 const {reviewedNativeSupport}=await import('../src/3d-analysis/run/ptsNativeReviewedSupports.js');const a=p.request.geometry.nodes.find(n=>n.id==='N2');
 for(const edit of [q=>q.normalStiffnessNPerMm=0,q=>q.normalStiffnessNPerMm=-1,q=>q.normalStiffnessNPerMm=null,q=>q.normalStiffnessNPerMm=Infinity,q=>q.sign=-1,q=>q.frictionCoefficient=.2,q=>q.tangentialStiffnessNPerMm=20,q=>q.gapMm=.5,q=>q.normalStiffnessNPerMm=1000,q=>q.bilateral=true]){const b=structuredClone(a);edit(b.meta.contacts[0]);assert.throws(()=>reviewedNativeSupport(b));}
 for(const edit of [q=>q.normalReactionN+=10,q=>q.normalStiffnessNPerMm+=100,q=>q.normalSpringEnergyNmm+=1,q=>q.normal[2]*=-1]){const bad=await runPtsNativeProjectCases({readState:()=>s,options:opts,run:async req=>{const v=await runNativeGuideWorker(req);edit(v.run.results.cases.OPE1.frame.results.contact.records[0]);return v;}});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);}
});

test('exact modern compound REST_STOP and REST_GUIDE_STOP original AUTO frames and signed face closure',async()=>{
 const dir='tests/fixtures/uxml/pts-reviewed-compound-stop/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),s=await setup(raw),opts={confirmed:true,reviewedFlexibleSource:true};
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);assert.deepEqual(p.request.baseSettings.contacts.map(q=>[q.id,q.axis,q.sign,q.gapMm]),[['N2:Z:-1','z',1,.25],['N2:X:-1','x',1,1],['N2:X:1','x',-1,2],['N3:Z:-1','z',1,1],['N3:Y:-1','y',1,.6],['N3:Y:1','y',-1,.8],['N3:X:-1','x',1,2],['N3:X:1','x',-1,4.5]]);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.equal(r.engineeringQualified,false);
 let signed=0,range=0,faceValues=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(o.caseStatus,'CALCULATED');assert.equal(c.frameStatus,o.frameStatus);near(c.knownMassKg,o.massKg,1e-7);
  for(const [id,a] of Object.entries(o.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);signed++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);signed++;});}
  for(const [id,a] of Object.entries(o.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);signed++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);signed++;}}
  for(const [id,node,mode,R,g] of o.faces){const b=c.faces.find(x=>x.id===id),q=p.request.baseSettings.contacts.find(x=>x.id===id),i=['x','y','z'].indexOf(q.axis);assert.equal(b.nodeId,node);assert.equal(b.mode,mode);near(b.normalReactionN,R,1e-5);near(b.clearanceMm,g,1e-7);near(b.clearanceMm,q.gapMm+q.sign*c.nodes[node].displacement[i],1e-7);near(b.signedForceN[i],q.sign*R,1e-5);near(b.normalReactionN*b.clearanceMm,0,1e-4);faceValues+=5;}
  for(const node of ['N2','N3'])for(const i of [0,1,2]){near(c.nodes[node].reaction[i],c.faces.filter(f=>f.nodeId===node).reduce((v,f)=>v+f.signedForceN[i],0),1e-5);faceValues++;}

 }
 for(const [id,z] of Object.entries(oracle.ranges)){const a=r.result.ranges[id];for(const [mid,v] of Object.entries(z.members)){near(a.members[mid],v,1e-6);range++;const lo=oracle.cases[z.from].members[mid][1],hi=oracle.cases[z.to].members[mid][1];hi.forEach((x,i)=>{near(a.localEndForceRanges[mid][i],x-lo[i],i%6<3?1e-5:.01);range++;});}}
 assert.equal(signed,480);assert.equal(range,117);assert.equal(faceValues,230);assert.ok(r.result.cases.find(c=>c.id==='OPE2').faces.find(f=>f.id==='N2:X:1').signedForceN[0]<0);assert.ok(r.result.cases.find(c=>c.id==='SUS').faces.find(f=>f.id==='N2:X:1').mode==='OPEN');assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
 const {reviewedNativeSupport}=await import('../src/3d-analysis/run/ptsNativeReviewedSupports.js');const a=p.request.geometry.nodes.find(n=>n.id==='N2');
 for(const edit of [q=>q.meta.contacts[0].sign=-1,q=>q.meta.contacts[1].frictionCoefficient=.2,q=>q.meta.contacts[1].normalStiffnessNPerMm=100,q=>q.meta.contacts[1].gapMm=0,q=>q.meta.contacts[2].id='wrong',q=>q.meta.isoSupport.clearances[1].axis='Y',q=>q.meta.isoSupport.clearances[1].role='guide',q=>q.meta.sketcherSupport.restraint.x=true]){const b=structuredClone(a);edit(b);assert.throws(()=>reviewedNativeSupport(b));}
 for(const edit of [q=>q.normalReactionN+=10,q=>q.normalStiffnessNPerMm+=100,q=>q.mode='OPEN',q=>q.normal[2]*=-1]){const bad=await runPtsNativeProjectCases({readState:()=>s,options:opts,run:async req=>{const v=await runNativeGuideWorker(req);edit(v.run.results.cases.OPE1.frame.results.contact.records[0]);return v;}});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);}
});


test('actual original 45-degree welding bend and pressure-corrected applied factor trace through separate pinned source worker',async()=>{
 const dir='tests/fixtures/uxml/pts-reviewed-source-45-bend/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),s=await setup(raw),opts={confirmed:true,reviewedFlexibleSource:true,sourceBendFactors:true};
 assert.equal(preparePtsNativeProjectCases(s,{confirmed:true,reviewedFlexibleSource:true}).status,'NOT_QUALIFIED');
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);assert.equal(p.sourceBend,true);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_SOURCE_BEND_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.equal(r.engineeringQualified,false);assert.equal(r.receipt.engine.repo,'reallakshman19/PipingTools_Analysis');
 let signed=0,range=0,factors=0,mass=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(o.caseStatus,'CALCULATED');assert.equal(c.frameStatus,o.frameStatus);near(c.knownMassKg,o.massKg,1e-7);mass++;
  for(const [id,a] of Object.entries(o.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);signed++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);signed++;});}
  for(const [id,a] of Object.entries(o.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);signed++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);signed++;}}
  const f=c.sourceBendFactors.S3;near(f.angleDeg,45,1e-8);near(f.radiusMm,300,1e-8);assert.equal(f.engineeringQualified,false);assert.deepEqual(f.children.sort(),Object.keys(o.factors).sort());assert.equal(f.rigidEnds,0);
  for(const x of f.childFactors){const e=o.factors[x.id];assert.equal(x.method,e.factors.method);assert.equal(x.rigidEnds,e.factors.rigidEnds);assert.equal(x.pressureCorrection,e.factors.pressureCorrection);for(const [got,expected] of [[x.h,e.factors.h],[x.pressureMPa,e.factors.pressureMPa],[x.modulusMPa,e.factors.modulusMPa],[x.kIn,e.k.inPlane],[x.kOut,e.k.outOfPlane],[x.sifIn,e.sif.z],[x.sifOut,e.sif.y]]){near(got,expected,1e-7);factors++;}}
 }
 for(const [id,z] of Object.entries(oracle.ranges)){const a=r.result.ranges[id];for(const [mid,v] of Object.entries(z.members)){near(a.members[mid],v,1e-6);range++;const lo=oracle.cases[z.from].members[mid][1],hi=oracle.cases[z.to].members[mid][1];hi.forEach((x,i)=>{near(a.localEndForceRanges[mid][i],x-lo[i],i%6<3?1e-5:.01);range++;});}}
 assert.equal(signed,1200);assert.equal(range,468);assert.equal(factors,350);assert.equal(mass,5);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
 const {runReviewedSourceBendCases}=await import('../src/3d-analysis/run/ptsReviewedSourceBend.js');
 for(const edit of [e=>e.bendFactors.rigidEnds=1,e=>e.appliedFlexibility.inPlane=1,e=>e.sectionRecovery.bendingFactors.z=1,e=>e.bendFactors.pressureMPa=0]){const bad=await runPtsNativeProjectCases({readState:()=>s,options:opts,run:async(_,req)=>{const v=await runReviewedSourceBendCases(req);edit(v.run.results.cases.OPE1.frame.results.elementResults['S3::arc:1']);return v;}});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);}
 for(const extra of [{allowableReference:true},{localSolidReview:{}},{taperClearanceMm:5},{ope2Group:{}}])assert.equal(preparePtsNativeProjectCases(s,{...opts,...extra}).status,'NOT_QUALIFIED');
});

test('actual original 90-degree welding bend uncorrected factor trace through separate pinned source worker',async()=>{
 const dir='tests/fixtures/uxml/pts-reviewed-source-90-welding-bend/',raw=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(dir+'source-oracle.json','utf8')),s=await setup(raw),opts={confirmed:true,reviewedFlexibleSource:true,sourceBendFactors:true};
 assert.equal(preparePtsNativeProjectCases(s,{confirmed:true,reviewedFlexibleSource:true}).status,'NOT_QUALIFIED');
 const p=preparePtsNativeProjectCases(s,opts);assert.equal(p.status,'READY',p.message);assert.equal(p.sourceBend,true);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_SOURCE_BEND_FRAMES_ONLY',r.message);assert.equal(r.receipt.sourceSha256,oracle.nativeSha256);assert.equal(r.engineeringQualified,false);assert.equal(r.receipt.engine.repo,'reallakshman19/PipingTools_Analysis');
 let signed=0,range=0,factors=0,mass=0;
 for(const c of r.result.cases){const o=oracle.cases[c.id];assert.equal(o.caseStatus,'CALCULATED');assert.equal(c.frameStatus,o.frameStatus);near(c.knownMassKg,o.massKg,1e-7);mass++;
  for(const [id,a] of Object.entries(o.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);signed++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);signed++;});}
  for(const [id,a] of Object.entries(o.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);signed++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);signed++;}}
  const f=c.sourceBendFactors.S3;near(f.angleDeg,90,1e-8);near(f.radiusMm,300,1e-8);assert.equal(f.engineeringQualified,false);assert.deepEqual(f.children.sort(),Object.keys(o.factors).sort());assert.equal(f.rigidEnds,0);
  for(const x of f.childFactors){const e=o.factors[x.id];assert.equal(x.method,e.factors.method);assert.equal(x.rigidEnds,e.factors.rigidEnds);assert.equal(x.pressureCorrection,e.factors.pressureCorrection);assert.equal(x.pressureMPa,null);assert.equal(x.modulusMPa,null);for(const [got,expected] of [[x.h,e.factors.h],[x.kIn,e.k.inPlane],[x.kOut,e.k.outOfPlane],[x.sifIn,e.sif.z],[x.sifOut,e.sif.y]]){near(got,expected,1e-7);factors++;}}
 }
 for(const [id,z] of Object.entries(oracle.ranges)){const a=r.result.ranges[id];for(const [mid,v] of Object.entries(z.members)){near(a.members[mid],v,1e-6);range++;const lo=oracle.cases[z.from].members[mid][1],hi=oracle.cases[z.to].members[mid][1];hi.forEach((x,i)=>{near(a.localEndForceRanges[mid][i],x-lo[i],i%6<3?1e-5:.01);range++;});}}
 assert.equal(signed,1840);assert.equal(range,780);assert.equal(factors,450);assert.equal(mass,5);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
 const {runReviewedSourceBendCases}=await import('../src/3d-analysis/run/ptsReviewedSourceBend.js');
 for(const edit of [e=>e.bendFactors.rigidEnds=1,e=>e.appliedFlexibility.inPlane=1,e=>e.sectionRecovery.bendingFactors.z=1,e=>e.bendFactors.pressureCorrection='YES']){const bad=await runPtsNativeProjectCases({readState:()=>s,options:opts,run:async(_,req)=>{const v=await runReviewedSourceBendCases(req);edit(v.run.results.cases.OPE1.frame.results.elementResults['S3::arc:1']);return v;}});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);}
 for(const extra of [{allowableReference:true},{localSolidReview:{}},{taperClearanceMm:5},{ope2Group:{}}])assert.equal(preparePtsNativeProjectCases(s,{...opts,...extra}).status,'NOT_QUALIFIED');
});
