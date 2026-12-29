import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {sketchHeaderReadiness} from '../src/sketcher/adapters/sketchHeaderReadiness.js';
import {sketchReadiness} from '../src/sketcher/adapters/sketchReadiness.js';
import {pcfxExchangeManifest,readPCFXExchange} from '../src/sketcher/adapters/neutralExchange.js';
import {exportSketchGraphToPCFX,importPCFXToSketchGraph} from '../src/core/pcfx/pcfxRoundtripAdapter.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {makeNativeSketch,validateNativeSketch} from '../src/sketcher/adapters/nativeSketchFile.js';

const frame={upAxis:'Z',lengthUnit:'mm'};
const properties={type:'PIPE',bore:100,od_mm:114.3,wall_mm:6.02,material:'A106-B',
  operating:{designTemperature_C:40,designPressure_barg:0}};
const caseProfile={install_C:20,operating_C:40,pressure_barg:0,useMemberProcess:false,occasional:false,gx:0,gy:0,gz:0,elbows:'CHORDS',includeFriction:false};
function pipe(size=1) {
  const nodes={},segments=[];
  for(let i=0;i<=size;i++)nodes['N'+i]={pos:[200*i,0,0],type:i===0?'anchor':'free'};
  for(let i=0;i<size;i++)segments.push({id:'M'+i,startNode:'N'+i,endNode:'N'+(i+1),properties:{...properties}});
  return {nodes,segments,sourceModel:null,workingPlane:'XY',modelRevision:1};
}
function exchange(state){
  const x=JSON.parse(JSON.stringify(pcfxExchangeManifest(state,frame,exportSketchGraphToPCFX(state))));
  const r=readPCFXExchange(x,importPCFXToSketchGraph(x));
  assert.ok(r.ok);
  return {archive:x,state:{...state,nodes:r.nodes,segments:r.segments,sourceModel:null,
    sketchCaseProfile:null,lastImportLossContract:r.lossContract,lastImportDiagnostics:r.diagnostics}};
}
test('C20 large case-loss exchange known HOLD agrees with full readiness and solver deferral',()=>{
  const {archive,state}=exchange({...pipe(300),sketchCaseProfile:caseProfile});
  assert.ok(archive.lossContract.some(x=>x.code==='SKETCHER_CASE_PROFILE_NOT_EXCHANGED'));
  assert.equal(state.segments.length,300);
  assert.equal(state.segments.filter(x=>x.properties.neutralExchangeHold).length,300);
  assert.equal(sketchHeaderReadiness(state,'Z'),'HOLD');
  assert.equal(sketchReadiness(state,'FULL_MODEL','Z').analysisStatus,'HOLD');
  assert.equal(buildSketchAnalysisInput(state).settings.deferRun,true);
});
test('C20 a single late live member HOLD is visible despite large graph size',()=>{
  const state=pipe(300);
  state.segments.at(-1).properties.neutralExchangeHold='Source custody missing after exchange.';
  assert.equal(sketchHeaderReadiness(state,'Z'),'HOLD');
  assert.equal(buildSketchAnalysisInput(state).settings.deferRun,true);
});
test('C20 stripped neutral manifest cannot hide source-linked live member HOLD',()=>{
  const s=pipe(300);
  s.segments.at(-1).properties.sourceBranchId='source-branch';
  const archive=exportSketchGraphToPCFX(s);
  archive.lossContract=[];archive.diagnostics=[];
  const r=readPCFXExchange(archive,importPCFXToSketchGraph(archive));
  assert.ok(r.ok);
  assert.equal(r.segments.length,300);
  assert.equal(sketchHeaderReadiness({...s,segments:r.segments,nodes:r.nodes},'Z'),'HOLD');
});
test('C20 native save/reopen preserves neutral HOLD without asserting original source custody',()=>{
  const {state}=exchange({...pipe(300),sketchCaseProfile:caseProfile});
  const d=JSON.parse(JSON.stringify(makeNativeSketch(state,frame)));
  validateNativeSketch(d);
  assert.equal(d.sourceModel,null);
  assert.equal(sketchHeaderReadiness(d,'Z'),'HOLD');
  assert.ok(d.sourceLossContract.some(x=>x.code==='SKETCHER_CASE_PROFILE_NOT_EXCHANGED'));
});
test('C20 an actual replacement without a HOLD cannot reuse stale status',()=>{
  const {state}=exchange({...pipe(300),sketchCaseProfile:caseProfile});
  assert.equal(sketchHeaderReadiness(state,'Z'),'HOLD');
  assert.equal(sketchHeaderReadiness(pipe(300),'Z'),null);
});
test('C20 general small models retain existing full readiness behavior',()=>{
  const s=pipe(1);
  assert.equal(sketchHeaderReadiness(s,'Z'),sketchReadiness(s,'FULL_MODEL','Z').analysisStatus);
  s.segments=[];
  assert.equal(sketchHeaderReadiness(s,'Z'),'HOLD');
});
test('C20 general genuinely unassessed large model is not mislabeled READY or HOLD',()=>{
  const {state}=exchange(pipe(300));
  assert.equal(state.segments.filter(x=>x.properties.neutralExchangeHold).length,0);
  assert.equal(sketchHeaderReadiness(state,'Z'),null);
  const nodes={...pipe(1).nodes};
  for(let i=0;i<513;i++)nodes['isolated'+i]={pos:[i,200,0],type:'free'};
  assert.equal(sketchHeaderReadiness({...pipe(1),nodes},'Z'),null);
});

test('C20 large original CII14 review-only declaration remains visibly held after native roundtrip',()=>{
  const raw=readFileSync(new URL('./fixtures/uxml/cii14-geometry-review-control.uxml',import.meta.url),'utf8');
  const state={...pipe(1),...prepareSourceImport('uxml',raw)};
  assert.equal(state.sourceModel.cii14GeometryReview.analysisRelease,'BLOCKED');
  // Additional authored nodes exercise the header budget without replacing
  // or manufacturing any source record or its declaration.
  for(let i=0;i<513;i++)state.nodes['authored-'+i]={pos:[i,999,0],type:'free'};
  const d=JSON.parse(JSON.stringify(makeNativeSketch(state,frame)));
  validateNativeSketch(d);
  assert.equal(d.sourceModel.rawText,raw);
  assert.equal(sketchHeaderReadiness(d,'Z'),'HOLD');
  assert.equal(sketchReadiness({...state,...d},'FULL_MODEL','Z').analysisStatus,'HOLD');
  assert.equal(buildSketchAnalysisInput({...state,...d}).settings.deferRun,true);
});
