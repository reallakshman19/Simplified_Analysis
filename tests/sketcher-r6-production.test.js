import test from 'node:test';
import assert from 'node:assert/strict';
import {groupNodeEntries} from '../src/sketcher/viewport/renderIndex.js';
import {recordNodeChanges} from '../src/sketcher/commands/nodeChanges.js';
import {previewTransform,commitTransform} from '../src/sketcher/commands/transformPreview.js';
import {swapNodePatch} from '../src/sketcher/commands/nodePatchHistory.js';
import {placeCatalogueInline,currentCataloguePorts} from '../src/sketcher/commands/placeCatalogueInline.js';
import {analysisToSketcher} from '../src/3d-analysis/project/analysisToSketcher.js';
import {reconcileStagedLinks} from '../src/sketcher/adapters/stagedBranchLinks.js';
const n=(pos,type='free')=>({pos,type});
test('render groups retain untouched types and slots; unknown and topology transitions rebuild',()=>{
 const a={A:n([0,0,0]),B:n([1,0,0],'anchor')},g=groupNodeEntries(a,null);
 const b=recordNodeChanges(a,{...a,A:n([2,0,0])},['A']),h=groupNodeEntries(b,g);
 assert.equal(h.groups.anchor,g.groups.anchor);assert.equal(h.groups.free[0][1],b.A);assert.equal(h.slots,g.slots);
 const c=recordNodeChanges(b,{...b,A:n([2,0,0],'anchor')},['A']),j=groupNodeEntries(c,h);
 assert.equal(j.groups.anchor.length,2);assert.equal(j.groups.free,undefined);
});
test('connected direct move preserves rigid port spacing and sparse exact undo',()=>{
 const nodes={A:n([0,0,0]),B:n([84,0,0]),C:n([1000,0,0])};
 const segments=[{id:'F',startNode:'A',endNode:'B',properties:{type:'FLANGE'}},{id:'P',startNode:'B',endNode:'C',properties:{type:'PIPE'}}];
 const s={nodes,segments,selectedNodeId:'A',selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},history:{past:[],future:[]},historyLimit:null};
 const p=previewTransform(s,{kind:'translate',delta:[0,30,0],preserveRigid:true,source:'node-drag'}),r=commitTransform(s,p);
 assert.deepEqual(r.nodes.A.pos,[0,30,0]);assert.deepEqual(r.nodes.B.pos,[84,30,0]);assert.equal(r.nodes.C,nodes.C);assert.deepEqual(swapNodePatch(r.nodes,r.history.past.at(-1)).nodes,nodes);
});
test('inline source ports are axial, opposite and exact face-to-face',()=>{
 const state={nodes:{A:n([0,0,0]),B:n([1000,0,0])},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',nps:4}}]};
 const r=placeCatalogueInline(state,'P',{query:{componentType:'VALVE_GATE',nps:4,rating:300},row:{faceToFace_mm:200},source:'reference-case'},.5);
 const c=r.segments[1],ports=currentCataloguePorts(c,r.nodes);
 assert.deepEqual(ports.map(p=>p.direction.map(v=>v||0)),[[-1,0,0],[1,0,0]]);
 assert.equal(r.nodes[c.endNode].pos[0]-r.nodes[c.startNode].pos[0],200);
});
test('analysis return retains source provenance and uses edited physical section',()=>{
 const g=analysisToSketcher({A:{pos:[0,0,0],rawProperties:{sketcherSourceMeta:{sourceBranchId:'B0'}}}},[{id:'P',startNode:'A',endNode:'A',compType:'PIPE',od_in:4,wt_in:.25,rawProperties:{sourceRecordId:'C1',catalogueRecord:{id:'ref'},pipe:{od_mm:50,wall_mm:1}}}]);
 assert.equal(g.nodes.A.meta.sourceBranchId,'B0');assert.equal(g.segments[0].properties.catalogueRecord.id,'ref');assert.equal(g.segments[0].properties.pipe.od_mm,101.6);assert.equal(g.segments[0].properties.pipe.wall_mm,6.35);
});
test('missing explicit reference remains unresolved with precise evidence',()=>{
 const nodes={},segments=[],records=[],branches=[{id:'B0',name:'branch',attributes:{HREF:'missing',HPOS:{x:0,y:0,z:0}}}];
 const l=reconcileStagedLinks(nodes,segments,branches,records)[0];assert.equal(l.status,'unresolved');assert.equal(l.evidenceClass,'REFERENCE_NOT_FOUND');assert.equal(l.referenceCandidateCount,0);
});

import {deriveSourceElbow} from '../src/sketcher/adapters/sourcePhysicalEvidence.js';
test('source 45 degree bend keeps exact ports and rejects degenerate or conflicting records',()=>{
  const a=[-95,0,0],b=[95/Math.sqrt(2),0,-95/Math.sqrt(2)],v=[0,0,0];
  const arc=deriveSourceElbow(a,b,v,'45degree',168.3);
  assert.ok(arc);assert.ok(Math.abs(arc.sweep-Math.PI/4)<1e-12);
  for(const [pos,d] of [[a,arc.start],[b,arc.end]])assert.ok(pos.every((x,i)=>Math.abs(x-arc.center[i]-arc.radius*d[i])<1e-8));
  assert.equal(deriveSourceElbow(a,b,v,'90degree',168.3),null);
  assert.equal(deriveSourceElbow(v,v,v,'0.2865degree',168.3),null);
});
test('live catalogue ports reflect changed coordinates without rewriting placement evidence',()=>{
  const s={startNode:'A',endNode:'B',properties:{cataloguePorts:[{role:'start',placementDirection:[-1,0,0]},{role:'end',placementDirection:[1,0,0]}]}};
  const p=currentCataloguePorts(s,{A:n([0,0,0]),B:n([0,100,0])});
  assert.deepEqual(p[1].direction,[0,1,0]);assert.deepEqual(p[1].placementDirection,[1,0,0]);
});

import {integrateSourceSupportTopology} from '../src/sketcher/adapters/sourceSupportTopology.js';
import {deleteGraphSelection} from '../src/sketcher/commands/multiSpanTransaction.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
import {limitViewportLabels} from '../src/sketcher/viewport/labelBudget.js';
test('support integration splits only a unique exact interior and preserves the restraint state',()=>{
 const nodes={A:n([0,0,0]),B:n([1000,0,0]),S:{...n([400,0,0]),meta:{sourceBranchId:'B0',sourceSupportRecords:['R']}},T:{...n([400,1,0]),meta:{sourceBranchId:'B0',sourceSupportRecords:['T']}}};
 const seg={id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',sourceBranchId:'B0'}},records=[{entityIds:['P']}];
 const r=integrateSourceSupportTopology(nodes,[seg],records);
 assert.equal(r.counts.attachedInterior,1);assert.equal(r.counts.offPipe,1);assert.equal(r.segments.reduce((s,x)=>s+x.length,0),1000);assert.equal(r.segments[0].endNode,'S');assert.equal(nodes.S.type,'free');assert.equal(records[0].entityIds.length,2);
});
test('multi-span delete restores noncontiguous original topology and order',()=>{
 const nodes={A:n([0,0,0]),B:n([1,0,0]),C:n([2,0,0]),D:n([3,0,0])},segments=[{id:'P1',startNode:'A',endNode:'B'},{id:'P2',startNode:'C',endNode:'D'},{id:'P3',startNode:'B',endNode:'C'}];
 const state={nodes,segments,history:{past:[],future:[]}},r=deleteGraphSelection(state,['B'],[]);
 assert.deepEqual(r.segments.map(s=>s.id),['P2']);assert.equal(r.nodes.B,undefined);
 const u=swapGraphPatch(r.nodes,r.segments,r.history.past[0]);assert.deepEqual(u.nodes,nodes);assert.deepEqual(u.segments,segments);
 const redo=swapGraphPatch(u.nodes,u.segments,u.inverse);assert.deepEqual(redo.nodes,r.nodes);assert.deepEqual(redo.segments,r.segments);
});
test('label budget retains individual selection and does not mutate inputs',()=>{
 const ns=Array.from({length:1000},(_,i)=>['N'+i,{}]),ss=Array.from({length:1000},(_,i)=>({id:'S'+i}));
 const r=limitViewportLabels(ns,ss,'N999','S999',100);
 assert.equal(r.nodes.length+r.segments.length,100);assert.equal(r.nodes[0][0],'N999');assert.equal(r.segments[0].id,'S999');assert.equal(ns.length,1000);
});
