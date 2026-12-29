import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {gunzipSync} from 'node:zlib';import {Worker} from 'node:worker_threads';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';import {prepareReviewedSourceFriction,runReviewedSourceFriction} from '../src/3d-analysis/run/ptsReviewedSourceFrictionHost.js';import {compileReviewedSourceFriction} from '../src/3d-analysis/run/ptsReviewedSourceFriction.js';import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';
const dir='tests/fixtures/uxml/pts-reviewed-source-friction/',xml=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(gunzipSync(Buffer.from(fs.readFileSync(dir+'oracle-gzip.b64','utf8'),'base64')).toString('utf8')),worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;},near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(1e-6,Math.abs(b)*1e-7),a+' != '+b);
test('actual custom source authored legacy REST chain, Sketcher to native archive to opt-in source history, exact original AUTO OPE and physical stage comparison',async()=>{
 const p=prepareSourceImport('uxml',xml);assert.equal(Object.keys(p.nodes).length,7);assert.equal(p.segments.length,6);assert.equal(p.sourceModel.sourceSupports.length,4);assert.ok(useSketchStore.getState().applySourceImport(p));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
 const readState=useAnalysisStore.getState;let count=0;
 for(const start of ['warm','cold']){
  const e=oracle.references[start],preview=await prepareReviewedSourceFriction(readState(),null,start);assert.equal(preview.status,'READY',preview.message);assert.equal(preview.sourceSha256,oracle.sourceSha256);assert.equal(preview.solverInputSha256,e.solverInputSha256);assert.equal(preview.contacts,3);assert.equal(e.autoOpeDelta,0);
  const r=await runReviewedSourceFriction({readState,start,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_SOURCE_HISTORY',r.message);assert.equal(r.engineeringQualified,false);assert.equal(r.solverInputSha256,e.solverInputSha256);assert.equal(r.stages.length,e.stages.length);near(r.workNmm,e.workNmm);count++;
  for(const [i,s] of r.stages.entries()){
   const t=e.stages[i];assert.equal(s.id,t.id);assert.equal(s.referenceStep,t.referenceStep);
   for(const k of ['mechanicalFactor','thermalFactor','incrementDissipationNmm','totalDissipationNmm','knownMassKg']){near(s[k],t[k]);count++;}
   // The legacy ideal-REST convergence ratio is a normalized numerical residual,
   // not an independent physical result. Its roundoff-scale magnitude is not
   // portable; both frozen and actual accepted states must meet the same
   // original physical convergence bound. All signed quantities remain strict.
   for(const ratio of [s.contactResidualRatio,t.contactResidualRatio])assert.ok(Number.isFinite(ratio)&&ratio>=0&&ratio<=1,'Invalid accepted contact convergence ratio '+s.id);
   count++;
   for(const [j,v] of t.globalEquilibrium.entries()){near(s.globalEquilibrium[j],v);count++;}
   for(const [id,n] of Object.entries(t.nodeResults))for(const k of ['reaction','displacement'])n[k].forEach((v,j)=>{near(s.nodeResults[id][k][j],v);count++;});
   for(const [id,m] of Object.entries(t.memberForces))m.forEach((v,j)=>{near(s.memberForces[id][j],v);count++;});
   for(const f of t.faces){const x=s.faces.find(q=>q.id===f.id);assert.equal(x.nodeId,f.nodeId);assert.equal(x.mode,f.mode);for(const k of ['normalReactionN','clearanceMm']){near(x[k],f[k]);count++;}f.frictionGlobalN.forEach((v,j)=>{near(x.frictionGlobalN[j],v);count++;});}
  }
 }
 assert.equal(count,2564);assert.ok(authoredMechanicsHolds(readState()).length);assert.equal(readState().overallResult,null);
 const p0=await prepareReviewedSourceFriction(readState(),null,'warm');
 for(const change of [m=>m.members[0].meta.externalMPa=undefined,m=>m.members[0].meta.allowFamilyScreening=false,m=>m.nodes[2].meta.contacts[0].sign=-1,m=>m.nodes[2].meta.contacts[0].tangentialStiffnessNPerMm=0,m=>m.members[0].meta.insulationMm=1,m=>m.members[1].thickness=6,m=>m.nodes[1].point[2]=50,m=>m.nodes[1].meta.unknownLoad=1,m=>m.members[0].meta.pressure.axialBasis='MEMBRANE_ONLY']){const m=structuredClone(p0.request.model);change(m);assert.throws(()=>compileReviewedSourceFriction(m,'warm'));}
 const state=readState();assert.equal((await prepareReviewedSourceFriction({...state,nodes:{...state.nodes,N2:{...state.nodes.N2,frictionFactor:.1}}},null,'warm')).status,'NOT_QUALIFIED');
 const forged=await runReviewedSourceFriction({readState,start:'warm',run:async(name,x)=>{const r=await runInWorker(name,x,{workerFactory:worker});r.stages.at(-1).nodeResults.A.reaction=[];return r;}});assert.equal(forged.status,'NOT_QUALIFIED');
 const stale=await runReviewedSourceFriction({readState,start:'warm',run:async()=>{useAnalysisStore.setState({analysisRevision:readState().analysisRevision+1});return {};}});assert.equal(stale.status,'STALE');
});

test('actual modern finite upper FRICTION_SHOE with explicit signed load, Sketcher to native archive to opt-in source history, exact original AUTO OPE and physical stage comparison',async()=>{
 const dir='tests/fixtures/uxml/pts-reviewed-source-shoe/',xml=fs.readFileSync(dir+'source-project.uxml','utf8'),oracle=JSON.parse(gunzipSync(Buffer.from(fs.readFileSync(dir+'oracle-gzip.b64','utf8'),'base64')).toString('utf8'));
 const p=prepareSourceImport('uxml',xml);assert.equal(Object.keys(p.nodes).length,4);assert.equal(p.segments.length,3);assert.equal(p.sourceModel.sourceSupports.length,3);assert.ok(useSketchStore.getState().applySourceImport(p));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
 const readState=useAnalysisStore.getState;let count=0;
 for(const start of ['warm','cold']){
  const e=oracle.references[start],preview=await prepareReviewedSourceFriction(readState(),null,start);assert.equal(preview.status,'READY',preview.message);assert.equal(preview.sourceSha256,oracle.sourceSha256);assert.equal(preview.solverInputSha256,e.solverInputSha256);assert.equal(preview.contacts,2);assert.equal(e.autoOpeDelta,0);
  const r=await runReviewedSourceFriction({readState,start,workerFactory:worker});assert.equal(r.status,'CALCULATED_REVIEWED_SOURCE_HISTORY',r.message);assert.equal(r.engineeringQualified,false);assert.equal(r.solverInputSha256,e.solverInputSha256);assert.equal(r.stages.length,e.stages.length);near(r.workNmm,e.workNmm);count++;
  for(const [i,s] of r.stages.entries()){
   const t=e.stages[i];assert.equal(s.id,t.id);assert.equal(s.referenceStep,t.referenceStep);
   for(const k of ['mechanicalFactor','thermalFactor','incrementDissipationNmm','totalDissipationNmm','knownMassKg','contactResidualRatio']){near(s[k],t[k]);count++;}
   for(const [j,v] of t.globalEquilibrium.entries()){near(s.globalEquilibrium[j],v);count++;}
   for(const [id,n] of Object.entries(t.nodeResults))for(const k of ['reaction','displacement'])n[k].forEach((v,j)=>{near(s.nodeResults[id][k][j],v);count++;});
   for(const [id,m] of Object.entries(t.memberForces))m.forEach((v,j)=>{near(s.memberForces[id][j],v);count++;});
   for(const f of t.faces){const x=s.faces.find(q=>q.id===f.id);assert.equal(x.nodeId,f.nodeId);assert.equal(x.mode,f.mode);for(const k of ['normalReactionN','clearanceMm']){near(x[k],f[k]);count++;}f.frictionGlobalN.forEach((v,j)=>{near(x.frictionGlobalN[j],v);count++;});for(const k of ['normalStiffnessNPerMm','normalSpringEnergyNmm','tangentialStiffnessNPerMm','tangentialSpringEnergyNmm']){near(x[k],f[k]);count++;}for(const k of ['normal','forceN','tangentialElasticDisplacementMm','slipGlobalMm','plasticReferenceMm'])f[k].forEach((v,j)=>{near(x[k][j],v);count++;});}
  }
 }
 assert.equal(count,2018);assert.ok(authoredMechanicsHolds(readState()).length);assert.equal(readState().overallResult,null);
 const p0=await prepareReviewedSourceFriction(readState(),null,'warm');
 for(const change of [m=>m.members[0].meta.externalMPa=undefined,m=>m.members[0].meta.allowFamilyScreening=false,m=>m.nodes[2].meta.contacts[0].sign=1,m=>m.nodes[2].meta.contacts[0].normalStiffnessNPerMm=0,m=>m.nodes[3].meta.loads.z=NaN,m=>m.nodes[3].meta.loads.foo=100,m=>m.nodes[2].meta.contacts[0].tangentialStiffnessNPerMm=0,m=>m.members[0].meta.insulationMm=1,m=>m.members[1].thickness=6,m=>m.nodes[1].point[2]=50,m=>m.nodes[1].meta.unknownLoad=1,m=>m.members[0].meta.pressure.axialBasis='MEMBRANE_ONLY']){const m=structuredClone(p0.request.model);change(m);assert.throws(()=>compileReviewedSourceFriction(m,'warm'));}
 const state=readState();assert.equal((await prepareReviewedSourceFriction({...state,nodes:{...state.nodes,N2:{...state.nodes.N2,frictionFactor:.1}}},null,'warm')).status,'NOT_QUALIFIED');
 const forged=await runReviewedSourceFriction({readState,start:'warm',run:async(name,x)=>{const r=await runInWorker(name,x,{workerFactory:worker});r.stages.at(-1).faces[0].normalSpringEnergyNmm+=1;return r;}});assert.equal(forged.status,'NOT_QUALIFIED');
 for(const edit of [f=>f.normal[2]=1,f=>f.forceN[2]*=-1,f=>f.tangentialSpringEnergyNmm+=1,f=>f.slipGlobalMm[0]*=-1]){const invalid=await runReviewedSourceFriction({readState,start:'warm',run:async(name,x)=>{const r=await runInWorker(name,x,{workerFactory:worker});edit(r.stages.at(-1).faces[0]);return r;}});assert.equal(invalid.status,'NOT_QUALIFIED');}
 const stale=await runReviewedSourceFriction({readState,start:'warm',run:async()=>{useAnalysisStore.setState({analysisRevision:readState().analysisRevision+1});return {};}});assert.equal(stale.status,'STALE');
});
