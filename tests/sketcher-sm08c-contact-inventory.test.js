import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAppStore} from '../src/store/appStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {previewAuthoredSupport,commitAuthoredSupport} from '../src/sketcher/commands/authoredSupport.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {previewPtsCalcContactDiagnostic,runPtsCalcContactDiagnostic} from '../src/3d-analysis/run/ptsIsoContactDiagnostic.js';
import {captureCurrentPtsContactBinding} from '../src/diagnostics/ptsContactCurrentBinding.js';
import {projectPtsContactIssueInventory,isCurrentPtsContactLink} from '../src/diagnostics/ptsContactIssueProjection.js';
import {fixtures} from './fixtures/pts-contact/contact-oracle.mjs';
function workerFactory(){
 const worker=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'});
 const proxy={postMessage:x=>worker.postMessage(x),terminate:()=>worker.terminate()};
 worker.on('message',data=>proxy.onmessage?.({data}));worker.on('error',error=>proxy.onerror?.(error));
 return proxy;
}
const readState=()=>useAnalysisStore.getState();
async function fixtureRun(){
 const f=fixtures.find(x=>x.id==='FRICTION-Z-FINITE')??fixtures.find(x=>x.id.endsWith('FINITE')&&x.id.includes('-Z'));
 assert.ok(f);
 useAppStore.getState().setProjectFrame({upAxis:'Z',lengthUnit:'mm'});
 const seed={nodes:{A:{pos:[0,0,0],type:'anchor',supportType:'anchor'},B:{pos:[2000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',pipe:{od_mm:114.3,wall_mm:6.02,material:'Carbon Steel',materialDensity_kg_m3:7850},contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0}}}],history:{past:[],future:[]},interactionMode:'edit',modelRevision:1,interactionEpoch:1,selectedNodeId:'B',selectedSegmentId:null,sourceModel:null,lastImportDiagnostics:[],lastImportLossContract:[]};
 const p=previewAuthoredSupport(seed,{nodeId:'B'},{tag:'SM08C',rows:[{id:'R1',kind:'REST',axis:'Z',negativeGap:0,friction:.3}]},'Z');
 const tx=commitAuthoredSupport(seed,p);assert.ok(tx);useSketchStore.setState({...seed,...tx});assert.ok(pushSketchToCalc());
 const options={path:'HISTORY',modulusMPa:200000,poisson:.3,gravity:'ZERO',pressure:{internalMPa:0,externalMPa:0,axialBasis:'UNSPECIFIED'},reviews:[{nodeId:'B',rowId:'R1',negativeFree:false,positiveFree:true,frictionModel:'FINITE',tangentialStiffnessNPerMm:250000}],stages:f.expected.map(s=>({id:s.id,thermalMode:'OFF',thermalStrain:0,loads:{B:s.loads}}))};
 const prepared=previewPtsCalcContactDiagnostic(readState(),options);assert.equal(prepared.status,'READY');
 const current=await captureCurrentPtsContactBinding(readState,options);assert.ok(current);
 const stableState=readState();let reads=0;assert.equal(await captureCurrentPtsContactBinding(()=>++reads===1?stableState:{...stableState,analysisRevision:stableState.analysisRevision+1},options),null);
 const before=readState().overallResult,out=await runPtsCalcContactDiagnostic({readState,options,workerFactory});assert.equal(out.status,'CALCULATED',JSON.stringify(out.diagnostics));assert.equal(readState().overallResult,before);
 return {f,out,current};
}
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-6, x+' vs '+y);
test('SM08C actual authored support and worker: signed face links, force, slip, dissipation and current identity',async()=>{
 const {f,out,current}=await fixtureRun();
 const projection=projectPtsContactIssueInventory(out,current);
 assert.equal(projection.status,'CALCULATED',projection.reason);
 assert.equal(projection.rows.length,f.expected.length);assert.equal(projection.engineeringQualified,false);
 for(const [i,r] of projection.rows.entries()){
  const e=f.expected[i];assert.equal(r.stageId,e.id);assert.equal(r.sourceEntity,null);assert.equal(r.workingEntity.id,'B');assert.equal(r.authoredControl.rowId,'R1');
  near(r.normalReaction.value,e.normal);near(r.frictionLimit.value,.3*Math.abs(e.normal));
  assert.equal(r.frictionGlobal.unit,'N');r.frictionGlobal.value.forEach((v,j)=>near(v,e.friction[j]));
  assert.equal(r.incrementDissipation.unit,'N·mm');near(r.incrementDissipation.value,e.increment);near(r.springEnergy.value,e.energy);
  assert.ok(isCurrentPtsContactLink(r.link,current));assert.equal(isCurrentPtsContactLink(r.link,{...current,hasAuthoredFace:()=>false}),false);
 }
 for(const stale of [{...current,revision:current.revision+1},{...current,inputSha256:'0'.repeat(64)},null]){
  const result=projectPtsContactIssueInventory(out,stale);assert.equal(result.status,'HISTORICAL');assert.deepEqual(result.rows,[]);
 }
 for(const change of [x=>x.result.stages[0].contacts[0].slipGlobalMm=[NaN,0,0],x=>x.result.faceMap[0].rowId='FORGED',x=>x.receipt.scopeBinding='DECLARED_UNVERIFIED_CALC_SCOPE',x=>x.result.stages[0].contacts[0].frictionGlobalN=[1e8,0,0]]){
  const bad=structuredClone(out);change(bad);assert.equal(projectPtsContactIssueInventory(bad,current).status,'INVALID_RECEIPT');
 }
});
test('SM08C explicit reference receipt: accepted-prefix diagnostics and rejected trial residuals, no raw trial result',async()=>{
 const {out,current}=await fixtureRun(),first=out.result.stages[0],face=out.result.faceMap[0],id=first.id;
 // Explicit SM04-shaped projection contract fixture, not a claimed actual SM04 run.
 const h={schema:'sa-pts-iso-history-receipt/v1',status:'PARTIAL_DIAGNOSTIC',verified:true,engineeringQualified:false,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',acceptedStages:[{id,mechanicalFactor:1,thermalFactor:0,usableForReplay:true,totalDissipationNmm:first.totalDissipationNmm,transitions:first.transitions}],trials:[
  {id,accepted:true,referenceStep:null,mechanicalFactor:1,thermalFactor:0,supports:[{id:face.id,nodeId:face.nodeId,forceResidualN:0,gapResidualMm:0}]},
  {id:'OPE',accepted:false,referenceStep:id,mechanicalFactor:1,thermalFactor:1,stop:'iteration limit',iterations:4,supports:[{id:face.id,nodeId:face.nodeId,forceResidualN:25,gapResidualMm:.002,normalReactionN:999999,issues:[{message:'Force tolerance exceeded'}]}],frame:{reaction:999999}},
 ],checkpoints:[{id,status:'CALCULATED_DIAGNOSTIC'},{id:'OPE',status:'UNAVAILABLE',reason:'Exact target not reached'}],checkpointFrames:{[id]:{results:{contact:{records:first.contacts}}}},lastAcceptedStep:id};
 const shaped={...out,status:'PARTIAL',result:{history:h,faceMap:out.result.faceMap}};
 const p=projectPtsContactIssueInventory(shaped,current);
 assert.equal(p.status,'PARTIAL',p.reason);assert.equal(p.rows.length,2);const rejected=p.rows[1];
 assert.equal(rejected.disposition,'REJECTED_DIAGNOSTIC_ONLY');assert.equal(rejected.forceResidual.value,25);assert.equal(rejected.forceResidual.unit,'N');assert.equal(rejected.gapResidual.value,.002);assert.equal(rejected.gapResidual.unit,'mm');
 assert.equal(rejected.normalReaction.value,null);assert.equal(rejected.frictionGlobal.value,null);assert.equal(rejected.incrementDissipation.value,null);
 assert.equal(p.checkpoints[1].status,'UNAVAILABLE');assert.equal(p.issues.length,2);assert.equal(p.issues[0].severity,'BLOCK');assert.ok(!JSON.stringify(p).includes('999999'));
 for(const change of [x=>x.result.history.verified=false,x=>x.result.history.trials[1].referenceStep='INVENTED',x=>x.result.history.trials[1].supports[0].id='UNKNOWN',x=>x.result.history.trials[1].supports[0].forceResidualN=NaN]){
  const bad=structuredClone(shaped);change(bad);assert.equal(projectPtsContactIssueInventory(bad,current).status,'INVALID_RECEIPT');
 }
});

test('SM08C actual adaptive worker history and real iteration-limit rejection with live signature',async()=>{
 await fixtureRun();
 const options={path:'ADAPTIVE_HISTORY',modulusMPa:200000,poisson:.3,gravity:'ZERO',pressure:{internalMPa:0,externalMPa:0,axialBasis:'UNSPECIFIED'},reviews:[{nodeId:'B',rowId:'R1',negativeFree:false,positiveFree:true,frictionModel:'FINITE',tangentialStiffnessNPerMm:250000}],
  stages:[{id:'SUS',thermalMode:'OFF',thermalStrain:0,loads:{B:{z:-500}}},{id:'OPE',thermalMode:'UNIFORM_STRAIN',thermalStrain:.0003,loads:{B:{z:-500}}}],
  historyControls:{operatingIncrements:null,rampSustained:true,warmStart:true,maxIterations:100,forceToleranceN:1e-6,gapToleranceMm:1e-7,thermalSubsteps:1,refine:true,reverseThermalFactor:-.5,sustainedFriction:true}};
 const binding=async()=>{const b=await captureCurrentPtsContactBinding(readState,options);assert.ok(b);return b;};
 const current=await binding(),before=readState().overallResult;
 const out=await runPtsCalcContactDiagnostic({readState,options,workerFactory});assert.equal(out.status,'CALCULATED',JSON.stringify(out.result?.history?.issues??out.diagnostics));
 const project=projectPtsContactIssueInventory(out,current);assert.equal(project.status,'CALCULATED',project.reason);assert.equal(project.checkpoints.length,5);assert.ok(project.rows.some(r=>r.fullCheckpoint&&r.normalReaction.value!==null));assert.ok(project.rows.every(r=>isCurrentPtsContactLink(r.link,current)));
 options.historyControls={...options.historyControls,maxIterations:1,rampSustained:false,operatingIncrements:1,refine:false,reverseThermalFactor:null};
 const failingBinding=await binding(),fail=await runPtsCalcContactDiagnostic({readState,options,workerFactory});assert.equal(fail.status,'PARTIAL',JSON.stringify(fail.result?.history?.issues??fail.diagnostics));
 const failed=projectPtsContactIssueInventory(fail,failingBinding);assert.equal(failed.status,'PARTIAL',failed.reason);
 const rejected=failed.rows.filter(x=>x.disposition==='REJECTED_DIAGNOSTIC_ONLY');assert.ok(rejected.length);
 assert.ok(rejected.every(r=>r.normalReaction.value===null&&r.frictionGlobal.value===null&&r.slipGlobal.value===null&&r.incrementDissipation.value===null));assert.ok(rejected.some(r=>r.forceResidual.value!==null||r.gapResidual.value!==null));
 assert.equal(projectPtsContactIssueInventory(out,failingBinding).status,'HISTORICAL');assert.equal(readState().overallResult,before);
 const controller=new AbortController();controller.abort();
 const cancelled=await runPtsCalcContactDiagnostic({readState,options,workerFactory,signal:controller.signal});assert.equal(projectPtsContactIssueInventory(cancelled,failingBinding).status,'CANCELLED');assert.deepEqual(projectPtsContactIssueInventory(cancelled,failingBinding).rows,[]);
});
