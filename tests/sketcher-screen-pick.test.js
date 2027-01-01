import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { resolveScreenPick, screenDistanceToSegment, projectedIncidentEndpoint } from '../src/sketcher/viewport/screenPick.js';
import { routePipe } from '../src/sketcher/commands/routeTransaction.js';
import { fitPhysicalElbowAtNode,applyPhysicalElbowAtNode } from '../src/sketcher/commands/quickElbowFit.js';
import { resolveNormalizedComponent } from '../src/sketcher/masterDb/normalizedComponentLookup.js';

function makeOrthoCamera() {
  const cam = new THREE.OrthographicCamera(-2000, 2000, 2000, -2000, 0.1, 100000);
  cam.position.set(0, 0, 10000);
  cam.up.set(0, 1, 0);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

test('screenDistanceToSegment measures perpendicular distance inside segment bounds', () => {
  const d = screenDistanceToSegment(50, 106, 0, 100, 100, 100);
  assert.equal(Math.round(d.dist), 6);
  assert.equal(d.t, 0.5);
});

test('resolveScreenPick selects thin pipe within 9px screen aperture and misses outside aperture', () => {
  const camera = makeOrthoCamera();
  const nodes = {
    N001: { pos: [0, 0, 0], type: 'free' },
    N002: { pos: [1000, 0, 0], type: 'free' },
  };
  const segments = [{ id: 'S001', startNode: 'N001', endNode: 'N002', type: 'PIPE' }];
  // width=1000, height=1000 -> world [-2000..2000] maps x=500 to px=625, y=0 to py=500
  const hit = resolveScreenPick({
    pointerPx: { x: 625, y: 505 },
    camera,
    size: { width: 1000, height: 1000 },
    nodes,
    segments,
  });
  assert.equal(hit?.kind, 'segment');
  assert.equal(hit?.id, 'S001');

  const miss = resolveScreenPick({
    pointerPx: { x: 625, y: 520 },
    camera,
    size: { width: 1000, height: 1000 },
    nodes,
    segments,
  });
  assert.equal(miss, null);
});

test('resolveScreenPick prioritizes node over pipe near endpoint even with overlapping component', () => {
  const camera = makeOrthoCamera();
  const nodes = {
    N001: { pos: [0, 0, 0], type: 'free' },
    N002: { pos: [200, 0, 0], type: 'free' },
  };
  const segments = [{ id: 'V001', startNode: 'N001', endNode: 'N002', type: 'VALVE' }];
  // N001 at (0,0,0) -> (500, 500); N002 at (200,0,0) -> (550, 500)
  const nearN001 = resolveScreenPick({
    pointerPx: { x: 506, y: 502 },
    camera,
    size: { width: 1000, height: 1000 },
    nodes,
    segments,
  });
  assert.equal(nearN001?.kind, 'node');
  assert.equal(nearN001?.id, 'N001');
});

test('resolveScreenPick respects isolated branch visibility scope', () => {
  const camera = makeOrthoCamera();
  const nodes = {
    N001: { pos: [0, 0, 0], type: 'free' },
    N002: { pos: [1000, 0, 0], type: 'free' },
    N003: { pos: [0, 800, 0], type: 'free' },
    N004: { pos: [1000, 800, 0], type: 'free' },
  };
  const segments = [
    { id: 'S001', startNode: 'N001', endNode: 'N002', type: 'PIPE', properties: { pipelineRef: 'L1' } },
    { id: 'S002', startNode: 'N003', endNode: 'N004', type: 'PIPE', properties: { pipelineRef: 'L2' } },
  ];
  // Isolate line:L1 so L2 at y=800 (py=300) is hidden and unpickable
  const hidden = resolveScreenPick({
    pointerPx: { x: 625, y: 300 },
    camera,
    size: { width: 1000, height: 1000 },
    nodes,
    segments,
    branchId: 'line:L1',
  });
  assert.equal(hidden, null);

  const visible = resolveScreenPick({
    pointerPx: { x: 625, y: 500 },
    camera,
    size: { width: 1000, height: 1000 },
    nodes,
    segments,
    branchId: 'line:L1',
  });
  assert.equal(visible?.kind, 'segment');
  assert.equal(visible?.id, 'S001');
});

test('routePipe attaches explicit B36.10M pipe spec when draftingSpec is set and stays unassumed otherwise', () => {
  const base = {
    nodes: { N001: { pos: [0, 0, 0], type: 'free' } },
    segments: [],
    draftingState: { isDrawing: true, startNodeId: 'N001', currentPos: { x: 0, y: 0, z: 0 } },
    defaultMaterial: 'CARBON STEEL',
    routeBore: 150,
    draftingSpec: null,
  };
  const manual = routePipe(base, [1000, 0, 0]);
  assert.equal(manual.segments[0].bore, 150);
  assert.equal(manual.segments[0].properties, undefined);

  const specState = {
    ...base,
    routeBore:100,
    draftingSpec: { nps: 4, dn: 100, schedule: '40', od_mm: 114.3, wall_mm: 6.02 },
  };
  const withSpec = routePipe(specState, [1000, 0, 0]);
  assert.equal(withSpec.segments[0].bore, 100);
  assert.equal(withSpec.segments[0].properties.od_mm, 114.3);
  assert.equal(withSpec.segments[0].properties.wall_mm, 6.02);
  assert.equal(withSpec.segments[0].properties.pipe.schedule, '40');
});

test('fitPhysicalElbowAtNode converts an eligible 90-degree corner and refuses undersized legs', async () => {
  const elbow90Data = JSON.parse(readFileSync(new URL('../src/sketcher/masterDb/data/ELBOW_90.json', import.meta.url), 'utf8'));
  const lookupElbow = async (q) => resolveNormalizedComponent(q, elbow90Data);

  const longCornerState = {
    interactionMode: 'edit',
    nodes: {
      N001: { pos: [0, 0, 0], type: 'anchor' },
      N002: { pos: [2000, 0, 0], type: 'free' },
      N003: { pos: [2000, 2000, 0], type: 'free' },
    },
    segments: [
      { id: 'S001', startNode: 'N001', endNode: 'N002', properties: { type: 'PIPE', nps: 4, bore: 100, dn_mm: 100, schedule: '40', od_mm: 114.3, wall_mm: 6.02 } },
      { id: 'S002', startNode: 'N002', endNode: 'N003', properties: { type: 'PIPE', nps: 4, bore: 100, dn_mm: 100, schedule: '40', od_mm: 114.3, wall_mm: 6.02 } },
    ],
    routeBore: 100,
    history: { past: [], future: [] },
    historyLimit: null,
  };
  const ok = await fitPhysicalElbowAtNode(longCornerState, 'N002', { lookupElbow });
  assert.equal(ok.ok, true, ok.message);
  assert.ok(ok.patch.segments.length >= 3);

  const shortCornerState = {
    ...longCornerState,
    nodes: {
      N001: { pos: [0, 0, 0], type: 'anchor' },
      N002: { pos: [80, 0, 0], type: 'free' },
      N003: { pos: [80, 80, 0], type: 'free' },
    },
  };
  const rejected = await fitPhysicalElbowAtNode(shortCornerState, 'N002', { lookupElbow });
  assert.equal(rejected.ok, false);
});

test('IM-03A: hover at 4001+ members has same actual screen pick as click and scoped nodes',()=>{
  const camera=makeOrthoCamera(),size={width:1000,height:1000},nodes={N1:{pos:[0,0,0]},N2:{pos:[1000,0,0]}};
  const target={id:'S1',startNode:'N1',endNode:'N2',properties:{pipelineRef:'L1'}};
  for(const count of [4000,4001,10000,50000]){
    const segments=[target,...Array.from({length:count-1},(_,i)=>({id:'f'+i,startNode:'N1',endNode:'N2',properties:{pipelineRef:'L2'}}))];
    const args={camera,size,nodes,segments,pointerPx:{x:625,y:505}};
    assert.equal(resolveScreenPick({...args,hoverPass:true})?.id,'S1');
    assert.equal(resolveScreenPick({...args,hoverPass:false})?.id,'S1');
    assert.equal(resolveScreenPick({...args,hoverPass:true,branchId:'line:L1'})?.id,'S1');
    assert.equal(resolveScreenPick({...args,pointerPx:{x:625,y:520},hoverPass:true}),null);
  }
});

test('IM-03A: async elbow lookup refuses changed graph, mode and epoch; unrelated edits survive',async()=>{
  const data=JSON.parse(readFileSync(new URL('../src/sketcher/masterDb/data/ELBOW_90.json',import.meta.url),'utf8'));
  const p={type:'PIPE',nps:4,bore:100,dn_mm:100,schedule:'40',od_mm:114.3,wall_mm:6.02};
  const make=()=>({interactionMode:'edit',nodes:{N1:{pos:[0,0,0],type:'anchor'},N2:{pos:[2000,0,0],type:'free'},N3:{pos:[2000,2000,0],type:'free'}},segments:[{id:'S1',startNode:'N1',endNode:'N2',properties:p},{id:'S2',startNode:'N2',endNode:'N3',properties:p}],history:{past:[],future:[]},historyLimit:null,modelRevision:0,interactionEpoch:0});
  for(const kind of ['edit','view','epoch','unchanged']){
    let live=make(),applied=0,release;const gate=new Promise(r=>release=r);
    const store={getState:()=>live,setState:patch=>{applied++;live={...live,...patch};return true;}};
    const pending=applyPhysicalElbowAtNode(store,'N2',{lookupElbow:async q=>{await gate;return resolveNormalizedComponent(q,data);}});
    if(kind==='edit')live={...live,modelRevision:1,nodes:{...live.nodes,NEW:{pos:[100,100,100],type:'free'}}};
    if(kind==='view')live={...live,interactionMode:'view',interactionEpoch:1};
    if(kind==='epoch')live={...live,interactionEpoch:1};
    release();const result=await pending;
    assert.equal(result.ok,kind==='unchanged');assert.equal(applied,kind==='unchanged'?1:0);
    if(kind==='edit')assert.ok(live.nodes.NEW);
    assert.equal(live.segments.length,kind==='unchanged'?3:2);
  }
});

test('IM-03A: contradictory manual DN and catalogue spec cannot generate a silent wrong pipe',()=>{
  const base={nodes:{N1:{pos:[0,0,0],type:'free'}},segments:[],draftingState:{isDrawing:true,startNodeId:'N1'},routeBore:150,draftingSpec:{nps:4,dn:100,schedule:'40',od_mm:114.3,wall_mm:6.02}};
  assert.equal(routePipe(base,[1000,0,0]),null);
  const manual=routePipe({...base,draftingSpec:null},[1000,0,0]);assert.equal(manual.segments[0].bore,150);assert.equal(manual.segments[0].properties,undefined);
});


test('projected pipe endpoint precedence uses current incident geometry only',()=>{
 const camera=makeOrthoCamera(),size={width:1000,height:1000};
 const nodes={A:{pos:[0,0,0]},B:{pos:[1000,0,0]},unrelated:{pos:[500,0,0]}};
 const pick=(pointerPx,endpoints=['A','B'])=>projectedIncidentEndpoint({endpoints,nodes,camera,size,pointerPx});
 assert.equal(pick({x:506,y:502}),'A');
 assert.equal(pick({x:625,y:500}),null);
 assert.equal(pick({x:750,y:500}),'B');
 nodes.B={pos:[48,0,0]};
 assert.equal(pick({x:506,y:500}),null,'Short fitting body remains selectable.');
 assert.equal(pick({x:501,y:500}),'A');
});

test('cached candidate order is exhaustive-equivalent during camera moves, outside picks and crossing spans',()=>{
 const camera=makeOrthoCamera(),size={width:1000,height:1000};
 const nodes={A:{pos:[-10000,0,0]},B:{pos:[10000,0,0]},C:{pos:[0,40,10]},D:{pos:[50,40,10]},E:{pos:[0,40,20]},F:{pos:[50,40,20]}};
 const segments=[{id:'long',startNode:'A',endNode:'B'},{id:'back',startNode:'C',endNode:'D'},{id:'front',startNode:'E',endNode:'F'}];
 for(let i=0;i<30;i++){const a='V'+i,b='W'+i;nodes[a]={pos:[i*80-1200,500,0]};nodes[b]={pos:[i*80-1150,600,0]};segments.push({id:'S'+i,startNode:a,endNode:b});}
 const expandedNodes={...nodes},expanded=[...segments];
 for(let i=0;i<4001;i++){const a='X'+i,b='Y'+i;expandedNodes[a]={pos:[20000+i*20,20000,0]};expandedNodes[b]={pos:[20010+i*20,20000,0]};expanded.push({id:'FILL'+i,startNode:a,endNode:b});}
 const points=[{x:500,y:500},{x:503,y:490},{x:506,y:490},{x:600,y:350},{x:-200,y:500},{x:1100,y:500},{x:999,y:499},{x:1,y:500}];
 for(let i=0;i<4;i++){
  camera.position.x=i*70;camera.lookAt(i*70,0,0);camera.updateMatrixWorld(true);
  for(const pointerPx of points){
    const args={camera,size,pointerPx,hoverPass:true};
    assert.deepEqual(resolveScreenPick({...args,nodes:expandedNodes,segments:expanded}),resolveScreenPick({...args,nodes,segments}),JSON.stringify({i,pointerPx}));
  }
 }
 // No frame-stale result after immutable geometry edit.
 const changed={...expandedNodes,C:{pos:[5000,5000,0]},D:{pos:[5100,5000,0]}};
 assert.deepEqual(resolveScreenPick({camera,size,pointerPx:{x:500,y:490},nodes:changed,segments:expanded,hoverPass:true}),
  resolveScreenPick({camera,size,pointerPx:{x:500,y:490},nodes:{...nodes,C:changed.C,D:changed.D},segments,hoverPass:true}));
});

test('50k dense reconstructed camera tie matches exhaustive source order, not bucket order',()=>{
 const nodes={},segments=[];
 for(let i=0;i<50000;i++){
  const x=((i%250)*1000-125000)*0.04,y=(Math.floor(i/250)*1000-100000)*0.04;
  nodes['A'+i]={pos:[x,y,0]};nodes['B'+i]={pos:[x+36,y,0]};
  segments.push({id:'S'+i,startNode:'A'+i,endNode:'B'+i});
 }
 const camera=new THREE.OrthographicCamera(-10000,10000,5600,-5600,.1,1000000);
 camera.position.set(250,0,50000);camera.lookAt(250,0,0);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
 const result=resolveScreenPick({camera,size:{width:1366,height:768},pointerPx:{x:1015,y:545},nodes,segments,hoverPass:true});
 assert.equal(result?.kind,'node');
 // Exact independent exhaustive oracle at unchanged source projection and loop order.
 assert.equal(result.id,'B10499');
 assert.ok(Math.abs(result.pxDist-7.891816891707727)<1e-9);
});
