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

import {readFileSync} from 'node:fs';
import {stagedToSketch} from '../src/sketcher/adapters/stagedToSketch.js';
import {fitCatalogueElbow} from '../src/sketcher/commands/fitCatalogueElbow.js';
import {resolveNormalizedComponent} from '../src/sketcher/masterDb/normalizedComponentLookup.js';
import {numericNps} from '../src/sketcher/masterDb/normalizedFlangeLookup.js';
test('original ASIM supports connect at exact original locations without inferred restraint or pipe length loss',()=>{
 const raw=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8')),g=stagedToSketch(raw);
 assert.deepEqual(g.summary.supportTopology,{existingPort:56,attachedInterior:1021,ambiguous:0,offPipe:254,splitNodes:524});
 assert.equal(g.segments.length,3670);assert.equal(g.summary.records,4608);assert.equal(g.summary.exactLinks,164);
 const byId=new Map(g.segments.map(s=>[s.id,s])),used=new Set(g.segments.flatMap(s=>[s.startNode,s.endNode]));
 const supportNodes=Object.entries(g.nodes).filter(([,n])=>n.meta?.sourceSupportRecords?.length);
 assert.equal(supportNodes.filter(([id])=>used.has(id)).reduce((t,[,n])=>t+n.meta.sourceSupportRecords.length,0),1077);
 assert.ok(supportNodes.every(([,n])=>n.type==='free'));
 for(const r of g.sourceModel.records.filter(r=>r.type==='PIPE'&&r.entityIds.length>1)){
   const a=r.raw.attributes.APOS,b=r.raw.attributes.LPOS;
   if(!a||!b)continue;
   const expected=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),actual=r.entityIds.reduce((t,id)=>{const s=byId.get(id),x=g.nodes[s.startNode].pos,y=g.nodes[s.endNode].pos;return t+Math.hypot(...x.map((v,i)=>v-y[i]));},0);
   assert.ok(Math.abs(expected-actual)<1e-7);
 }
});
test('30 actual upstream catalogue elbows fit exact tangent lengths and undo topology',()=>{
 const d=JSON.parse(readFileSync(new URL('../src/sketcher/masterDb/data/ELBOW_90.json',import.meta.url),'utf8')),keys=new Map();
 for(const r of d.rows){const k=numericNps(r.nps)+'|'+r.schedule;keys.set(k,(keys.get(k)||0)+1);}
 let cases=0;
 for(const r of d.rows.filter(r=>r.dataStatus==='READY'&&keys.get(numericNps(r.nps)+'|'+r.schedule)===1)){
   const q={componentType:'ELBOW_90',nps:numericNps(r.nps),schedule:r.schedule},hit=resolveNormalizedComponent(q,d),R=hit?.row.c2e_mm;
   if(!(R>hit.row.od_mm/2))continue;
   const L=R*10,props={type:'PIPE',nps:q.nps,bore:Number(r.dn),schedule:q.schedule},nodes={A:n([-L,0,0]),B:n([0,0,0]),C:n([0,L,0])},segments=[{id:'P1',startNode:'A',endNode:'B',properties:props},{id:'P2',startNode:'B',endNode:'C',properties:props}],state={nodes,segments,history:{past:[],future:[]}};
   const tx=fitCatalogueElbow(state,'B',hit),bend=tx.segments.find(s=>s.id===tx.selectedSegmentId);assert.ok(Math.abs(bend.length-R*Math.PI/2)<1e-9);
   const undo=swapGraphPatch(tx.nodes,tx.segments,tx.history.past[0]);assert.deepEqual(undo.nodes,nodes);assert.deepEqual(undo.segments,segments);
   const redo=swapGraphPatch(undo.nodes,undo.segments,undo.inverse);assert.deepEqual(redo.nodes,tx.nodes);assert.deepEqual(redo.segments,tx.segments);
   if(++cases===30)break;
 }
 assert.equal(cases,30);
});

import {entryLayout,entryDirtySlots} from '../src/sketcher/viewport/renderIndex.js';
import {visibilityChangedSlots,visibleInstance} from '../src/sketcher/viewport/visibilitySlots.js';
test('known node edit keeps stable layout and exact dirty slots',()=>{
 const a={A:n([0,0,0]),B:n([1,0,0]),C:n([2,0,0])},g=groupNodeEntries(a,null),b=recordNodeChanges(a,{...a,B:n([1,4,0])},['B']),h=groupNodeEntries(b,g);
 assert.equal(entryLayout(h.groups.free),entryLayout(g.groups.free));assert.deepEqual(entryDirtySlots(g.groups.free,h.groups.free),[1]);assert.equal(entryDirtySlots([],h.groups.free),null);
});
test('isolation changes only necessary slots and preserves entity identity',()=>{
 const i=new Map([['A',0],['B',1],['C',2]]),a=new Set(['A','B']),b=new Set(['B','C']);
 assert.deepEqual(visibilityChangedSlots(i,null,a),[2]);assert.deepEqual(visibilityChangedSlots(i,a,b),[0,2]);assert.deepEqual(visibilityChangedSlots(i,b,null),[0]);assert.equal(visibleInstance('A',b),false);assert.equal(visibleInstance('A',null),true);
});
test('off-pipe support reports nearest finite segment without snapping or assigning restraint',()=>{
 const nodes={A:n([0,0,0]),B:n([10,0,0]),S:{...n([12,3,0]),meta:{sourceBranchId:'B0',sourceSupportRecords:['R']}}};
 const seg={id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',sourceBranchId:'B0'}};
 const r=integrateSourceSupportTopology(nodes,[seg],[]);
 assert.equal(r.counts.offPipe,1);assert.deepEqual(nodes.S.pos,[12,3,0]);assert.equal(nodes.S.type,'free');assert.ok(Math.abs(nodes.S.meta.sourceSupportAttachment.nearestSameBranchPipe.distanceMm-Math.sqrt(13))<1e-12);assert.equal(r.segments[0],seg);
});

import {createInstanceAabbIndex,rayHitsBounds} from '../src/sketcher/viewport/instanceAabbIndex.js';
test('batch BVH refit excludes hidden slots and restores exact picking candidates',()=>{
 const boxes=Array.from({length:1000},(_,i)=>[i,0,0,i+.5,1,1]),index=createInstanceAabbIndex(boxes);
 const hidden=boxes.map((box,i)=>[i,i%10?null:box]),stats=index.refitMany(hidden);
 assert.equal(stats.changed,1000);assert.ok(stats.internal<1000);
 const origin=[-1,.5,.5],direction=[1,0,0],expected=hidden.filter(([,box])=>rayHitsBounds(origin,direction,box)).map(([i])=>i);
 assert.deepEqual(index.query(origin,direction).sort((a,b)=>a-b),expected);
 index.refitMany(boxes.map((box,i)=>[i,box]));assert.equal(index.query(origin,direction).length,1000);
});

import {fitCatalogueCap,fitCatalogueTee} from '../src/sketcher/commands/fitCatalogueTerminalAndTee.js';
test('actual source caps and tees fit exact ports and preserve reversible topology',()=>{
 for(const type of ['CAP','TEE_STRAIGHT']){
  const d=JSON.parse(readFileSync(new URL('../src/sketcher/masterDb/data/'+type+'.json',import.meta.url),'utf8'));let cases=0;
  for(const r of d.rows.filter(r=>r.dataStatus==='READY')){
   const q={componentType:type,nps:numericNps(r.nps),schedule:r.schedule},hit=resolveNormalizedComponent(q,d);if(!hit)continue;
   const dim=type==='CAP'?hit.row.overCap_mm:Math.max(hit.row.c2e_mm,hit.row.branchC2e_mm);if(!(dim>0&&hit.row.od_mm>0))continue;
   const L=dim*10,props={type:'PIPE',nps:q.nps,bore:Number(r.dn),schedule:q.schedule},nodes={A:n([-L,0,0]),B:n([0,0,0]),...(type==='TEE_STRAIGHT'?{C:n([L,0,0]),D:n([0,L,0])}:{})};
   const segments=[{id:'P1',startNode:'A',endNode:'B',properties:props},...(type==='TEE_STRAIGHT'?[{id:'P2',startNode:'B',endNode:'C',properties:props},{id:'P3',startNode:'B',endNode:'D',properties:props}]:[])],state={nodes,segments,history:{past:[],future:[]}};
   const tx=type==='CAP'?fitCatalogueCap(state,'B',hit,'E'):fitCatalogueTee(state,'B',hit);assert.ok(tx);
   const fittings=tx.segments.filter(s=>s.properties.catalogueEnvelopeOnly);assert.equal(fittings.length,type==='CAP'?1:3);
   for(const fit of fittings){const a=tx.nodes[fit.startNode].pos,b=tx.nodes[fit.endNode].pos;assert.ok(Math.abs(Math.hypot(...a.map((v,i)=>v-b[i]))-fit.properties.componentLength_mm)<1e-8);assert.equal(fit.properties.od_mm,hit.row.od_mm);}
   if(type==='TEE_STRAIGHT'){assert.equal(tx.nodes.B.meta.catalogueTeeGroup.componentWeight_kg,hit.row.componentWeight_kg);assert.ok(fittings.every(s=>s.properties.componentWeight_kg===null));}
   const undo=swapGraphPatch(tx.nodes,tx.segments,tx.history.past.at(-1));assert.deepEqual(undo.nodes,nodes);assert.deepEqual(undo.segments,segments);
   const redo=swapGraphPatch(undo.nodes,undo.segments,undo.inverse);assert.deepEqual(redo.nodes,tx.nodes);assert.deepEqual(redo.segments,tx.segments);
   if(++cases===15)break;
  }
  assert.equal(cases,15);
 }
});

import {sketcherToCanonicalGeometry,canonicalGeometryToSketcher} from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
import {validateNativeSketch} from '../src/sketcher/adapters/nativeSketchFile.js';
import {solveSpatialFrame} from '../src/core/solvers/frame/solveSpatialFrame.js';
test('58 actual-section straight-pipe canonical transfer and independent hand-calculation cases',()=>{
 const d=JSON.parse(readFileSync(new URL('../src/sketcher/masterDb/data/PIPE.json',import.meta.url),'utf8'));
 const rows=d.rows.filter(r=>r.dataStatus==='READY'&&r.odMm>2*r.wallMm&&r.wallMm>0).filter((r,i,a)=>a.findIndex(x=>x.odMm===r.odMm&&x.wallMm===r.wallMm)===i).slice(0,29);
 assert.equal(rows.length,29);
 for(const [i,row] of rows.entries()){
  const D=row.odMm,t=row.wallMm,di=D-2*t,A=Math.PI/4*(D**2-di**2),I=Math.PI/64*(D**4-di**4),J=2*I,L=1000+50*i,E=200000,G=77000;
  const graph={version:1,workingPlane:'XY',nodes:{A:{pos:[0,0,0],type:'anchor',restraint:{x:true,y:true,z:true,rx:true,ry:true,rz:true}},B:{pos:[L,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',type:'PIPE',length:L,properties:{type:'PIPE',material:'Carbon Steel',pipe:{od_mm:D,wall_mm:t,dn_mm:row.dn,schedule:row.schedule},catalogueRecord:row}}]};
  const reopened=JSON.parse(JSON.stringify(graph));validateNativeSketch(reopened);
  const canonical=sketcherToCanonicalGeometry(reopened.nodes,reopened.segments,{source:'sketcher',unit:'mm'});assert.equal(canonical.valid,true);
  const back=canonicalGeometryToSketcher(canonical);assert.equal(back.segments[0].properties.pipe.wall_mm,t);assert.equal(back.segments[0].properties.pipe.od_mm,D);assert.equal(back.segments[0].properties.catalogueRecord.id,row.id);
  for(const mode of ['axial','bend-torsion']){
   const F=mode==='axial'?5*A:5*I/(L*D/2),T=5*J/(D/2),loads=mode==='axial'?{x:F}:{y:F,mx:T};
   // Explicit benchmark inputs; not production defaults or assumed service loads.
   const result=solveSpatialFrame(canonical,{material:'Carbon Steel',tInstall:70,tOperate:70,modulusMPa:E,shearModulusMPa:G,thermalStrain:0,poisson:.3,accelerationMmS2:[0,0,0],densityKgM3:7850,linearSolver:mode==='axial'?'dense':'sparse',nodeOverrides:{B:{loads}}});
   assert.equal(result.status,'CALCULATED',result.warnings.join('; '));
   const u=result.nodeResults.B.displacement,reaction=result.nodeResults.A.reaction;
   const expected=mode==='axial'?[[u[0],F*L/(E*A)],[reaction[0],-F]]:[[u[1],F*L**3/(3*E*I)],[u[3],T*L/(G*J)],[reaction[1],-F],[reaction[3],-T],[reaction[5],-F*L]];
   for(const [actual,reference] of expected)assert.ok(Math.abs(actual-reference)<=1e-8*Math.max(1e-12,Math.abs(reference)),row.id+' '+mode);
   assert.ok(result.globalEquilibrium.slice(0,3).every(v=>Math.abs(v)<1e-7));assert.ok(result.globalEquilibrium.slice(3).every(v=>Math.abs(v)<1e-5));
  }
 }
});

import {attachSourceSupport,sourceSupportCandidates} from '../src/sketcher/commands/attachSourceSupport.js';
test('pointer translation carries sparse node records and commits exact connected graph',()=>{
 const nodes={A:n([0,0,0]),B:n([100,0,0]),C:n([200,0,0])},segments=[{id:'F',startNode:'A',endNode:'B',properties:{type:'FLANGE'}},{id:'P',startNode:'B',endNode:'C',properties:{type:'PIPE'}}];
 const state={nodes,segments,selectedNodeId:'A',selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},history:{past:[],future:[]}};
 const p=previewTransform(state,{kind:'translate',delta:[0,25,0],preserveRigid:true,source:'node-drag'});
 assert.equal(p.result.nodes,undefined);assert.deepEqual(Object.keys(p.result.changedNodes),['A','B']);
 const next=commitTransform(state,p);assert.equal(next.nodes.C,nodes.C);assert.deepEqual(next.nodes.B.pos,[100,25,0]);assert.deepEqual(swapNodePatch(next.nodes,next.history.past.at(-1)).nodes,nodes);
 assert.equal(commitTransform({...state,selectedNodeId:'C'},p),null);
});
test('explicit support reconciliation keeps source coordinate and exact undo/redo',()=>{
 const nodes={A:n([0,0,0]),B:n([100,0,0]),S:{...n([40,.001,0]),meta:{sourceBranchId:'B0',sourceSupportRecords:['R']}}},segments=[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',sourceBranchId:'B0'}}],state={nodes,segments,history:{past:[],future:[]}};
 assert.equal(sourceSupportCandidates(state,'S').length,1);assert.equal(attachSourceSupport(state,'S','P',.0001),null);
 const tx=attachSourceSupport(state,'S','P',.002);assert.deepEqual(tx.nodes.S.pos,[40,0,0]);assert.deepEqual(tx.nodes.S.meta.sourceSupportAttachment.originalPosition,[40,.001,0]);assert.equal(tx.nodes.S.type,'free');assert.equal(tx.segments.reduce((s,v)=>s+v.length,0),100);
 const u=swapGraphPatch(tx.nodes,tx.segments,tx.history.past.at(-1));assert.deepEqual(u.nodes,nodes);assert.deepEqual(u.segments,segments);const redo=swapGraphPatch(u.nodes,u.segments,u.inverse);assert.deepEqual(redo.nodes,tx.nodes);assert.deepEqual(redo.segments,tx.segments);
});
test('canonical transfer retains actual component mass and does not duplicate grouped tee mass',()=>{
 const nodes={A:n([0,0,0]),B:n([100,0,0])},s={id:'V',startNode:'A',endNode:'B',properties:{type:'VALVE',componentWeight_kg:42}};
 assert.equal(sketcherToCanonicalGeometry(nodes,[s]).segments[0].meta.massKg,42);
 assert.equal(sketcherToCanonicalGeometry(nodes,[{...s,properties:{...s.properties,catalogueGroupId:'T'}}]).segments[0].meta.massKg,undefined);
});

import {buildSpatialChunks,updateSpatialChunks} from '../src/sketcher/viewport/spatialRenderChunks.js';
import {valveDimensionPose} from '../src/sketcher/commands/valveDimensionFrame.js';
test('spatial chunks preserve stable membership and update only a dirty leaf',()=>{
 const nodes=Object.fromEntries(Array.from({length:25000},(_,i)=>['N'+i,n([i*100,0,0])])),g=groupNodeEntries(nodes,null),a=buildSpatialChunks(g.groups.free,e=>e[1].pos,1024);
 assert.equal(a.chunks.flat().length,25000);assert.ok(a.chunks.every(c=>c.length<=1024));
 const next=recordNodeChanges(nodes,{...nodes,N100:n([10000,20,0])},['N100']),h=groupNodeEntries(next,g),b=updateSpatialChunks(h.groups.free,e=>e[1].pos,1024,a);
 assert.equal(b.chunks.filter((c,i)=>c!==a.chunks[i]).length,1);assert.equal(b.slots,a.slots);
 assert.deepEqual(b.chunks.flat().find(e=>e[0]==='N100')[1].pos,[10000,20,0]);
});
test('actual valve dimension frame survives rigid rotation and exact undo',()=>{
 const d=JSON.parse(readFileSync(new URL('../src/sketcher/masterDb/data/VALVE_GATE.json',import.meta.url),'utf8')),r=d.rows.find(r=>r.dataStatus==='READY'&&r.nps==='1'&&r.classRating==='150'&&r.facing==='RF'),q={componentType:'VALVE_GATE',nps:1,rating:150,facing:'RF'},hit=resolveNormalizedComponent(q,d);
 const state={nodes:{A:n([0,0,0]),B:n([1000,0,0])},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',nps:1}}]};
 const placed=placeCatalogueInline(state,'P',hit,.5,null,{direction:'Z',heightDatum:'AXIS_TO_WHEEL_CENTER'}),s={...placed,selectedItems:{nodes:[],segments:[]},history:{past:[],future:[]}},component=s.segments.find(x=>x.id===s.selectedSegmentId),before=valveDimensionPose(component,s.nodes);
 assert.equal(before.heightMm,r.dimensions.heightMm.value);assert.equal(before.wheelDiameterMm,r.dimensions.handwheelDiaMm.value);
 const p=previewTransform(s,{kind:'rotate',axis:'X',angle:90,pivot:[0,0,0],preserveRigid:true}),next=commitTransform(s,p),after=valveDimensionPose(next.segments.find(x=>x.id===component.id),next.nodes);
 assert.ok(Math.abs(after.up[1]+1)<1e-12);assert.ok(Math.abs(after.up[2])<1e-12);assert.equal(after.heightMm,before.heightMm);
 const u=swapGraphPatch(next.nodes,next.segments,next.history.past.at(-1));assert.deepEqual(u.nodes,s.nodes);assert.deepEqual(u.segments,s.segments);
});
