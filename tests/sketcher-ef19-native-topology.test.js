import test from 'node:test';import assert from 'node:assert/strict';
import {topologyEnvelope} from './fixtures/uxml/cii14-native-topology-control.mjs';
import {verifyCii14NativeReview} from '../src/core/geometry/adapters/cii14NativeReview.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {nativeClosureCandidate,nativeCnodeWitness,previewCii14Cnode,commitCii14Cnode} from '../src/sketcher/adapters/cii14NativeTopologyReview.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
test('EF19 original delta graph cycle, coordinate authority and exact candidate alternative preserve all native rows',async()=>{
 const raw=await topologyEnvelope(),r=await verifyCii14NativeReview(raw),g=r.geometry;assert.equal(g.status,'NATIVE_FIELDS_REVIEWED',g.message);assert.equal(g.elementCount,5);assert.equal(g.stationCount,6);assert.deepEqual(g.components.map(c=>[c.stations.length,c.anchors.length]),[[4,1],[2,0]]);assert.equal(g.cycleRank,1);const c=g.cycles[0];assert.ok(Math.abs(c.magnitudeMm-1)<1e-10);assert.equal(c.walk.length,4);
 for(const x of c.walk){const p=nativeClosureCandidate(g,c.id,x.element,1.01);assert.equal(p.ok,true,p.reason);assert.ok(p.withinTolerance);assert.ok(p.impacts.every(x=>x.afterMagnitudeMm<1e-10));}
 assert.equal(nativeClosureCandidate(g,c.id,4,1).ok,false);assert.equal(nativeClosureCandidate(g,c.id,c.chordElement,.5).withinTolerance,false);
 const again=await verifyCii14NativeReview(raw);assert.deepEqual(again.geometry,g);
});
test('EF19 relative anchor coordinates remain separate; review-only commit, stale/moved source refused',async()=>{
 const raw=await topologyEnvelope(),r=await verifyCii14NativeReview(raw),s={...prepareSourceImport('uxml',raw),interactionMode:'edit',modelRevision:2,interactionEpoch:1,history:{past:[],future:[]}};const link=r.geometry.cnodeLinks[0];
 const w=nativeCnodeWitness(r.geometry,s.nodes,link);assert.equal(w.ok,true,w.reason);assert.equal(w.coincident,true);assert.notEqual(w.nodeIds[0],w.nodeIds[1]);assert.equal((await previewCii14Cnode(s,link.line,false)).ok,false);
 const p=await previewCii14Cnode(s,link.line,true);assert.equal(p.ok,true,p.reason);const tx=commitCii14Cnode(s,p);assert.equal(tx.sourceModel.rawText,raw);assert.equal(tx.sourceModel.cii14GeometryReview.cnodePlacementReviews.length,1);assert.equal(tx.history.past[0].sourceModel,s.sourceModel);assert.equal(tx.nodes,undefined);assert.equal(tx.segments,undefined);assert.equal(commitCii14Cnode({...s,modelRevision:3},p),null);
 const a=buildSketchAnalysisInput({...s,...tx});assert.ok(a.settings.sourceCriticalHolds.length);assert.equal(a.settings.deferRun,true);
 const moved={...s,nodes:{...s.nodes,[w.nodeIds[0]]:{...s.nodes[w.nodeIds[0]],pos:[2,0,0]}}};assert.equal((await previewCii14Cnode(moved,link.line,true)).ok,false);
});
import {runCoincidentCnodeReference} from '../src/core/ptsIso3d/ptsCnodeReference.js';
test('EF19 separate coincident anchor six-DOF transfer equals continuous cantilever, both signs for each component',async()=>{
 const r=await runCoincidentCnodeReference();assert.equal(r.status,'REFERENCE_VERIFIED',r.message);assert.equal(r.checks,792);assert.equal(r.rows.length,12);assert.equal(r.engineeringQualified,false);
 const z=r.rows.find(x=>x.dof==='z'&&x.force>0);assert.ok(Math.abs(z.rootReaction[2]+z.force)<1e-8);assert.ok(Math.abs(z.relativeAnchorTransfer[2]+z.force)<1e-8);assert.ok(Math.abs(z.relativeAnchorTransfer[4]-z.force*1000)<1e-6);
});
