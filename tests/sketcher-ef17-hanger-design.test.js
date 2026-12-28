import test from 'node:test';import assert from 'node:assert/strict';
import {auxiliaryEnvelope} from './fixtures/uxml/cii14-native-auxiliary-control.mjs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {parseConstantEffortReport,previewCii14HangerDesign,commitCii14HangerDesign} from '../src/sketcher/adapters/cii14HangerDesignReview.js';
import {verifyCii14NativeReview} from '../src/core/geometry/adapters/cii14NativeReview.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {syntheticReport} from './fixtures/uxml/cii14-native-auxiliary-control.mjs';
test('EF17 owner report constant effort is evidence separate from original neutral request; stale preview refused',async()=>{
 const s={...prepareSourceImport('uxml',await auxiliaryEnvelope()),interactionMode:'edit',modelRevision:2,interactionEpoch:1,history:{past:[],future:[]}};
 assert.equal(parseConstantEffortReport(syntheticReport).hotLoadN,87.5);
 assert.equal((await previewCii14HangerDesign(s,syntheticReport,false)).ok,false);
 const p=await previewCii14HangerDesign(s,syntheticReport,true);assert.equal(p.ok,true,p.reason);assert.equal(p.receipt.station,40);assert.deepEqual(p.receipt.proposedHForceN,[0,0,87.5]);assert.equal(p.receipt.proposedSpringRateNPerMm,0);assert.equal(p.receipt.analysisRelease,'BLOCKED');
 const next=commitCii14HangerDesign(s,p);assert.equal(next.sourceModel.rawText,s.sourceModel.rawText);assert.equal(next.sourceModel.cii14GeometryReview.hangerDesignReviews.length,1);assert.equal(next.history.past[0].sourceModel,s.sourceModel);assert.equal(commitCii14HangerDesign({...s,modelRevision:3},p),null);
 assert.equal((await previewCii14HangerDesign({...s,...next},syntheticReport,true)).ok,false);const a=buildSketchAnalysisInput({...s,...next});assert.ok(a.settings.sourceCriticalHolds.length);assert.equal(a.settings.deferRun,true);
});
test('EF17 refuses invalid report, wrong source station, negative effort or nonconstant row',async()=>{
 assert.equal(parseConstantEffortReport(syntheticReport.replace('87.5','-87.5')).ok,false);assert.equal(parseConstantEffortReport(syntheticReport.replace('CONSTANT EFFORT SUPPORT','VARIABLE SPRING')).ok,false);
 const s={...prepareSourceImport('uxml',await auxiliaryEnvelope()),interactionMode:'edit',history:{past:[],future:[]}};
 assert.equal((await previewCii14HangerDesign(s,syntheticReport.replace('40 1','50 1'),true)).ok,false);
});
import {runPtsIsoDiagnostic,PTS_ISO_INPUT_SCHEMA} from '../src/core/ptsIso3d/ptsIso3dApi.js';
import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';
import {Worker} from 'node:worker_threads';
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
test('EF17 fixed constant-effort H force uses pinned direct and actual worker; zero added stiffness and both vertical axes',async()=>{
 const E=200000,D=100,t=5,L=2000,H=87.5,I=Math.PI/64*(D**4-(D-2*t)**4),near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),a+' != '+b);
 for(const [axis,i,moment,sign] of [['y',1,5,-1],['z',2,4,1]]){
  const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,restraint:'FREE'}],segments:[{id:'P',startNodeId:'A',endNodeId:'B',type:'PIPE',diameter:D,thickness:t,material:'Explicit steel',meta:{densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0}}]};
  for(const includeH of [false,true]){
   const force=includeH?H:0;
   const input={schema:PTS_ISO_INPUT_SCHEMA,methodId:'spatial-frame-3d',scope:{kind:'REFERENCE_FIXTURE',id:'constant-effort-'+axis+'-'+(includeH?'on':'off')},input:{geometry,settings:{modulusMPa:E,poisson:.3,thermalEnabled:false,pressureMPa:0,accelerationMmS2:[0,0,0],nodeOverrides:{B:{loads:{[axis]:force}}}}}};
   const d=await runPtsIsoDiagnostic(input),w=await runInWorker('pts-iso-solver-diagnostic',input,{workerFactory:worker});assert.deepEqual(d,w);assert.equal(d.status,'CALCULATED',JSON.stringify(d.diagnostics));const n=d.result.results.nodeResults;near(n.A.reaction[i],-force);near(n.A.reaction[moment],sign*force*L);near(n.B.displacement[i],force*L**3/(3*E*I));assert.equal(d.engineeringQualified,false);
  }
 }
});

test('EF17 original translational law is read-only with explicit one-sided and unit meaning',async()=>{const r=await verifyCii14NativeReview(await auxiliaryEnvelope());const x=r.rows.find(v=>v.type===14);assert.equal(x.translation.typeName,'+Y');assert.equal(x.translation.direction,'POSITIVE_FREE');assert.equal(x.translation.gapMm,0);assert.equal(x.translation.mu,.3);assert.equal(x.translation.stiffnessNPerMm,175127000000);});
