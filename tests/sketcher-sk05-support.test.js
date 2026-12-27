import test from 'node:test';import assert from 'node:assert/strict';
import {supportLaw,previewAuthoredSupport,commitAuthoredSupport,authoredSupportHolds} from '../src/sketcher/commands/authoredSupport.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
const n=pos=>({pos,type:'free'}),state=()=>({nodes:{A:n([0,0,0]),B:n([1000,0,0])},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',massKg:20}}],history:{past:[],future:[]},interactionMode:'edit',modelRevision:1,interactionEpoch:1});
const law=(kind,axis,more={})=>({kind,axis,tag:'S1',...more});
const rest=law('REST','Z',{negativeGap:3,friction:0});
test('signed axis contact clearance, Y/Z vertical mapping, zero distinct from missing',()=>{
 for(const up of ['Y','Z']){const r=supportLaw(law('REST',up,{negativeGap:3,friction:0}),up);assert.equal(r.status,'NATIVE_MAPPING');assert.equal(r.projection.gap_mm,3);assert.equal(r.projection.restraint[up.toLowerCase()],true);}
 assert.equal(supportLaw(law('REST','Z',{negativeGap:0,friction:0}),'Z').projection.gap_mm,0);
 assert.equal(supportLaw(law('REST','Z',{negativeGap:'',friction:0}),'Z').status,'HOLD');
 assert.equal(supportLaw(law('REST','Z',{positiveGap:0,negativeGap:3,friction:0}),'Z').status,'HOLD');
 assert.equal(supportLaw(law('REST','Z',{negativeGap:-3,friction:0}),'Z'),null);
 assert.equal(supportLaw(law('HOLD_DOWN','Z',{positiveGap:0,friction:0}),'Z').status,'HOLD');
});
test('guide/stop exact bilateral no friction; asymmetric 3mm independent gap retained, not fixed',()=>{
 for(const kind of ['GUIDE','LINE_STOP']){assert.equal(supportLaw(law(kind,'Y',{positiveGap:0,negativeGap:0,friction:0}),'Z').status,'NATIVE_MAPPING');
  const r=supportLaw(law(kind,'Y',{positiveGap:3,negativeGap:1,friction:0}),'Z');assert.equal(r.status,'HOLD');assert.equal(r.projection,null);assert.deepEqual([r.law.positiveGap_mm,r.law.negativeGap_mm],[3,1]);}
});
test('spring explicit positive rate and installed load; zero, blank and negative separate',()=>{
 for(const rate of [0,''])assert.equal(supportLaw(law('SPRING','Z',{rate,preload:100}),'Z').status,'HOLD');
 assert.equal(supportLaw(law('SPRING','Z',{rate:-1,preload:100}),'Z'),null);
 assert.equal(supportLaw(law('SPRING','Z',{rate:5,preload:0}),'Z').status,'HOLD');
 const r=supportLaw(law('SPRING','Z',{rate:5,preload:100}),'Z');assert.equal(r.projection.spring_N_per_mm,5);assert.equal(r.projection.spring_preload_N,100);
});
test('station exact from end, preview and one edit, retained pipe mass, undo exact',()=>{
 const s=state(),before=JSON.stringify(s);const p=previewAuthoredSupport(s,{segmentId:'P',datum:'end',distanceMm:250},rest,'Z');assert.ok(p);assert.equal(JSON.stringify(s),before);
 const tx=commitAuthoredSupport(s,p);assert.equal(tx.nodes[tx.selectedNodeId].gap_mm,3);assert.deepEqual(tx.nodes[tx.selectedNodeId].pos,[750,0,0]);assert.equal(tx.segments.reduce((x,s)=>x+s.properties.massKg,0),20);assert.equal(tx.history.past.length,1);
 const undo=swapGraphPatch(tx.nodes,tx.segments,tx.history.past[0]);assert.deepEqual(undo.nodes,s.nodes);assert.deepEqual(undo.segments,s.segments);
 assert.equal(commitAuthoredSupport({...s,modelRevision:2},p),null);assert.equal(commitAuthoredSupport({...s,interactionMode:'view'},p),null);
});
test('source custody, occupied station, tagged duplicate, non-tangent fitting and orphan refuse',()=>{
 const s=state(),target={segmentId:'P',datum:'start',distanceMm:250};
 for(const v of [{...s,sourceModel:{records:[]}},{...s,nodes:{...s.nodes,C:n([250,0,0])}},{...s,segments:[{...s.segments[0],properties:{type:'ELBOW'}}]},{...s,nodes:{...s.nodes,A:{...s.nodes.A,meta:{sourceSupportRecords:['S']}}}}])assert.equal(previewAuthoredSupport(v,target,rest,'Z'),null);
 assert.equal(previewAuthoredSupport(s,{nodeId:'unknown'},rest,'Z'),null);assert.equal(previewAuthoredSupport(s,{...target,distanceMm:0},rest,'Z'),null);
 const p=previewAuthoredSupport(s,{nodeId:'A'},law('ANCHOR','Z'),'Z'),tx=commitAuthoredSupport(s,p);assert.equal(tx.nodes.A.type,'anchor');assert.equal(previewAuthoredSupport({...s,...tx},{nodeId:'A'},rest,'Z'),null);assert.equal(previewAuthoredSupport({...s,...tx},{nodeId:'B'},rest,'Z'),null);
});
test('direction is verified against actual pipe; unknown and changed law cannot reach analysis',()=>{
 const s=state(),target={nodeId:'A'},g=law('GUIDE','X',{positiveGap:0,negativeGap:0,friction:0}),p=previewAuthoredSupport(s,target,g,'Z');assert.equal(p.review.status,'HOLD');const tx=commitAuthoredSupport(s,p);assert.equal(tx.nodes.A.type,'free');assert.equal(buildSketchAnalysisInput({...s,...tx}).settings.deferRun,true);
 assert.equal(previewAuthoredSupport(s,target,law('GUIDE','Y',{positiveGap:0,negativeGap:0,friction:0}),'Z').review.status,'NATIVE_MAPPING');
 const r=commitAuthoredSupport(s,previewAuthoredSupport(s,target,rest,'Z'));assert.equal(authoredSupportHolds(r.nodes,'Z').length,0);assert.equal(authoredSupportHolds(r.nodes,'Y').length,1);
 const modified={...r.nodes,A:{...r.nodes.A,gap_mm:2}};assert.equal(authoredSupportHolds(modified,'Z').length,1);
});
test('canonical Viewer handoff preserves reviewed spring preload and signed evidence',async()=>{
 const {sketcherToCanonicalGeometry,canonicalGeometryToSketcher}=await import('../src/core/geometry/adapters/sketcherToCanonicalGeometry.js');
 const s=state(),tx=commitAuthoredSupport(s,previewAuthoredSupport(s,{nodeId:'A'},law('SPRING','Z',{rate:5,preload:100}),'Z'));
 const back=canonicalGeometryToSketcher(sketcherToCanonicalGeometry(tx.nodes,tx.segments));
 assert.equal(back.nodes.A.spring_preload_N,100);assert.equal(back.nodes.A.spring_N_per_mm,5);assert.deepEqual(back.nodes.A.meta.authoredSupport,tx.nodes.A.meta.authoredSupport);
});
test('actual 3D Calc refuses manual run with an authored asymmetric support hold',async()=>{
 const {useAnalysisStore}=await import('../src/3d-analysis/AnalysisStore.js');
 const s=state(),tx=commitAuthoredSupport(s,previewAuthoredSupport(s,{nodeId:'A'},law('GUIDE','Y',{positiveGap:3,negativeGap:1,friction:0}),'Z'));
 const i=buildSketchAnalysisInput({...s,...tx});const store=useAnalysisStore.getState();store.importFromSketcher(i.nodes,i.segments,i.settings);
 useAnalysisStore.getState().runAnalysis({manual:true});const actual=useAnalysisStore.getState();
 assert.equal(actual.overallResult,null);assert.equal(actual.inputReceipt,null);assert.match(actual.inputInvalidation,/unresolved mechanics/);
});
