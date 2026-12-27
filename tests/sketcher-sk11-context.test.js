import test from 'node:test';import assert from 'node:assert/strict';
import {contextEditReceipt,currentContextEdit,previewContextExact,applyContextExact,movedBeyondClick} from '../src/sketcher/commands/contextExactEdit.js';
const model=()=>({interactionMode:'edit',activeTool:'select',modelRevision:4,interactionEpoch:2,selectedNodeId:null,selectedSegmentId:'P',selectedItems:{nodes:[],segments:[]},nodes:{A:{pos:[0,0,0],type:'free'},B:{pos:[5000,0,0],type:'free'},C:{pos:[10000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE'}},{id:'Q',startNode:'B',endNode:'C',properties:{type:'PIPE'}}],history:{past:[],future:[]}});
test('click vs graphical drag threshold preserves click-only geometry',()=>{
 assert.equal(movedBeyondClick([100,100],{clientX:100,clientY:100}),false);
 assert.equal(movedBeyondClick([100,100],{clientX:101,clientY:102}),false);
 assert.equal(movedBeyondClick([100,100],{clientX:103,clientY:100}),true);
 assert.equal(movedBeyondClick([100,100],{}),false);
});
test('exact split from either datum requires matching reviewed preview; stale changes refused',()=>{
 const s=model(),r=contextEditReceipt(s,'split','P'),f={distance:'2000',datum:'end'},p=previewContextExact(s,r,f);
 assert.deepEqual(p.position,[3000,0,0]);
 assert.equal(applyContextExact(s,r,f),null);
 assert.equal(applyContextExact(s,r,{...f,distance:'2100'},p),null);
 assert.equal(applyContextExact({...s,modelRevision:5},r,f,p),null);
 const tx=applyContextExact(s,r,f,p);assert.ok(tx);assert.equal(tx.next.segments.length,3);assert.deepEqual(tx.next.nodes[tx.next.selectedNodeId].pos,[3000,0,0]);
 assert.equal(tx.next.history.past.length,1);
});
test('exact length move uses selected endpoint and refuses unsupported rigid/stale/invalid',()=>{
 const s=model(),r=contextEditReceipt(s,'resize','P');assert.ok(r);
 const tx=applyContextExact(s,r,{length:'4200',fixed:'start'});assert.deepEqual(tx.next.nodes.B.pos,[4200,0,0]);assert.deepEqual(tx.next.nodes.A.pos,[0,0,0]);assert.deepEqual(tx.next.nodes.C.pos,[10000,0,0]);assert.equal(tx.next.history.past.length,1);
 assert.equal(applyContextExact(s,r,{length:'0',fixed:'start'}),null);
 assert.equal(applyContextExact({...s,interactionMode:'view'},r,{length:'4200',fixed:'start'}),null);
 assert.equal(contextEditReceipt({...s,segments:[{...s.segments[0],properties:{type:'FLANGE'}},s.segments[1]]},'resize','P'),null);
});
test('exact node XYZ matches one atomic rigid-preserving translation; selection and epoch bind',()=>{
 const s={...model(),selectedNodeId:'B',selectedSegmentId:null},r=contextEditReceipt(s,'move','B');
 const tx=applyContextExact(s,r,{xyz:'4000, 300, 20'});assert.deepEqual(tx.next.nodes.B.pos,[4000,300,20]);assert.deepEqual(tx.next.nodes.A.pos,[0,0,0]);assert.equal(tx.next.history.past.length,1);
 assert.equal(applyContextExact(s,r,{xyz:'1,2'}),null);assert.equal(currentContextEdit({...s,selectedNodeId:'A'},r),false);assert.equal(currentContextEdit({...s,interactionEpoch:3},r),false);
});
test('offset reroute keeps endpoints and requires review on same fields; exact five legs',()=>{
 const s=model(),r=contextEditReceipt(s,'reroute','P'),f={axis:'Y',offset:'750',lead:'1000',tail:'1000'},p=previewContextExact(s,r,f);
 assert.equal(p.newLength,6500);assert.equal(applyContextExact(s,r,f),null);assert.equal(applyContextExact(s,r,{...f,offset:'800'},p),null);
 const tx=applyContextExact(s,r,f,p);assert.equal(tx.next.segments.length,6);assert.deepEqual(tx.next.nodes.A.pos,[0,0,0]);assert.deepEqual(tx.next.nodes.B.pos,[5000,0,0]);assert.equal(tx.next.history.past.length,1);
 assert.equal(previewContextExact(s,r,{...f,axis:'X'}),null);
});
