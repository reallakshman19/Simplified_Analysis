import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import {PTS_ISO_INPUT_SCHEMA,PTS_ISO_UPSTREAM,PTS_ISO_DIAGNOSTIC_IDS,ptsIso3dSolverIds,runPtsIsoDiagnostic} from '../src/core/ptsIso3d/ptsIso3dApi.js';
import {runTaskInline} from '../src/3d-analysis/run/tasks.js';
import {runInWorker,isCancelled} from '../src/3d-analysis/run/runInWorker.js';
import {runPtsCalcWeightDiagnostic} from '../src/3d-analysis/run/ptsIsoCalcDiagnostic.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {integratedCases,integratedComparisons} from './fixtures/pts-iso3d/eb20-multicontact-project.mjs';

function actualWorker(){
 const worker=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'});
 const proxy={postMessage:x=>worker.postMessage(x),terminate:()=>worker.terminate()};
 worker.on('message',data=>proxy.onmessage?.({data}));
 worker.on('error',error=>proxy.onerror?.(error));
 return proxy;
}
const geometry=()=>({unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:2000,y:0,z:0,restraint:'FREE'}],segments:[{id:'P',startNodeId:'A',endNodeId:'B',type:'PIPE',diameter:114.3,thickness:6.02,material:'Carbon Steel',meta:{densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0}}]});
const settings=()=>({modulusMPa:200000,poisson:0.3,thermalEnabled:false,pressureMPa:0,accelerationMmS2:[0,0,0],nodeOverrides:{B:{loads:{z:-1000}}}});
const frameRequest=()=>({schema:PTS_ISO_INPUT_SCHEMA,methodId:'spatial-frame-3d',scope:{kind:'INDEPENDENT_DIAGNOSTIC',id:'signed-hand'},input:{geometry:geometry(),settings:settings()}});
const close=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' != '+b);
const task='pts-iso-solver-diagnostic';

test('SM02 exact isolate provenance, frozen test hashes and exposed registry IDs',async()=>{
 const manifest=JSON.parse(readFileSync(new URL('../src/vendors/pts-iso3d/VENDOR-MANIFEST.json',import.meta.url)));
 assert.equal(manifest.upstreamCommit,PTS_ISO_UPSTREAM.commit);assert.equal(manifest.treeSha256,PTS_ISO_UPSTREAM.vendorTreeSha256);
 assert.equal(PTS_ISO_UPSTREAM.baseVendorTreeSha256,'37c7f7ef00546f8d0939dec6ebabee9925fa12c2784a03d1c889b2cf95cb71ee');
 assert.equal(manifest.fileCount,140);assert.equal(manifest.fileCount,PTS_ISO_UPSTREAM.vendorFileCount);
 assert.equal(manifest.localSynchronizedPatches.at(-1).sourceTree,PTS_ISO_UPSTREAM.synchronizedSourceTree);
 const vendorDir=new URL('../src/vendors/pts-iso3d/',import.meta.url);
 for(const [file,expected] of Object.entries(manifest.fileHashes))assert.equal(createHash('sha256').update(readFileSync(new URL(file,vendorDir),'utf8').replace(/\r\n/g,'\n')).digest('hex'),expected,file);
 assert.equal(Object.keys(manifest.fileHashes).length,manifest.fileCount);
 const all=await ptsIso3dSolverIds();assert.deepEqual(all,['branch-screening','contact-history','equipment-loads','gc3d-cantilever','modal-frame-3d','physical-flexibility-3d','physical-flexibility-cases','piping-load-cases','piping-stress-project','response-spectrum-3d','simplified-2d','spatial-frame-3d','straight-pipe-pressure-design']);
 assert.deepEqual(PTS_ISO_DIAGNOSTIC_IDS,['spatial-frame-3d','contact-history']);
 const fixtureDir=new URL('./fixtures/pts-iso3d/',import.meta.url);
 for(const line of readFileSync(new URL('SHA256SUMS',fixtureDir),'utf8').trim().split('\n')){
  const [expected,file]=line.split(/\s+/);
  assert.equal(createHash('sha256').update(readFileSync(new URL(file,fixtureDir))).digest('hex'),expected);
 }
});
test('SM02 signed cantilever hand case, direct, inline and real worker exact parity',async()=>{
 const req=frameRequest(),before=structuredClone(req);
 const direct=await runPtsIsoDiagnostic(req),inline=await runTaskInline(task,req),worker=await runInWorker(task,req,{workerFactory:actualWorker});
 assert.deepEqual(req,before);assert.deepEqual(inline,direct);assert.deepEqual(worker,direct);
 assert.equal(direct.status,'CALCULATED');assert.equal(direct.engineeringQualified,false);assert.equal(direct.result.results.executionProfile,undefined);
 assert.equal(direct.receipt.authority,'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE');assert.match(direct.receipt.inputSha256,/^[0-9a-f]{64}$/);
 assert.deepEqual(direct.receipt.scope,req.scope);assert.equal(direct.receipt.units.moment,'Nmm');assert.equal(direct.receipt.units.temperature,'degF');
 const R=direct.result.results.nodeResults.A.reaction,n=direct.result.results.nodeResults.B.displacement;
 const D=114.3,d=D-2*6.02,I=Math.PI*(D**4-d**4)/64,L=2000,E=200000,F=-1000;
 close(R[2],-F);close(R[4],F*L);close(n[2],F*L**3/(3*E*I));
 const changed=frameRequest();changed.input.settings.nodeOverrides.B.loads.z=1000;
 const reversed=await runPtsIsoDiagnostic(changed);assert.notEqual(reversed.receipt.inputSha256,direct.receipt.inputSha256);
 close(reversed.result.results.nodeResults.A.reaction[2],F);close(reversed.result.results.nodeResults.B.displacement[2],-n[2]);
});
test('SM02 frozen EB20 all 1,368 reference checks through actual worker entry',async()=>{
 let matched=0;
 for(const {b,expected} of integratedCases()){
  const req={schema:PTS_ISO_INPUT_SCHEMA,methodId:'contact-history',scope:{kind:'REFERENCE_FIXTURE',id:b.id},input:{geometry:b.geometry,baseSettings:b.baseSettings,steps:b.steps}};
  const before=structuredClone(req),out=await runInWorker(task,req,{workerFactory:actualWorker});
  assert.deepEqual(req,before);
  assert.equal(out.status,'CALCULATED',JSON.stringify(out.diagnostics));assert.equal(out.engineeringQualified,false);
  const checks=integratedComparisons(out.result,expected);assert.equal(checks.length,228);
  const failed=checks.filter(x=>!x.passed);assert.deepEqual(failed,[],b.id);matched+=checks.length;
  assert.equal(out.result.results.lastConvergedStep,'STEP6');
 }
 assert.equal(matched,1368);
});
test('SM02 malformed, unsafe, unenabled, unrepresented inputs refuse rather than fall back',async()=>{
 const cases=[
 ['unknown method',r=>r.methodId='piping-load-cases','PTS_METHOD_NOT_ENABLED'],
 ['bad schema',r=>r.schema='older','PTS_INPUT_SCHEMA'],
 ['unbound scope',r=>delete r.scope,'PTS_SCOPE_REQUIRED'],
 ['unit',r=>r.input.geometry.unit='in','PTS_CANONICAL_MM_REQUIRED'],
 ['raw graph',r=>r.input.geometry.components=[],'PTS_CANONICAL_MM_REQUIRED'],
 ['bad coordinate',r=>r.input.geometry.nodes[1].x=NaN,'PTS_NON_PLAIN_INPUT'],
 ['duplicate ID',r=>r.input.geometry.nodes[1].id='A','PTS_INVALID_NODE'],
 ['prototype node ID',r=>r.input.geometry.nodes[1].id='toString','PTS_INVALID_NODE'],
 ['unknown endpoint',r=>r.input.geometry.segments[0].endNodeId='C','PTS_INVALID_MEMBER'],
 ['zero length',r=>r.input.geometry.nodes[1].x=0,'PTS_ZERO_LENGTH'],
 ['missing wall',r=>delete r.input.geometry.segments[0].thickness,'PTS_SECTION_REQUIRED'],
 ['conflicting section',r=>r.input.geometry.segments[0].meta.od_mm=115,'PTS_SECTION_REQUIRED'],
 ['bad bend',r=>r.input.geometry.segments[0].type='ELBOW','PTS_ARC_REQUIRED'],
 ['unknown override',r=>r.input.settings.nodeOverrides.C={loads:{x:1}},'PTS_UNKNOWN_NODE_OVERRIDE'],
 ['force override',r=>r.input.settings.forceRun=true,'PTS_UNSAFE_INPUT_FIELD'],
 ['non-deterministic vendor profiling',r=>r.input.settings.profileExecution=true,'PTS_SETTINGS_REVIEW'],
 ['missing pressure',r=>delete r.input.settings.pressureMPa,'PTS_PRESSURE_BASIS_REQUIRED'],
 ['positive pressure without axial basis',r=>r.input.settings.pressureMPa=2,'PTS_PRESSURE_BASIS_REQUIRED'],
 ['unknown pressure basis',r=>r.input.settings.pressure={internalMPa:0,externalMPa:0,axialBasis:'GUESSED'},'PTS_PRESSURE_BASIS_REQUIRED'],
 ['contradictory pressure',r=>r.input.settings.pressure={internalMPa:3,externalMPa:0,axialBasis:'OPEN_END'},'PTS_PRESSURE_CONFLICT'],
 ['unverified member material',r=>delete r.input.geometry.segments[0].material,'PTS_MATERIAL_REQUIRED'],
 ['missing modulus',r=>delete r.input.settings.modulusMPa,'PTS_CONSTITUTIVE_REQUIRED'],
 ['missing thermal strain',r=>r.input.settings.thermalEnabled=true,'PTS_THERMAL_STRAIN_REQUIRED'],
 ['missing fluid density',r=>delete r.input.geometry.segments[0].meta.fluidDensityKgM3,'PTS_MASS_BASIS_REQUIRED'],
 ['raw support law',r=>r.input.geometry.nodes[1].meta={uxmlSupportRecords:[]},'PTS_RAW_SOURCE_REVIEW'],
 ['source hold',r=>r.input.geometry.diagnostics=[{code:'SOURCE_HOLD',severity:'warn'}],'PTS_GEOMETRY_HOLD'],
 ['unknown contact host',r=>r.input.settings.contacts=[{id:'C',nodeId:'C',axis:'z',sign:1,gapMm:0,frictionCoefficient:0}],'PTS_INVALID_CONTACT'],
 ];
 for(const [label,mutate,code] of cases){
  const req=frameRequest();mutate(req);const out=await runTaskInline(task,req);
  assert.equal(out.status,'NOT_QUALIFIED',label);assert.equal(out.diagnostics[0].code,code,label);assert.equal(out.result,null);assert.equal(out.receipt.inputSha256,null);
 }
 const {b}=integratedCases()[0],arc=structuredClone(b.geometry);
 arc.segments[0].meta.bendRadiusMm*=2;
 const conflict=await runTaskInline(task,{schema:PTS_ISO_INPUT_SCHEMA,methodId:'contact-history',scope:{kind:'REFERENCE_FIXTURE',id:'ARC-CONFLICT'},input:{geometry:arc,baseSettings:b.baseSettings,steps:b.steps}});
 assert.equal(conflict.status,'NOT_QUALIFIED');assert.equal(conflict.diagnostics[0].code,'PTS_ARC_CONFLICT');assert.equal(conflict.result,null);
});
test('SM02 pre-abort and actual worker cancellation reject',async()=>{
 const before=new AbortController();before.abort();
 await assert.rejects(runInWorker(task,frameRequest(),{signal:before.signal,workerFactory:actualWorker}),isCancelled);
 const during=new AbortController(),run=runInWorker(task,frameRequest(),{signal:during.signal,workerFactory:actualWorker});during.abort();
 await assert.rejects(run,isCancelled);
});
function nativeFreeCantilever(){
 const s=useAnalysisStore.getState();
 s.importFromSketcher({A:{pos:[0,0,0],type:'anchor'},B:{pos:[2000,0,0],type:'free'}},[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',pipe:{od_mm:114.3,wall_mm:6.02,material:'Carbon Steel',materialDensity_kg_m3:7850},contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0}}}]);
 // Explicitly resolve legacy topology-role versus support assignment.
 useAnalysisStore.getState().setNodeSupport('B',{type:'free'});
 return useAnalysisStore.getState();
}
test('SM02 actual source-independent Calc bridge, weight force/moment and unchanged ordinary results/defaults',async()=>{
 const s=nativeFreeCantilever(),nativeReceipt=s.inputReceipt,nativeResult=s.overallResult,nativeMethod=s.calcMethod,nativeSupport=s.supportLoadMethod;
 const out=await runPtsCalcWeightDiagnostic({readState:()=>useAnalysisStore.getState(),modulusMPa:200000,poisson:.3,workerFactory:actualWorker});
 assert.equal(out.status,'CALCULATED',JSON.stringify(out.diagnostics));assert.equal(out.engineeringQualified,false);
 const D=114.3,d=D-2*6.02,L=2000,mass=Math.PI/4*(D**2-d**2)*L*7850/1e9,W=mass*9.80665;
 close(out.result.results.totalMassKg,mass);close(out.result.results.nodeResults.A.reaction[2],W);close(out.result.results.nodeResults.A.reaction[4],-W*L/2);
 const live=useAnalysisStore.getState();assert.equal(live.inputReceipt,nativeReceipt);assert.equal(live.overallResult,nativeResult);assert.equal(live.calcMethod,nativeMethod);assert.equal(live.supportLoadMethod,nativeSupport);
 assert.equal(out.receipt.scope.kind,'CALC_WEIGHT_SNAPSHOT');assert.equal(out.receipt.scope.upAxis,'Z');assert.equal(out.receipt.scopeBinding,'HOST_CHECKED_DIAGNOSTIC_SNAPSHOT');
});
test('SM02 declaration of a forged Calc scope is not a host custody check or publication',async()=>{
 const before=useAnalysisStore.getState(),req=frameRequest();
 req.scope={kind:'CALC_WEIGHT_SNAPSHOT',id:'fake',fingerprint:'3DC-0000000000000000',revision:0,upAxis:'Z',sourceScope:'FULL_MODEL'};
 const out=await runTaskInline(task,req);
 assert.equal(out.receipt.scopeBinding,'DECLARED_UNVERIFIED_CALC_SCOPE');
 assert.equal(out.engineeringQualified,false);
 assert.equal(useAnalysisStore.getState().inputReceipt,before.inputReceipt);
 assert.equal(useAnalysisStore.getState().overallResult,before.overallResult);
});
test('SM02 stale active snapshot suppresses diagnostic result',async()=>{
 let live=nativeFreeCantilever();
 const out=await runPtsCalcWeightDiagnostic({readState:()=>live,modulusMPa:200000,poisson:.3,run:async(t,input)=>{const result=await runTaskInline(t,input);live={...live,analysisRevision:live.analysisRevision+1};return result;}});
 assert.equal(out.status,'STALE');assert.equal(out.result,null);
});
test('SM02 real unresolved WT01 source custody cannot enter PTS worker',async()=>{
 const source=prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8'),{verticalAxis:'Z'});
 const input=buildSketchAnalysisInput(source);
 useAnalysisStore.getState().importFromSketcher(input.nodes,input.segments,{...input.settings,deferRun:true});
 let invoked=false;
 const out=await runPtsCalcWeightDiagnostic({readState:()=>useAnalysisStore.getState(),modulusMPa:200000,poisson:.3,run:()=>{invoked=true;throw Error('must not execute')}});
 assert.equal(out.status,'NOT_QUALIFIED');assert.equal(invoked,false);assert.equal(out.result,null);
 assert.ok(out.diagnostics.some(d=>/S-05/.test(d.message)),JSON.stringify(out.diagnostics));
 assert.ok(out.diagnostics.some(d=>/S-06/.test(d.message)),JSON.stringify(out.diagnostics));
});
