import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from 'zustand/vanilla';
import {withSketchEditGuard,canApplySketchPatch} from '../src/sketcher/commands/sketchEditGuard.js';
import {nextSketcherNode} from '../src/sketcher/commands/sketcherKeyboard.js';
test('store own and public setters refuse graph/source/history mutations in View',()=>{
 const initial={nodes:{N1:{pos:[0,0,0]}},segments:[],sourceModel:{id:'s'},history:{past:[],future:[]},interactionMode:'view',activeTool:'select'};
 const s=createStore(withSketchEditGuard((set)=>({...initial,mutate:()=>set(v=>({nodes:{...v.nodes,N2:{pos:[1,0,0]}},history:{past:[v.nodes],future:[]}}))})));
 assert.equal(s.getState().mutate(),false);
 for(const patch of [{nodes:{}},{segments:[{id:'P'}]},{sourceModel:null},{history:{past:[],future:[1]}},{activeTool:'draw_pipe'},{draftingState:{isDrawing:true}},{transformPreview:{}},{repairPreview:{}}])assert.equal(s.setState(patch),false);
 assert.equal(s.getState().nodes,initial.nodes);assert.equal(s.getState().sourceModel,initial.sourceModel);assert.equal(s.getState().history,initial.history);
 assert.equal(s.setState({selectedNodeId:'N1'}),true);assert.equal(s.getState().selectedNodeId,'N1');
 assert.equal(s.setState({interactionMode:'edit',nodes:{}}),false);
 assert.equal(s.setState({interactionMode:'edit'}),true);assert.equal(s.getState().mutate(),true);assert.ok(s.getState().nodes.N2);
});
test('read-only allowance is not a source/state replacement; preview cancellation is allowed',()=>{
 const s={interactionMode:'view',nodes:{},history:{},transformPreview:{}};
 assert.equal(canApplySketchPatch(s,{interactionMode:'edit'},true),false);assert.equal(canApplySketchPatch(s,{transformPreview:null,draftingState:{isDrawing:false},activeTool:'select'}),true);
});
test('node keyboard natural order, boundary clamp and isolation',()=>{
 const nodes={N10:{},N2:{},N1:{},B:{}};assert.equal(nextSketcherNode(nodes,null,'Home'),'B');assert.equal(nextSketcherNode(nodes,null,'End'),'N10');assert.equal(nextSketcherNode(nodes,'N2','PageDown'),'N10');assert.equal(nextSketcherNode(nodes,'N1','PageUp'),'B');assert.equal(nextSketcherNode(nodes,'N10','PageDown'),'N10');assert.equal(nextSketcherNode(nodes,'B','PageDown',['N2','N10']),'N2');assert.equal(nextSketcherNode({},null,'Home'),null);
});
test('explicit model-order keyboard matches source non-natural IDs and isolated scope, natural default untouched',()=>{
 const nodes={N10:{},N1:{},N9:{}};assert.equal(nextSketcherNode(nodes,'N1','Home',null,'MODEL'),'N10');assert.equal(nextSketcherNode(nodes,'N1','End',null,'MODEL'),'N9');assert.equal(nextSketcherNode(nodes,'N1','PageUp',null,'MODEL'),'N10');assert.equal(nextSketcherNode(nodes,'N1','PageDown',null,'MODEL'),'N9');assert.equal(nextSketcherNode(nodes,'N9','PageDown',null,'MODEL'),'N9');assert.equal(nextSketcherNode(nodes,null,'Home',['N9','N10'],'MODEL'),'N10');assert.equal(nextSketcherNode(nodes,null,'Home'),'N1');
});
