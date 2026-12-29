import test from 'node:test';import assert from 'node:assert/strict';import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {sketchReadiness} from '../src/sketcher/adapters/sketchReadiness.js';import {projectSketchResults} from '../src/sketcher/adapters/sketchResultReceipt.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {authorWt01} from './helpers/authorWt01.js';import {validateArchivedSourceSketch} from '../src/sketcher/adapters/nativeSketchFile.js';
const p={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106-B',bore:100,operating:{designTemperature_C:100,designPressure_barg:1}};
const fixture=()=>({version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'},C:{pos:[3000,3000,0],type:'anchor'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'B',endNode:'C',properties:p}],sourceModel:null});
test('readiness distinguishes valid geometry, missing properties and held scaled WT01 mechanics',()=>{
 const s=fixture();let r=sketchReadiness(s);assert.equal(r.geometryStatus,'GEOMETRY_READY');assert.equal(r.analysisStatus,'REVIEW');assert.ok(r.issues.some(x=>x.code==='FITTING_CORNER_REVIEW'&&x.id==='B'));
 const straight={...s,nodes:{...s.nodes,C:{...s.nodes.C,pos:[6000,0,0]}}};assert.equal(sketchReadiness(straight).analysisStatus,'INPUT_READY');
 r=sketchReadiness({...s,segments:[{...s.segments[0],properties:{type:'PIPE'}},s.segments[1]]});assert.equal(r.geometryStatus,'GEOMETRY_READY');assert.equal(r.analysisStatus,'HOLD');assert.ok(r.issues.some(x=>x.code==='SECTION_REQUIRED'&&x.id==='P'));
 const wt=sketchReadiness(authorWt01(2));assert.equal(wt.analysisStatus,'HOLD');assert.ok(wt.issues.some(x=>x.code==='ANALYSIS_AUTHORED_FITTING_REVIEW'));assert.ok(wt.issues.some(x=>x.code==='ANALYSIS_AUTHORED_SUPPORT_HOLD'));
});
test('actual calc screen mapped to exact IDs and original revision; stale, calc-only and duplicate results withheld',()=>{
 const sk=useSketchStore.getState();assert.ok(sk.applyNativeDocument(fixture()));assert.ok(pushSketchToCalc());const s=useSketchStore.getState(),c=useAnalysisStore.getState(),r=projectSketchResults(s,c);assert.equal(r.status,'CURRENT_METHOD_RESULTS');assert.equal(r.rows.length,5);assert.equal(r.receipt.sketchRevision,s.modelRevision);assert.equal(r.method,c.activeSolver);assert.ok(r.rows.some(x=>x.id==='B'&&x.ratio===c.nodeResults.find(x=>x.nodeId==='B').ratio));
 assert.deepEqual(validateArchivedSourceSketch(c.archivedSourceSketch.document).nodes,s.nodes);assert.equal(projectSketchResults({...s,modelRevision:s.modelRevision+1},c).rows.length,0);
 assert.equal(projectSketchResults(s,{...c,params:{...c.params,designTemp_F:900}}).status,'CALC_ONLY_INPUT_CHANGED');assert.equal(projectSketchResults(s,{...c,inputReceipt:{...c.inputReceipt,status:'stale'}}).rows.length,0);
 assert.ok(!projectSketchResults(s,{...c,nodeResults:[...c.nodeResults,c.nodeResults[0]]}).rows.some(x=>x.kind==='node'&&x.id===c.nodeResults[0].nodeId));
 sk.updateNode('B',{pos:[3100,0,0]});assert.equal(projectSketchResults(useSketchStore.getState(),useAnalysisStore.getState()).rows.length,0);
});
test('connected selection is bound to whole actual group; unrelated geometry never gains a result',()=>{
 const f=fixture();f.nodes.D={pos:[10000,0,0],type:'anchor'};f.nodes.E={pos:[11000,0,0],type:'anchor'};f.segments.push({id:'R',startNode:'D',endNode:'E',properties:p});const sk=useSketchStore.getState();sk.applyNativeDocument(f);sk.setSelectedNodeId('B');assert.ok(pushSketchToCalc('CONNECTED_SELECTION'));const s=useSketchStore.getState(),c=useAnalysisStore.getState();assert.equal(c.archivedSourceSketch.document.segments.length,3);assert.equal(c.segments.length,2);assert.ok(projectSketchResults(s,c).rows.every(r=>!['D','E','R'].includes(r.id)));sk.updateNode('D',{pos:[10001,0,0]});assert.equal(useAnalysisStore.getState().sketcherOutOfDate,false);assert.ok(projectSketchResults(useSketchStore.getState(),useAnalysisStore.getState()).rows.length>0);sk.updateNode('B',{pos:[3001,0,0]});assert.equal(projectSketchResults(useSketchStore.getState(),useAnalysisStore.getState()).rows.length,0);
});
test('authored hold persists after transient diagnostics are cleared; manual static and modal refuse',async()=>{
 const wt=authorWt01(2);const sk=useSketchStore.getState();sk.applyNativeDocument({...wt,version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'}});pushSketchToCalc();useAnalysisStore.setState({importDiagnostics:[]});
 useAnalysisStore.getState().runAnalysis({manual:true});assert.equal(useAnalysisStore.getState().overallResult,null);assert.match(useAnalysisStore.getState().inputInvalidation,/unresolved mechanics/);
 await useAnalysisStore.getState().runModes();assert.equal(useAnalysisStore.getState().modesResult.status,'UNDEFINED');assert.equal(useAnalysisStore.getState().modesResult.modes.length,0);
});
