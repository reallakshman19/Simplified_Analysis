import test from 'node:test';import assert from 'node:assert/strict';
import {uiRepairReceipt,appendUiRepairEvidence} from '../src/sketcher/commands/uiRepairReceipt.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {recordUiRepair} from '../src/sketcher/adapters/recordUiRepair.js';
const p={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106'},n=x=>({pos:[x,0,0],type:'free'});
test('EF07 audit records actual revision-bound edit only, no raw source in exported evidence and bounded history',()=>{
 const before={nodes:{A:n(0)},segments:[],sourceModel:{rawText:'PRIVATE_RAW_TEXT',cii14GeometryReview:{analysisRelease:'BLOCKED'}},modelRevision:1};
 assert.equal(uiRepairReceipt(before,{...before,modelRevision:2},'cancel',[]),null);
 const after={...before,nodes:{A:n(1)},modelRevision:2};const r=uiRepairReceipt(before,after,'test',[{id:'A',before:0,after:1}]);assert.equal(r.originalSourcePreserved,true);assert.equal(r.sourceReleaseAfter,'BLOCKED');assert.equal(r.engineeringQualification,'NOT_ESTABLISHED');assert.ok(!JSON.stringify(r).includes('PRIVATE_RAW_TEXT'));assert.equal(appendUiRepairEvidence({uiRepairReceipts:Array(500).fill(r)},r).uiRepairReceiptDropped,1);
});
test('EF07 actual existing repair owner apply, receipt, Undo/Redo and clear retains real observed revisions',()=>{
 const s=useSketchStore.getState();s.setInteractionMode('edit');s.clearSketch();
 useSketchStore.setState({nodes:{A:n(0),B:n(100),C:n(100.5),D:n(200)},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'C',endNode:'D',properties:p}],sourceModel:null,history:{past:[],future:[]},uiRepairReceipts:[]});
 useSketchStore.getState().autoConnectPipes(1);const before=useSketchStore.getState(),pair=before.repairPreview.pairs[0];assert.equal(before.uiRepairReceipts.length,0);assert.ok(before.applyRepairPreview([pair.id]));
 const r=recordUiRepair(before,'TopoFix selected connections',[pair]);assert.ok(r);assert.equal(r.before.nodes,4);assert.equal(r.after.nodes,3);assert.equal(useSketchStore.getState().uiRepairReceipts.length,1);
 useSketchStore.getState().undo();assert.equal(Object.keys(useSketchStore.getState().nodes).length,4);assert.equal(useSketchStore.getState().uiRepairReceipts.at(-1).action,'UNDO');
 useSketchStore.getState().redo();assert.equal(Object.keys(useSketchStore.getState().nodes).length,3);assert.equal(useSketchStore.getState().uiRepairReceipts.at(-1).action,'REDO');
 useSketchStore.getState().clearSketch();assert.equal(useSketchStore.getState().uiRepairReceipts.length,0);
});
