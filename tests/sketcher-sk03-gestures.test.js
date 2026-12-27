import test from 'node:test';
import assert from 'node:assert/strict';
import {exactRouteTarget,routeDirection,stationWitness,commitStation,contextDock} from '../src/sketcher/commands/routeStation.js';
import {routeHistoryTransaction} from '../src/sketcher/commands/routeTransaction.js';
const n=pos=>({pos,type:'free'}),p=(id,a,b)=>({id,startNode:a,endNode:b,properties:{type:'PIPE',massKg:20}});
const model=()=>({nodes:{A:n([0,0,0]),B:n([1000,0,0])},segments:[p('P','A','B')],modelRevision:5,interactionEpoch:2,interactionMode:'edit',history:{past:[],future:[]},draftingState:{isDrawing:false,startNodeId:null}});
test('actual model coordinates and signed axis length unit conversion',()=>{
 assert.deepEqual(exactRouteTarget({text:'1, 2, -3',inputMode:'xyz',units:'m'}),[1000,2000,-3000]);
 assert.deepEqual(exactRouteTarget({text:'10',inputMode:'axis',units:'in',axis:'-Z',start:[10,20,30]}),[10,20,-224]);
 assert.equal(exactRouteTarget({text:'1e308,2,3',inputMode:'xyz',units:'m'}),null);
 assert.equal(exactRouteTarget({text:'100',inputMode:'axis',axis:'AUTO',start:[0,0,0]}),null);
});
test('automatic extension follows previous signed leg; ambiguous branch refused without explicit choice',()=>{
 const s=model();assert.deepEqual(routeDirection(s,'B'),[1,0,0]);assert.deepEqual(routeDirection(s,'A'),[-1,0,0]);
 s.nodes.C=n([1000,1000,0]);s.segments=[...s.segments,p('Q','B','C')];assert.equal(routeDirection(s,'B'),null);
 s.draftingState.lastSegmentId='P';assert.deepEqual(routeDirection(s,'B'),[1,0,0]);
 assert.deepEqual(exactRouteTarget({text:'200',inputMode:'axis',axis:'AUTO',start:s.nodes.B.pos,direction:routeDirection(s,'B')}),[1200,0,0]);
});
test('actual circular arc tangent vs chord and invalid changed arc',()=>{
 const s={nodes:{A:n([100,0,0]),B:n([0,100,0])},segments:[{id:'E',type:'ELBOW',startNode:'A',endNode:'B',properties:{type:'ELBOW',sourceElbowArc:{arrival:[100,0,0],departure:[0,100,0],center:[0,0,0],radius:100,start:[1,0,0],end:[0,1,0]}}}],draftingState:{}};
 assert.deepEqual(routeDirection(s,'B'),[-1,0,0]);s.nodes.B=n([0,120,0]);assert.equal(routeDirection(s,'B'),null);
});
test('exact station from end or off-centre hit, preview no mutation, atomic apply and pipe mass closure',()=>{
 const s=model(),before=JSON.stringify(s),start=stationWitness(s,'P',{distanceMm:250,datum:'start'}),end=stationWitness(s,'P',{distanceMm:750,datum:'end'}),hit=stationWitness(s,'P',{hit:[250,5,0]});
 assert.deepEqual(start.position,[250,0,0]);assert.deepEqual(start.position,end.position);assert.deepEqual(start.position,hit.position);assert.equal(JSON.stringify(s),before);
 const tx=commitStation(s,start);assert.deepEqual(tx.nodes[tx.selectedNodeId].pos,[250,0,0]);assert.equal(tx.segments.length,2);assert.equal(tx.segments.reduce((v,x)=>v+x.length,0),1000);assert.equal(tx.segments.reduce((v,x)=>v+x.properties.massKg,0),20);assert.equal(tx.history.past.length,1);
 for(const next of [{...s,modelRevision:6},{...s,interactionEpoch:3},{...s,interactionMode:'view'},{...s,nodes:{...s.nodes}}])assert.equal(commitStation(next,start),null);
 assert.equal(stationWitness(s,'P',{distanceMm:0}),null);assert.equal(stationWitness(s,'P',{distanceMm:1000}),null);
});
test('route start at existing free node stays unchanged; duplicate edge cannot be committed',()=>{
 const s=model(),start=routeHistoryTransaction(s,s.nodes.B.pos,'B');assert.equal(start.nodes,s.nodes);assert.equal(start.segments,s.segments);const attempted=routeHistoryTransaction({...s,...start},s.nodes.A.pos,'A');assert.equal(attempted,null);
 const next=routeHistoryTransaction({...s,...start},[1500,0,0]);assert.equal(next.segments.length,2);assert.equal(next.draftingState.lastSegmentId,next.segments[1].id);
});
test('context screen anchor clamps and falls back inside viewport',()=>{
 assert.deepEqual(contextDock({x:450,y:280,z:0},480,320,170,100),{x:264,y:164});
 assert.deepEqual(contextDock({x:-1,y:200,z:0},480,320,170,100),{x:8,y:125});
});
import {compactContextDock} from '../src/sketcher/commands/routeStation.js';
test('compact context avoids exact source-style anchor and preview points with deterministic fallback',()=>{
 const anchor={x:175,y:185,z:0},preview=[{x:205,y:160,z:0},{x:240,y:145,z:0}];for(const width of [375,1000]){const d=compactContextDock(anchor,width,390,320,180,preview);assert.ok(d.x>=6&&d.x+320<=width-6&&d.y>=6&&d.y+180<=384);assert.equal(d.covered,0);}
 const d=compactContextDock({x:10,y:10,z:0},250,80,238,68,[]);assert.equal(d.x,6);assert.equal(d.y,6);assert.equal(d.covered,1);
});
