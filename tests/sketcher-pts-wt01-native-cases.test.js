import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import {Worker} from 'node:worker_threads';
import {fromUxmlXml} from '../src/core/pcd/pcdApi.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {preparePtsWt01NativeCases,runPtsWt01NativeCases,WT01_PROVISIONAL_NATIVE_SHA} from '../src/3d-analysis/run/ptsWt01NativeCases.js';import {runNativeGuideWorker} from '../src/3d-analysis/run/ptsNativeGuideCases.js';
const base='tests/fixtures/uxml/pts-wt01-provisional/',raw=fs.readFileSync(base+'native-project.uxml','utf8'),ref=JSON.parse(fs.readFileSync(base+'source-oracle.json','utf8')),options={confirmed:true};
const near=(a,b,abs)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(abs,1e-7*Math.abs(b)),a+' != '+b);
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
async function setup(text=raw){assert.ok(useSketchStore.getState().applySourceImport(prepareSourceImport('uxml',text)));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();return useAnalysisStore.getState();}
test('WT01 provisional exact archived geometry and source laws; native PCD actual same-source worker 6000 signed mechanical metrics and 35 owner mass rows',async()=>{
 assert.equal(createHash('sha256').update(raw).digest('hex'),WT01_PROVISIONAL_NATIVE_SHA);assert.equal(ref.nativeSha256,WT01_PROVISIONAL_NATIVE_SHA);
 const g=fromUxmlXml(raw),state=await setup();assert.equal(Object.keys(state.nodes).length,40);assert.equal(state.segments.length,39);
 for(const x of g.anchors)assert.deepEqual(state.nodes[x.id].pos,x.point);
 for(const x of g.segments){const m=state.segments.find(s=>s.id===x.id);assert.equal(m.startNode,x.startAnchorId);assert.equal(m.endNode,x.endAnchorId);assert.equal(m.compType,x.type);assert.deepEqual(m.rawProperties.ptsNativeMember,x);}
 const p=preparePtsWt01NativeCases(state,options);assert.equal(p.status,'READY',p.message);
 const r=await runPtsWt01NativeCases({readState:useAnalysisStore.getState,options,workerFactory:worker});assert.equal(r.status,'PARTIAL_KNOWN_LOADS',r.message);assert.equal(r.receipt.engine.repo,'reallakshman19/PipeComponentData');assert.equal(r.receipt.sourceSha256,WT01_PROVISIONAL_NATIVE_SHA);assert.equal(r.engineeringQualified,false);
 let n=0,m=0;
 for(const c of r.result.cases){const o=ref.cases[c.id];assert.equal(c.status,'PARTIAL');near(c.knownMassKg,o.massKg,1e-7);assert.equal(c.members.length,35);assert.equal(c.members.filter(x=>x.dryUnknown).length,9);
  for(const [id,forces] of Object.entries(o.nodes)){const got=c.nodes[id];forces[0].forEach((v,i)=>{near(got.reaction[i],v,i<3?1e-5:.01);n++;});forces[1].forEach((v,i)=>{near(got.displacement[i],v,i<3?1e-7:1e-8);n++;});}
  assert.deepEqual(Object.keys(c.recovered).sort(),Object.keys(o.members).sort());
  for(const [id,e] of Object.entries(o.members)){const x=c.recovered[id];assert.equal(x.sourceMemberId,e[0]);e[1].forEach((v,i)=>{near(x.localEndForces[i],v,i%6<3?1e-5:.01);m++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(x[k],e[i+2],i<2?1e-6:1e-9);m++;}}
  for(const f of o.faces){const x=c.faces.find(v=>v.id===f[0]);assert.equal(x.nodeId,f[1]);assert.equal(x.mode,f[2]);near(x.normalReactionN,f[3],1e-5);near(x.clearanceMm,f[4],1e-7);}
  for(const x of o.massLedger){const y=c.members.find(m=>m.id===x[0]);assert.equal(y.dryUnknown,x[3]);near(y.knownMassKg,x[1],1e-7);near(y.knownDryKg,x[2],1e-7);near(y.fluidKg,x[4],1e-7);near(y.insulationKg,x[5],1e-7);assert.equal(y.insulationKnown,!x[6]);assert.equal(y.fluidUnknown,x[7]);}
 }
 assert.equal(n,1440);assert.equal(m,4560);assert.equal(useAnalysisStore.getState().overallResult,null);assert.equal(useAnalysisStore.getState().supportLoads,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
});
test('WT01 refuses source tampering, stale state, arbitrary project, extra holds and receipt corruption',async()=>{
 const s=await setup();for(const [state,opt] of [[s,{confirmed:false}],[{...s,verticalAxis:'Y'},options],[{...s,nodes:{...s.nodes,N34:{...s.nodes.N34,spring_N_per_mm:2001}}},options],[{...s,segments:s.segments.map((x,i)=>i?x:{...x,fluidDensity_kg_m3:999})},options],[{...s,sourceCriticalHolds:['Independent HOLD']},options]])assert.equal(preparePtsWt01NativeCases(state,opt).status,'NOT_QUALIFIED');
 const bad=await runPtsWt01NativeCases({readState:()=>s,options,run:async req=>({...await runNativeGuideWorker(req),inputSha256:'bad'})});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);
 let current=s;const stale=await runPtsWt01NativeCases({readState:()=>current,options,run:async req=>{const r=await runNativeGuideWorker(req);current={...s,analysisRevision:s.analysisRevision+1};return r;}});assert.equal(stale.status,'STALE');assert.equal(stale.result,null);
 const c=new AbortController();c.abort();const cancelled=await runPtsWt01NativeCases({readState:()=>s,options,signal:c.signal});assert.equal(cancelled.status,'CANCELLED');
});

for(const variant of ['catalogue','reviewed-owners','all-dry-reviewed'])test(variant+' yields 6000 signed native comparisons',async()=>{
 const reviewedOwners=variant!=='catalogue',allDry=variant==='all-dry-reviewed';const o=JSON.parse(fs.readFileSync(base+variant+'-oracle.json','utf8')),rows=fs.readFileSync('src/3d-analysis/run/data/'+(allDry?'wt01TenCatalogueRows.json':'wt01CatalogueRows.json'),'utf8');assert.equal(createHash('sha256').update(rows).digest('hex'),o.catalogueSha256);
 const s=await setup(reviewedOwners?fs.readFileSync(base+variant+'-project.uxml','utf8'):raw),opts={confirmed:true,catalogueSnapshot:true,reviewedOwnerVariant:reviewedOwners,allDryReviewed:allDry},p=preparePtsWt01NativeCases(s,opts);assert.equal(p.status,'READY',p.message);assert.equal(p.request.baseSettings.componentRows.length,allDry?10:8);
 const r=await runPtsWt01NativeCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'PARTIAL_KNOWN_LOADS',r.message);assert.equal(r.receipt.catalogueSha256,o.catalogueSha256);assert.equal(r.engineeringQualified,false);let comparisons=0;
 for(const c of r.result.cases){const z=o.cases[c.id];near(c.knownMassKg,z.massKg,1e-7);assert.deepEqual(c.members.filter(x=>x.dryUnknown).map(x=>x.id).sort(),(allDry?[]:reviewedOwners?['T1','T2']:['T1','T2','member:S19']).sort());for(const [id,a] of Object.entries(z.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);comparisons++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);comparisons++;});}
  for(const [id,a] of Object.entries(z.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);comparisons++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);comparisons++;}}
  for(const f of z.faces){const b=c.faces.find(x=>x.id===f[0]);assert.equal(b.mode,f[2]);near(b.normalReactionN,f[3],1e-5);near(b.clearanceMm,f[4],1e-7);}
  for(const x of z.massLedger){const y=c.members.find(m=>m.id===x[0]);assert.equal(y.dryUnknown,x[3]);near(y.knownMassKg,x[1],1e-7);near(y.knownDryKg,x[2],1e-7);near(y.fluidKg,x[4],1e-7);near(y.insulationKg,x[5],1e-7);assert.equal(y.insulationKnown,!x[6]);assert.equal(y.fluidUnknown,x[7]);}
  assert.equal(c.members.find(x=>x.id==='member:S25').knownDryKg,.79);assert.equal(c.members.find(x=>x.id==='member:S27').knownDryKg,reviewedOwners?0:.79);if(reviewedOwners)assert.equal(c.members.find(x=>x.id==='member:S19').knownDryKg,144);if(allDry){assert.equal(c.members.find(x=>x.id==='T1').knownDryKg,28);assert.equal(c.members.find(x=>x.id==='T2').knownDryKg,16);}
 }
 assert.equal(comparisons,6000);assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
});

test('separate synthetic WT01 complete mass: 6468 signed source-native comparisons, hydro density recomputed, all 35 physical owner rows known',async()=>{
 const mock=fs.readFileSync(base+'explicit-mass-mock-project.uxml','utf8'),o=JSON.parse(fs.readFileSync(base+'explicit-mass-mock-oracle.json','utf8'));
 const opts={confirmed:true,catalogueSnapshot:true,reviewedOwnerVariant:true,allDryReviewed:true,explicitMassMock:true},s=await setup(mock),p=preparePtsWt01NativeCases(s,opts);assert.equal(p.status,'READY',p.message);
 const r=await runPtsWt01NativeCases({readState:useAnalysisStore.getState,options:opts,workerFactory:worker});assert.equal(r.status,'MASS_COMPLETE_FRAME_PARTIAL',r.message);assert.equal(r.receipt.sourceSha256,o.nativeSha256);assert.equal(r.receipt.catalogueSha256,o.catalogueSha256);assert.equal(r.engineeringQualified,false);let comparisons=0;
 for(const c of r.result.cases){const z=o.cases[c.id];assert.equal(c.frameStatus,z.frameStatus);assert.equal(c.status,z.caseStatus);assert.equal(z.complete,true);near(c.knownMassKg,z.massKg,1e-7);assert.equal(c.members.length,35);assert.ok(c.members.every(x=>!x.dryUnknown&&!x.fluidUnknown&&x.insulationKnown&&x.nativeInsulationKnown));for(const [id,a] of Object.entries(z.nodes)){const b=c.nodes[id];a[0].forEach((v,i)=>{near(b.reaction[i],v,i<3?1e-5:.01);comparisons++;});a[1].forEach((v,i)=>{near(b.displacement[i],v,i<3?1e-7:1e-8);comparisons++;});}
 for(const [id,a] of Object.entries(z.members)){const b=c.recovered[id];assert.equal(b.sourceMemberId,a[0]);a[1].forEach((v,i)=>{near(b.localEndForces[i],v,i%6<3?1e-5:.01);comparisons++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(b[k],a[i+2],i<2?1e-6:1e-9);comparisons++;}}
 assert.deepEqual(Object.keys(c.rigidBodies).sort(),Object.keys(z.rigids).sort());assert.deepEqual([...c.pressureWarnings].sort(),[...z.pressureWarnings].sort());
 for(const [id,a] of Object.entries(z.rigids)){const b=c.rigidBodies[id];for(const [i,k] of ['dryKg','fluidKg','insulationKg','totalKg'].entries()){near(b[k],a[i],1e-7);comparisons++;}for(const [i,k] of ['centerMm','forceAtRootN','momentAtRootNmm'].entries())a[i+4].forEach((v,j)=>{near(b[k][j],v,i===2?.01:i===1?1e-5:1e-7);comparisons++;});}
 for(const f of z.faces){const b=c.faces.find(x=>x.id===f[0]);assert.equal(b.mode,f[2]);near(b.normalReactionN,f[3],1e-5);near(b.clearanceMm,f[4],1e-7);}
 for(const x of z.massLedger){const y=c.members.find(m=>m.id===x[0]);assert.equal(y.dryUnknown,x[3]);near(y.knownMassKg,x[1],1e-7);near(y.knownDryKg,x[2],1e-7);near(y.fluidKg,x[4],1e-7);near(y.insulationKg,x[5],1e-7);assert.equal(y.insulationKnown,!x[6]);assert.equal(y.fluidUnknown,x[7]);}
 assert.equal(c.members.find(x=>x.id==='T1').knownDryKg,28);assert.equal(c.members.find(x=>x.id==='T2').knownDryKg,16);assert.equal(c.members.find(x=>x.id==='member:S27').knownMassKg,0);
 }
 assert.equal(comparisons,6468);
 assert.ok(r.result.cases.find(x=>x.id==='HYD').knownMassKg>r.result.cases.find(x=>x.id==='SUS').knownMassKg);
 assert.equal(useAnalysisStore.getState().overallResult,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
 const original=await setup(fs.readFileSync(base+'all-dry-reviewed-project.uxml','utf8'));assert.equal(preparePtsWt01NativeCases(original,opts).status,'NOT_QUALIFIED');
});
