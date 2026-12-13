import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {captureAnalysisInput} from '../src/3d-analysis/store/analysisInputSnapshot.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {useAppStore} from '../src/store/appStore.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSupportReview,createSupportDecision} from '../src/sketcher/commands/supportMapper.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {buildCalc3DProject,parseCalc3DProject} from '../src/3d-analysis/project/calc3DProject.js';
import {loadMockModel,MOCK_MODELS} from '../src/3d-analysis/mockModels.js';
import {lastBackgroundRun} from '../src/3d-analysis/store/runAnalysis.js';
import {create3DSimplifiedReportMarkdown} from '../src/3d-analysis/reporting/create3DSimplifiedReport.js';
const calc=()=>useAnalysisStore.getState(), app=()=>useAppStore.getState(), sketch=()=>useSketchStore.getState();

test('receipt binds exact input bytes; its short code is not the freshness check',()=>{
  const input={nodes:{B:{pos:[1,0,0]},A:{pos:[0,0,0]}},segments:[{startNode:'A',endNode:'B'}],verticalAxis:'Z',calcMethod:'PER_LEG'};
  const captured=captureAnalysisInput(input,{shortDropLimit_ft:3},7);
  assert.deepEqual(Object.keys(captured.input.nodes),['B','A']);
  assert.equal(captured.matches({...input,selectedNodeId:'A',cameraViewMode:'top',colorMode:'stress'},{shortDropLimit_ft:3}),true);
  input.nodes.B.pos[0]=9;
  assert.equal(captured.matches(input,{shortDropLimit_ft:3}),false);
  assert.equal(captured.input.nodes.B.pos[0],1);
  assert.notEqual(captureAnalysisInput(input,{shortDropLimit_ft:3},8).receipt.fingerprint,captured.receipt.fingerprint);
});

test('reviewed BM1 analysis report binds S90 receipts; editing one row invalidates every old result surface',()=>{
  const source=prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8'));
  const accepted=buildSupportReview(source).filter(r=>r.recordId==='S90');
  source.sourceModel.supportMapping={profile:'test',rules:[],decisions:Object.fromEntries(accepted.map(r=>[r.key,createSupportDecision(r,'accept')]))};
  sketch().applySourceImport(source);
  const transfer=buildSketchAnalysisInput(sketch());
  calc().importFromSketcher(transfer.nodes,transfer.segments,transfer.settings);
  calc().runAnalysis({manual:true});
  const r=calc().inputReceipt;
  assert.equal(r.status,'current');
  assert.equal(r.reviewedSupports,1);
  const report=app().activeReportContext;
  assert.equal(report.input.inputReceipt.fingerprint,r.fingerprint);
  assert.equal(report.result.report.inputReceipt.fingerprint,r.fingerprint);
  assert.equal(report.input.model.nodes.U7.raw.rawProperties.sketcherSourceMeta.supportMappingReceipts.length,2);
  assert.match(create3DSimplifiedReportMarkdown(report.result.report),new RegExp(r.fingerprint));
  assert.equal(parseCalc3DProject(buildCalc3DProject(calc())).supportReviewReceipt.mappedStations,1);
  const live=sketch(),m=live.sourceModel.supportMapping;
  useSketchStore.setState({sourceModel:{...live.sourceModel,supportMapping:{...m,
    decisions:{...m.decisions,[accepted[1].key]:createSupportDecision(accepted[1],'leave')},
  }}});
  assert.equal(calc().sketcherOutOfDate,true);
  assert.equal(calc().inputReceipt.status,'stale');
  for(const key of ['supportLoads','nozzleChecks','flangeChecks','codeStress','modesResult','overallResult'])assert.equal(calc()[key],null,key);
  assert.deepEqual(calc().legResults,[]);assert.deepEqual(calc().nodeResults,[]);
  assert.equal(app().resultsStale,true);
  calc().runAnalysis({manual:true});
  assert.equal(calc().inputReceipt.status,'stale');
  const revised=buildSketchAnalysisInput(sketch());
  calc().importFromSketcher(revised.nodes,revised.segments,revised.settings);
  calc().runAnalysis({manual:true});
  assert.equal(calc().inputReceipt.status,'current');
  assert.notEqual(calc().inputReceipt.fingerprint,r.fingerprint);
  assert.equal(calc().nodes.U7.restraint.x,false);
});

test('connected scope keeps its original seeds and ignores edits on a different system',()=>{
  const main=MOCK_MODELS.find(x=>x.id==='l-bend').build();
  const rest=structuredClone(main);
  const nodes={...main.nodes,...Object.fromEntries(Object.entries(rest.nodes).map(([id,n])=>['D'+id,{...n,pos:n.pos.map((x,i)=>x+(i===1?50000:0))}]))};
  const segments=[...main.segments,...rest.segments.map(s=>({...s,id:'D'+s.id,startNode:'D'+s.startNode,endNode:'D'+s.endNode}))];
  useSketchStore.setState({nodes,segments,sourceModel:null,selectedNodeId:'A',selectedSegmentId:null,selectedItems:{nodes:[],segments:[]}});
  const input=buildSketchAnalysisInput(sketch(),'CONNECTED_SELECTION');
  calc().importFromSketcher(input.nodes,input.segments,input.settings);
  const code=calc().inputReceipt.fingerprint,rev=calc().analysisRevision;
  useSketchStore.setState({selectedNodeId:'DA'});
  useAppStore.setState({analysisPayload:{source:'sketcher'}});
  useSketchStore.setState({nodes:{...sketch().nodes,DB:{...nodes.DB,pos:[999,999,999]}}});
  assert.equal(calc().analysisRevision,rev);
  assert.equal(calc().inputReceipt.status,'current');
  assert.equal(calc().inputReceipt.fingerprint,code);
  assert.equal(app().resultsStale,false);
  assert.equal(app().analysisPayload,null);
  useSketchStore.setState({nodes:{...sketch().nodes,B:{...nodes.B,pos:[3000,1200,0]}}});
  assert.equal(calc().sketcherOutOfDate,true);
  assert.equal(calc().inputReceipt.status,'stale');
});

test('queued manual solve rejects an in-place engineering input change before publishing',()=>{
  loadMockModel(calc(),'l-bend');
  const old=app().activeReportContext, original=globalThis.requestAnimationFrame, queue=[];
  try{
    globalThis.requestAnimationFrame=f=>queue.push(f);
    calc().runAnalysis({manual:true});
    assert.equal(calc().inputReceipt.status,'running');
    calc().nodes.B.pos[0]+=1; // deliberate out-of-band mutation; normal editors replace the node
    while(queue.length)queue.shift()();
    assert.equal(calc().inputReceipt.status,'stale');
    assert.equal(app().activeReportContext,old);
    assert.equal(app().resultsStale,true);
  }finally{
    if(original===undefined)delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame=original;
  }
});

test('late support worker cannot resurrect results after a project-axis change',async()=>{
  const original=globalThis.Worker, axis=app().projectFrame.upAxis, launched=[];
  class HeldWorker {
    constructor(){launched.push(this);}
    postMessage(payload){this.payload=payload;}
    terminate(){this.terminated=true;}
  }
  try{
    globalThis.Worker=HeldWorker;
    loadMockModel(calc(),'l-bend');
    calc().setSupportLoadMethod('LOAD_CASES_PCD');
    const obsolete=launched.find(w=>w.payload?.task==='pcd-load-case-support-loads');
    assert.ok(obsolete,'background worker for support loads started');
    const before=calc().analysisRevision;
    app().setProjectFrame({...app().projectFrame,upAxis:axis==='X'?'Y':'X'});
    assert.equal(calc().analysisRevision,before+1);
    assert.equal(obsolete.terminated,true);
    obsolete.onmessage?.({data:{id:1,result:{summary:{sentinel:'obsolete'}}}});
    await lastBackgroundRun();
    assert.equal(calc().supportLoads,null);
    assert.equal(calc().inputReceipt.status,'stale');
    assert.equal(app().resultsStale,true);
  }finally{
    if(original===undefined)delete globalThis.Worker;
    else globalThis.Worker=original;
    app().setProjectFrame({...app().projectFrame,upAxis:axis});
  }
});

test('detached review from another gravity axis cannot be rerun blindly',()=>{
  const frame=app().projectFrame;
  try{
    app().setProjectFrame({...frame,upAxis:'Z'});
    loadMockModel(calc(),'l-bend');
    const file=buildCalc3DProject({...calc(),projectFrame:{...frame,upAxis:'X'},
      supportReviewReceipt:{verticalAxis:'Z',mappedStations:1,decisions:[]}});
    assert.equal(calc().loadCalc3DProject(parseCalc3DProject(file)),true);
    assert.equal(calc().verticalAxis,'X');
    assert.equal(calc().overallResult,null);
    assert.match(calc().inputInvalidation,/different up-axis/);
    calc().runAnalysis();
    assert.equal(calc().overallResult,null);
    app().setProjectFrame({...frame,upAxis:'Z'});
    calc().runAnalysis();
    assert.equal(calc().inputReceipt.status,'current');
  }finally{app().setProjectFrame(frame);}
});
test('reopening a saved stale Calc source does not run obsolete geometry or show the preceding project result',()=>{
  const source=prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8'));
  const frame=app().projectFrame;
  const transfer=buildSketchAnalysisInput(source,'FULL_MODEL',{verticalAxis:frame.upAxis});
  calc().importFromSketcher(transfer.nodes,transfer.segments,transfer.settings);
  const document={version:1,projectFrame:frame,nodes:source.nodes,segments:source.segments,sourceModel:source.sourceModel};
  const raw=buildCalc3DProject({...calc(),sketcherOutOfDate:true,archivedSourceSketch:{scope:'FULL_MODEL',document}});
  const opened=parseCalc3DProject(raw);
  assert.equal(calc().loadCalc3DProject(opened),true);
  assert.equal(calc().sketcherOutOfDate,true);
  assert.equal(calc().importPreview,true);
  assert.match(calc().inputInvalidation,/out of date/);
  assert.equal(calc().inputReceipt?.status==='current',false);
  calc().runAnalysis({manual:true});
  assert.equal(calc().inputReceipt?.status==='current',false);
  assert.deepEqual(calc().archivedSourceSketch.document.sourceModel.records,JSON.parse(JSON.stringify(document.sourceModel.records)));
});

test('Calc project reopen retains source warnings and historical solver scope without linking to the active Sketcher',()=>{
  const source=prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8'));
  sketch().applySourceImport(source);
  const initial=buildSketchAnalysisInput(sketch(),'CONNECTED_SELECTION',{seeds:[Object.keys(sketch().nodes)[0]]});
  calc().importFromSketcher(initial.nodes,initial.segments,initial.settings);
  const warning={severity:'warn',code:'ANALYSIS_SOURCE_REFERENCE_UNRESOLVED',message:'Source port was not connected',data:{branchId:'B1',targetBranchId:'B2'}};
  useAnalysisStore.setState({importDiagnostics:[warning]});
  const defaults=app().getResolvedEngineeringSettings();
  const before=captureAnalysisInput(calc(),defaults,0);
  const raw=buildCalc3DProject({...calc(),projectFrame:app().projectFrame});
  assert.equal(calc().loadCalc3DProject(parseCalc3DProject(JSON.stringify(raw))),true);
  assert.equal(calc().sketcherInput,null);
  assert.equal(calc().savedSketcherInput.scope,'CONNECTED_SELECTION');
  assert.deepEqual(calc().importDiagnostics,[warning]);
  const rerun=captureAnalysisInput(calc(),defaults,1);
  assert.deepEqual(rerun.input,before.input);
  assert.equal(rerun.receipt.fingerprint,before.receipt.fingerprint);
  assert.deepEqual(buildCalc3DProject(calc()).sourceAnalysisScope,raw.sourceAnalysisScope);
  assert.throws(()=>parseCalc3DProject({...raw,importDiagnostics:'bad'}),/Invalid saved analysis import diagnostics/);
});

test('custody distinguishes connected UXML supports from those with reviewed analysis restraints',()=>{
  const source=prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8'));
  const before=buildSketchAnalysisInput(source);
  assert.deepEqual(before.geometry.summary.sourceSupportCustody,{connected:10,unattached:0,missing:0,duplicate:0,unassigned:10});
  const accepted=buildSupportReview(source).filter(r=>r.recordId==='S80'||r.recordId==='S90');
  source.sourceModel.supportMapping={profile:'test',rules:[],decisions:Object.fromEntries(accepted.map(r=>[r.key,createSupportDecision(r,'accept')]))};
  const after=buildSketchAnalysisInput(source);
  assert.deepEqual(after.geometry.summary.sourceSupportCustody,{connected:10,unattached:0,missing:0,duplicate:0,unassigned:8});
  assert.equal(after.settings.supportReviewReceipt.mappedStations,2);
});
