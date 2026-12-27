import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAppStore} from '../src/store/appStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {previewAuthoredSupport,commitAuthoredSupport} from '../src/sketcher/commands/authoredSupport.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {previewPtsCalcContactDiagnostic,runPtsCalcContactDiagnostic} from '../src/3d-analysis/run/ptsIsoContactDiagnostic.js';
import {runTaskInline} from '../src/3d-analysis/run/tasks.js';
import {fixtures} from './fixtures/pts-contact/contact-oracle.mjs';
const store=()=>useAnalysisStore.getState();
function workerFactory(){
 const worker=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'});
 const proxy={postMessage:x=>worker.postMessage(x),terminate:()=>worker.terminate()};
 worker.on('message',data=>proxy.onmessage?.({data}));worker.on('error',error=>proxy.onerror?.(error));
 return proxy;
}
const props={type:'PIPE',pipe:{od_mm:114.3,wall_mm:6.02,material:'Carbon Steel',materialDensity_kg_m3:7850},contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0}};
function authored(fixture,reverse=false){
 const up=fixture.id.includes('-Y')?'Y':'Z',lat=up==='Y'?'Z':'Y';
 useAppStore.getState().setProjectFrame({upAxis:up,lengthUnit:'mm'});
 const seed={nodes:{A:{pos:[0,0,0],type:'anchor',supportType:'anchor'},B:{pos:[2000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:props}],history:{past:[],future:[]},interactionMode:'edit',modelRevision:1,interactionEpoch:1,selectedNodeId:'B',selectedSegmentId:null,sourceModel:null,lastImportDiagnostics:[],lastImportLossContract:[]};
 const rows=fixture.id.startsWith('GAP')?[{id:'R1',kind:'REST',axis:up,negativeGap:.5,friction:0},{id:'R2',kind:'GUIDE',axis:lat,negativeGap:1,positiveGap:2,friction:0}]:[{id:'R1',kind:'REST',axis:up,negativeGap:0,friction:.3}];
 const p=previewAuthoredSupport(seed,{nodeId:'B'},{tag:'T-SM03',rows:reverse?rows.toReversed():rows},up);assert.ok(p);
 const tx=commitAuthoredSupport(seed,p);assert.ok(tx);useSketchStore.setState({...seed,...tx});
 assert.ok(pushSketchToCalc());const reviews=rows.map(row=>({nodeId:'B',rowId:row.id,negativeFree:false,positiveFree:row.positiveGap==null,frictionModel:row.friction===0?'NONE':fixture.id.endsWith('FINITE')?'FINITE':'IDEAL',tangentialStiffnessNPerMm:fixture.id.endsWith('FINITE')?250000:null}));
 return {path:'HISTORY',modulusMPa:200000,poisson:.3,gravity:'ZERO',pressure:{internalMPa:0,externalMPa:0,axialBasis:'UNSPECIFIED'},reviews,stages:fixture.expected.map(s=>({id:s.id,thermalMode:'OFF',thermalStrain:0,loads:{B:s.loads}}))};
}
const near=(a,b,t=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(t,Math.abs(b)*1e-7),a+' vs '+b);
function compareFixture(f,out,order){
 assert.equal(out.status,'CALCULATED',f.id+'/'+order+': '+JSON.stringify(out.diagnostics));assert.equal(out.receipt.scopeBinding,'HOST_CHECKED_DIAGNOSTIC_SNAPSHOT');assert.equal(out.engineeringQualified,false);
 assert.equal(out.result.lastAcceptedStage,f.expected.at(-1).id);assert.equal(out.result.targetReached,true);let total=2;
 for(const e of f.expected){
  const s=out.result.stages.find(s=>s.id===e.id);assert.equal(s.accepted,true);total++;
  e.B.forEach((v,i)=>{near(s.nodeResults.B.displacement[i],v,1e-8);total++;});e.root.forEach((v,i)=>{near(s.nodeResults.A.reaction[i],v,1e-4);total++;});
  const by=new Map(s.contacts.map(r=>[JSON.parse(r.id).join(':'),r]));
  if(e.faces)for(const x of e.faces){const r=by.get(x.id);assert.equal(r.mode,x.mode);near(r.normalReactionN,x.normal);near(r.clearanceMm,x.clearance,1e-8);total+=3;}
  else{const c=s.contacts[0],t=s.transitions[0];assert.equal(c.mode,e.mode);near(c.normalReactionN,e.normal);e.friction.forEach((v,i)=>near(c.frictionGlobalN[i],v));near(s.totalDissipationNmm,e.work,1e-7);near(t.incrementalDissipationNmm,e.increment,1e-7);near(t.tangentialSpringEnergyNmm,e.energy,1e-7);total+=8;if(e.plastic&&e.mode!=='OPEN'){near(t.plasticReferenceMm[0],e.plastic[0],1e-8);total++;}}
 }
 return total;
}
test('SM03 6 analytical fixture histories through actual authored review, Calc host, real worker, both axes and contact orders',async()=>{
 let count=0;
 for(const f of fixtures)for(const reverse of [false,true]){
  const options=authored(f,reverse),before=store(),nativeReceipt=before.inputReceipt,nativeResult=before.overallResult,holds=authoredMechanicsHolds(before);
  const p=previewPtsCalcContactDiagnostic(before,options);assert.equal(p.status,'READY',f.id+' '+JSON.stringify(p.diagnostics));
  const result=await runPtsCalcContactDiagnostic({readState:store,options,workerFactory});count+=compareFixture(f,result,reverse);
  assert.equal(store().inputReceipt,nativeReceipt);assert.equal(store().overallResult,nativeResult);assert.equal(store().calcMethod,before.calcMethod);assert.equal(store().supportLoadMethod,before.supportLoadMethod);assert.deepEqual(authoredMechanicsHolds(store()),holds);
 }
 assert.equal(count,1580);
});
test('SM03 independent case, missing gap/free/friction controls and stale/forged support witness refusal',async()=>{
 const f=fixtures[0],options=authored(f);const one={...options,path:'INDEPENDENT',stages:[options.stages[0]]};const state=store();
 const out=await runPtsCalcContactDiagnostic({readState:store,options:one,workerFactory});assert.equal(out.status,'CALCULATED',JSON.stringify(out.diagnostics));
 for(const mut of [o=>delete o.reviews[0].positiveFree,o=>o.reviews[0].frictionModel='IDEAL',o=>o.reviews[1].negativeFree=true,o=>o.reviews[0].rowId='UNKNOWN',o=>o.pressure=null,o=>o.stages[0].thermalStrain=null]){
  const bad=structuredClone(one);mut(bad);assert.equal(previewPtsCalcContactDiagnostic(state,bad).status,'NOT_QUALIFIED');
 }
 for(const mut of [s=>s.nodes.B.pos[2]+=1,s=>s.archivedSourceSketch.document.nodes.B.meta.authoredSupport.law.rows[0].negativeGap_mm=0,s=>s.nodes.B.rawProperties.sketcherSourceMeta.authoredSupport.station.hostSegmentIds=['bad'],s=>s.archivedSourceSketch.document.sourceModel={format:'uxml'}]){
  const bad=JSON.parse(JSON.stringify(state));mut(bad);assert.equal(previewPtsCalcContactDiagnostic(bad,one).status,'NOT_QUALIFIED');
 }
});

test('SM03 source-bearing WT01 and ASIM staged cannot invoke worker',async()=>{
 const cases=[['uxml',new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url)],['staged',new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url)]];
 for(const [format,file] of cases){
  const raw=readFileSync(file,'utf8'),source=prepareSourceImport(format,format==='staged'?JSON.parse(raw):raw,{verticalAxis:'Z'}),input=buildSketchAnalysisInput(source);
  useAnalysisStore.getState().importFromSketcher(input.nodes,input.segments,{...input.settings,deferRun:true});
  let launched=false;const out=await runPtsCalcContactDiagnostic({readState:store,options:{},run:()=>{launched=true;throw Error('worker must not run');}});
  assert.equal(out.status,'NOT_QUALIFIED');assert.equal(launched,false);assert.equal(out.result,null);
 }
});

test('SM03 cancellation, stale model and corrupt/failed stage cannot publish raw trial or native output',async()=>{
 const options=authored(fixtures[0]),before=store(),read=()=>before;
 const sig=new AbortController();sig.abort();
 assert.equal((await runPtsCalcContactDiagnostic({readState:read,options,signal:sig.signal,workerFactory})).status,'CANCELLED');
 let live=before;
 const stale=await runPtsCalcContactDiagnostic({readState:()=>live,options,run:async(t,i)=>{const r=await runTaskInline(t,i);live={...live,analysisRevision:live.analysisRevision+1};return r;}});
 assert.equal(stale.status,'STALE');assert.equal(stale.result,null);
 const partial=await runPtsCalcContactDiagnostic({readState:read,options,run:async(t,i)=>{const r=await runTaskInline(t,i);r.status='PARTIAL';r.receipt.status='PARTIAL';r.result.results.steps[1].frame.results.contact.converged=false;return r;}});
 assert.equal(partial.status,'PARTIAL');assert.equal(partial.result.targetReached,false);assert.equal(partial.result.lastAcceptedStage,'G1');assert.equal(partial.result.stages.length,1);assert.equal(partial.result.failedStages[0].id,'G2');assert.ok(!Object.hasOwn(partial.result.failedStages[0],'frame'));
 const mismatch=await runPtsCalcContactDiagnostic({readState:read,options,run:async(t,i)=>{const r=await runTaskInline(t,i);r.receipt.inputSha256='invalid';return r;}});assert.equal(mismatch.result,null);assert.equal(mismatch.diagnostics[0].code,'PTS_CONTACT_RECEIPT_MISMATCH');
 assert.equal(store().inputReceipt,before.inputReceipt);assert.equal(store().overallResult,before.overallResult);
});

test('SM03 same-node orthogonal bearing contacts both slide: independent axial equilibrium, signed normals and per-face friction',async()=>{
 const D=114.3,di=D-2*6.02,L=2000,kx=200000*Math.PI*(D*D-di*di)/4/L;
 for(const up of ['Y','Z'])for(const frictionModel of ['IDEAL','FINITE']){
  const lat=up==='Y'?'Z':'Y',u=up.toLowerCase(),v=lat.toLowerCase();
  const fixture=fixtures.find(f=>f.id==='GAP-'+up),options=authored(fixture);
  const s=useSketchStore.getState(),rows=[{id:'R1',kind:'REST',axis:up,negativeGap:0,friction:.3},{id:'R2',kind:'GUIDE',axis:lat,negativeGap:0,friction:.2}];
  const p=previewAuthoredSupport(s,{nodeId:'B',replaceReviewed:true},{tag:'T-SM03',rows},up),tx=commitAuthoredSupport(s,p);assert.ok(tx);
  useSketchStore.setState(tx);assert.ok(pushSketchToCalc());
  const kt=frictionModel==='FINITE'?250000:null;
  options.reviews=rows.map(r=>({nodeId:'B',rowId:r.id,negativeFree:false,positiveFree:true,frictionModel,tangentialStiffnessNPerMm:kt}));
  options.stages=[1600,-1500,2000].map((x,i)=>({id:'C'+(i+1),thermalMode:'OFF',thermalStrain:0,loads:{B:{x,[u]:-1000,[v]:-500}}}));
  const r=await runPtsCalcContactDiagnostic({readState:store,options,workerFactory});
  assert.equal(r.status,'CALCULATED',JSON.stringify(r.diagnostics));
  const refs=[0,0];let totalWork=0;
  for(let i=0;i<3;i++){
   const Fx=options.stages[i].loads.B.x,sign=Math.sign(Fx),x=(Fx-sign*400)/kx,s=r.result.stages[i];
   near(s.nodeResults.B.displacement[0],x,1e-8);near(s.nodeResults.B.displacement[1],0,1e-8);near(s.nodeResults.B.displacement[2],0,1e-8);
   near(s.nodeResults.A.reaction[0],-kx*x,1e-5);for(const j of [1,2,3,4,5])near(s.nodeResults.A.reaction[j],0,1e-4);
   let work=0;for(const [j,N,cap] of [[0,1000,300],[1,500,100]]){
    const c=s.contacts.find(c=>JSON.parse(c.id)[1]==='R'+(j+1)),f=-sign*cap,ref=x+(kt?f/kt:0);
    assert.equal(c.mode,'SLIP');near(c.normalReactionN,N);near(c.frictionGlobalN[0],f);near(c.clearanceMm,0,1e-8);work+=-f*(ref-refs[j]);refs[j]=ref;
   }
   totalWork+=work;near(s.incrementDissipationNmm,work,1e-7);near(s.totalDissipationNmm,totalWork,1e-7);
  }
 }
});

test('SM03 one positive-only hold-down and zero-gap bilateral guide retain signs; finite bilateral refuses',async()=>{
 for(const up of ['Y','Z']){
  const lat=up==='Y'?'Z':'Y',u=up.toLowerCase(),v=lat.toLowerCase();
  const f=fixtures.find(f=>f.id==='GAP-'+up),options=authored(f);
  const s=useSketchStore.getState(),rows=[{id:'R1',kind:'HOLD_DOWN',axis:up,positiveGap:0,friction:0},{id:'R2',kind:'GUIDE',axis:lat,negativeGap:0,positiveGap:0,friction:0}];
  const p=previewAuthoredSupport(s,{nodeId:'B',replaceReviewed:true},{tag:'T-SM03',rows},up),tx=commitAuthoredSupport(s,p);assert.ok(tx);
  useSketchStore.setState(tx);assert.ok(pushSketchToCalc());
  options.reviews=[{nodeId:'B',rowId:'R1',negativeFree:true,positiveFree:false,frictionModel:'NONE',tangentialStiffnessNPerMm:null},{nodeId:'B',rowId:'R2',negativeFree:false,positiveFree:false,frictionModel:'NONE',tangentialStiffnessNPerMm:null}];
  options.stages=[1000,-1000].map((F,i)=>({id:'H'+i,thermalMode:'OFF',thermalStrain:0,loads:{B:{[u]:F,[v]:F}}}));
  const result=await runPtsCalcContactDiagnostic({readState:store,options,workerFactory});assert.equal(result.status,'CALCULATED',JSON.stringify(result.diagnostics));
  for(const [i,F] of [1000,-1000].entries()){
   const stage=result.result.stages[i],hold=stage.contacts.find(c=>JSON.parse(c.id)[1]==='R1'),guide=stage.contacts.find(c=>JSON.parse(c.id)[1]==='R2');assert.deepEqual(hold.normal,['X','Y','Z'].map(a=>a===up?-1:0));near(hold.normalReactionN,Math.max(F,0));assert.equal(hold.active,F>0);assert.equal(guide.bilateral,true);near(guide.normalReactionN,-F);
  }
  const live=useSketchStore.getState(),changedRows=[rows[0],{...rows[1],friction:.3}];
  const p2=previewAuthoredSupport(live,{nodeId:'B',replaceReviewed:true},{tag:'T-SM03',rows:changedRows},up),t2=commitAuthoredSupport(live,p2);assert.ok(t2);
  useSketchStore.setState(t2);assert.ok(pushSketchToCalc());
  options.reviews[1].frictionModel='FINITE';options.reviews[1].tangentialStiffnessNPerMm=250000;
  const bad=previewPtsCalcContactDiagnostic(store(),options);assert.equal(bad.status,'NOT_QUALIFIED');assert.match(bad.diagnostics[0].message,/bilateral zero clearance cannot use finite/);
 }
});

test('SM04 real authored Calc worker adaptive and manual thermal diagnostic, source/authority held',async()=>{
 const options=authored(fixtures[0]);options.path='ADAPTIVE_HISTORY';
 options.stages=[{id:'SUS',thermalMode:'OFF',thermalStrain:0,loads:{B:{z:-500,y:1000}}},{id:'OPE',thermalMode:'UNIFORM_STRAIN',thermalStrain:.0003,loads:{B:{z:-500,y:1000}}}];
 options.historyControls={operatingIncrements:null,rampSustained:true,warmStart:true,maxIterations:100,forceToleranceN:1e-6,gapToleranceMm:1e-7,thermalSubsteps:1,refine:true,reverseThermalFactor:-.5,sustainedFriction:true};
 const original=store();
 for(const count of [null,3]){
  options.historyControls.operatingIncrements=count;
  const p=previewPtsCalcContactDiagnostic(original,options);assert.equal(p.status,'READY',JSON.stringify(p.diagnostics));
  const result=await runPtsCalcContactDiagnostic({readState:store,options,workerFactory});
  assert.equal(result.status,'CALCULATED',JSON.stringify(result.result?.history?.issues??result.diagnostics));assert.equal(result.engineeringQualified,false);
  assert.equal(result.result.history.verified,true);assert.equal(result.result.history.checkpoints.length,5);assert.equal(Object.keys(result.result.history.checkpointFrames).length,5);
  assert.equal(store().overallResult,original.overallResult);assert.equal(store().inputReceipt,original.inputReceipt);
 }
 const bad=structuredClone(options);bad.stages[1].loads.B.z=-501;assert.equal(previewPtsCalcContactDiagnostic(original,bad).status,'NOT_QUALIFIED');
});

test('SM04 rejected final stage does not erase accepted physical prefix or expose rejected frame',async()=>{
 const options=authored(fixtures.find(f=>f.id==='GAP-Z'));options.path='ADAPTIVE_HISTORY';
 options.stages=[{id:'SUS',thermalMode:'OFF',thermalStrain:0,loads:{B:{z:-500,y:1000}}},{id:'OPE',thermalMode:'UNIFORM_STRAIN',thermalStrain:.0003,loads:{B:{z:-500,y:1000}}}];
 options.historyControls={operatingIncrements:1,rampSustained:false,warmStart:false,maxIterations:100,forceToleranceN:1e-6,gapToleranceMm:1e-7,thermalSubsteps:1,refine:false,reverseThermalFactor:null,sustainedFriction:true};
 // Controlled falsifier: replace a real successful final trial with a rejected
 // terminal attempt and remove its accepted-work authority. Earlier real frame
 // remains unchanged and must independently verify.
 const result=await runPtsCalcContactDiagnostic({readState:store,options,run:async(t,i)=>{
  const out=await runTaskInline(t,i),r=out.result.results;
  const last=r.steps.at(-1);last.frame.results.contact.converged=false;last.frame.results.contactConverged=false;last.frame.status='REVIEW';last.status='REVIEW';last.incrementDissipationNmm=null;last.totalDissipationNmm=null;
  r.convergence.at(-1).accepted=false;if(r.attempts.length)r.attempts.at(-1).converged=false;r.totalDissipationNmm=r.steps[0].totalDissipationNmm;r.lastConvergedStep=r.steps[0].id;
  out.status=out.receipt.status=out.result.status='PARTIAL';return out;
 }});
 assert.equal(result.status,'PARTIAL',JSON.stringify(result.result?.history?.issues??result.diagnostics));const h=result.result.history;
 assert.equal(h.verified,true);assert.equal(h.lastVerifiedAcceptedStep,'SUS');assert.ok(h.checkpointFrames.SUS);assert.equal(h.checkpointFrames.OPE,undefined);assert.equal(h.acceptedStages.length,1);assert.ok(h.trials.some(x=>x.id==='OPE'&&!x.accepted));assert.equal(h.trials.at(-1).frame,undefined);
});
