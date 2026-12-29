import test from 'node:test';import assert from 'node:assert/strict';import {proposeCiiMicroSpan,matchCiiMicroSpanReceipt} from '../src/sketcher/adapters/cii14MicroSpanReview.js';
const base={pipe:{id:'pipe'},keep:{id:'station',station:5,point:[0,0,0]},remove:{id:'tangent',station:null,point:[.0005,0,0]},arc:{id:'bend',radius:100,center:[.0005,100,0],sweep:Math.PI/2},far:{id:'far',point:[100.0005,100,0]}};
test('reviewed shared tangent preserves exact radius and fixed far point; refuses source ownership and out-of-bound edits',()=>{
 const r=proposeCiiMicroSpan(base);assert.ok(r.ok,r.reason);assert.equal(r.radiusMm,100);assert.deepEqual(r.farPoint,base.far.point);for(const p of [r.arrival,r.departure])assert.ok(Math.abs(Math.hypot(...p.map((x,i)=>x-r.newCenter[i]))-100)<1e-11);
 assert.equal(proposeCiiMicroSpan({...base,remove:{...base.remove,station:6}}).ok,false);
 assert.equal(proposeCiiMicroSpan({...base,remove:{...base.remove,protected:true}}).ok,false);
 assert.equal(proposeCiiMicroSpan({...base,remove:{...base.remove,point:[.003,0,0]}}).ok,false);
 const a={...r,tangentMismatchRad:1e-6,sourceRecordId:'s',arcSourceRecordId:'e'};assert.ok(matchCiiMicroSpanReceipt(a,{...a},true));assert.equal(matchCiiMicroSpanReceipt(a,{...a,newCenter:[1,2,3]},true),false);assert.equal(matchCiiMicroSpanReceipt(a,{...a,station:8},true),false);assert.equal(matchCiiMicroSpanReceipt(a,{...a,removeId:'other'},true),false);assert.ok(matchCiiMicroSpanReceipt(a,{...a,removeId:'peer'}));
});
import {previewCii14MicroSpan,commitCii14MicroSpan} from '../src/sketcher/adapters/cii14MicroSpanReview.js';
test('target atomic edit preserves original element ownership, source custody, and rejects stale or protected tangent',()=>{
 const node=(pos,station)=>({pos,type:'free',meta:station?{sourceNodeId:station}:{}});
 const seg=(id,startNode,endNode,type,sourceRecordId,arc)=>({id,startNode,endNode,properties:{type,sourceRecordId,...(arc?{sourceElbowArc:arc}:{})}});
 const nodes={p:node([-100,-100,0],4),station:node([0,0,0],5),tangent:node([.0005,0,0]),far:node([100.0005,100,0],6)};
 const segments=[seg('up','p','station','ELBOW','up',{radius:100,center:[0,-100,0],arrival:nodes.p.pos,departure:nodes.station.pos,sweep:Math.PI/2}),seg('pipe','station','tangent','PIPE','s'),seg('bend','tangent','far','ELBOW','e',{radius:100,center:[.0005,100,0],arrival:nodes.tangent.pos,departure:nodes.far.pos,sweep:Math.PI/2})];
 const sourceModel={records:[{id:'s',raw:{rawAttributes:{'CII-ELEMENT':5}}},{id:'e',raw:{rawAttributes:{'CII-ELEMENT':5}}}],cii14GeometryReview:{fittingReviews:[{}]}};
 const s={nodes,segments,sourceModel,interactionMode:'edit',history:{past:[],future:[]},historyLimit:20,modelRevision:0,interactionEpoch:0};
 const p=previewCii14MicroSpan(s,['pipe'],true);assert.ok(p.ok,p.reason);assert.equal(p.receipts[0].sourceElement,5);assert.equal(Object.keys(p.nodes).length,3);assert.equal(p.segments.length,2);assert.equal(commitCii14MicroSpan({...s,modelRevision:1},p),null);const q=commitCii14MicroSpan(s,p);assert.ok(q);assert.equal(q.sourceModel.records,sourceModel.records);assert.equal(q.history.past.length,1);assert.deepEqual(q.nodes.far,nodes.far);
 const changed={...sourceModel,records:[sourceModel.records[0],{id:'e',raw:{rawAttributes:{'CII-ELEMENT':6}}}]};assert.equal(previewCii14MicroSpan({...s,sourceModel:changed},['pipe'],true).ok,false);assert.equal(previewCii14MicroSpan({...s,nodes:{...nodes,tangent:{...nodes.tangent,support:{kind:'ANCHOR'}}}},['pipe'],true).ok,false);
});
