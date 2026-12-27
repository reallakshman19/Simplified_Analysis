import test from 'node:test';import assert from 'node:assert/strict';
import {multiSupportLaw,previewAuthoredSupport,commitAuthoredSupport,authoredSupportHolds,supportDraft,multiSupportHold} from '../src/sketcher/commands/authoredSupport.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {exportAuthoredUxml,parseAuthoredUxml} from '../src/sketcher/adapters/exportAuthoredUxml.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
import {validNodeUpdate} from '../src/sketcher/commands/nodePatchHistory.js';
import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
const n=pos=>({pos,type:'free'}),state=(end=[2000,0,0])=>({nodes:{A:n([0,0,0]),B:n(end)},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',od_mm:114.3,wall_mm:6.02,massKg:20}}],history:{past:[],future:[]},interactionMode:'edit',modelRevision:1,interactionEpoch:1,selectedSegmentId:'P',sourceModel:null});
const row=(id,kind,axis,more={})=>({id,kind,axis,...more}),two={positiveGap:0,negativeGap:0,friction:0};
const guide=row('R1','GUIDE','Y',two),stop=row('R2','LINE_STOP','X',two),rest=row('R1','REST','Z',{negativeGap:3,friction:.2}),hold=row('R2','HOLD_DOWN','Z',{positiveGap:1,friction:0});
const input=(...rows)=>({tag:'S14',rows}),station={segmentId:'P',distanceMm:600,datum:'end'};
const apply=(s,rows,up='Z',target=station)=>{const before=structuredClone(s);const p=previewAuthoredSupport(s,target,input(...rows),up);assert.ok(p);assert.deepEqual(s,before);const tx=commitAuthoredSupport(s,p);assert.ok(tx);return {tx,node:tx.nodes[tx.selectedNodeId],id:tx.selectedNodeId,live:{...s,...tx},p};};
function inversion(s,tx){const u=swapGraphPatch(tx.nodes,tx.segments,tx.history.past.at(-1));assert.deepEqual(u.nodes,s.nodes);assert.deepEqual(u.segments,s.segments);const r=swapGraphPatch(u.nodes,u.segments,u.inverse);assert.deepEqual(r.nodes,tx.nodes);assert.deepEqual(r.segments,tx.segments);}
test('SK14 independent bilateral guide/stop native flags and exact one-station ownership, mass and inverse',()=>{
 const s=state(),{tx,node,id,live}=apply(s,[guide,stop]);assert.deepEqual(node.pos,[1400,0,0]);assert.equal(node.meta.authoredSupport.status,'NATIVE_MAPPING');
 assert.deepEqual(node.restraint,{x:true,y:true,z:false,rx:false,ry:false,rz:false});assert.equal(node.supportTag,'S14');
 assert.deepEqual(node.meta.authoredSupport.station.hostSegmentIds,['P','P-split-1']);assert.equal(node.meta.authoredSupport.station.nodeId,id);
 assert.equal(tx.segments.reduce((x,s)=>x+s.properties.massKg,0),20);assert.equal(tx.history.past.length,1);assert.equal(authoredSupportHolds(live.nodes,'Z',live.segments).length,0);
 assert.equal(buildSketchAnalysisInput(live).settings.deferRun,undefined);inversion(s,tx);
});
test('SK14 signed mixed rows held without any native restraint; unknown versus zero and independent spring retained',()=>{
 for(const rows of [[rest,{...guide,id:'R2'}],[rest,hold],[row('R1','SPRING','Z',{rate:5,preload:120}),{...guide,id:'R2'}],[{...guide,positiveGap:2,negativeGap:1},stop],[row('R1','GUIDE','Y',{positiveGap:'',negativeGap:0,friction:0}),stop]]){
  const s=state(),{tx,node,live}=apply(s,rows);assert.equal(node.meta.authoredSupport.status,'HOLD');assert.equal(node.type,'free');assert.ok(Object.values(node.restraint).every(x=>!x));assert.equal(buildSketchAnalysisInput(live).settings.deferRun,true);inversion(s,tx);
 }
 const a=multiSupportLaw(input(rest,hold),'Z',state().segments,state().nodes);assert.deepEqual(a.law.rows.map(r=>[r.positiveGap_mm,r.negativeGap_mm]),[[null,3],[1,null]]);
});
test('SK14 Y-up and riser direction checks; no guessed dominant axis',()=>{
 const s=state(),g=row('R1','GUIDE','Z',two),a=apply(s,[g,stop],'Y');assert.deepEqual(a.node.restraint,{x:true,y:false,z:true,rx:false,ry:false,rz:false});
 const r=state([0,0,2000]),b=apply(r,[row('R1','GUIDE','X',two),row('R2','GUIDE','Y',two)]);assert.equal(b.node.meta.authoredSupport.status,'NATIVE_MAPPING');assert.deepEqual(b.node.restraint,{x:true,y:true,z:false,rx:false,ry:false,rz:false});
 const o=state([2000,2000,0]),c=apply(o,[guide,stop]);assert.equal(c.node.meta.authoredSupport.status,'HOLD');
});
test('SK14 overlapping signed face, repeated row identities, occupied/locked/source host and duplicate tag refuse',()=>{
 const s=state(),before=structuredClone(s);
 for(const rows of [[guide,{...guide,id:'R2'}],[guide,{...stop,id:'R1'}],[row('R1','ANCHOR','Z'),stop],[row('R1','SPRING','Z',{rate:1,preload:5}),hold],[{...guide,positiveGap:-1},stop]])assert.equal(previewAuthoredSupport(s,station,input(...rows),'Z'),null);
 for(const modified of [{...s,sourceModel:{records:[]}},{...s,nodes:{...s.nodes,C:{...n([1400,0,0])}}},{...s,nodes:{...s.nodes,C:{...n([4,5,6]),supportTag:'s14'}}},{...s,segments:[{...s.segments[0],properties:{...s.segments[0].properties,manualLock:true}}]},{...s,nodes:{...s.nodes,A:{...s.nodes.A,meta:{sourceSupportRecords:['source']}}}}])assert.equal(previewAuthoredSupport(modified,station,input(guide,stop),'Z'),null);
 assert.deepEqual(s,before);
});
test('SK14 revision on same owner: clear legacy fields atomically, stable row ID, tag and orig station; direct editing prohibited',()=>{
 const s=state(),a=apply(s,[row('R1','REST','Z',{negativeGap:0,friction:0})]),owner=a.id;
 assert.equal(a.node.gap_mm,0);
 const target={nodeId:owner,replaceReviewed:true};
 const p=previewAuthoredSupport(a.live,target,input(rest,hold),'Z');assert.ok(p);const tx=commitAuthoredSupport(a.live,p),node=tx.nodes[owner];
 assert.equal(tx.selectedNodeId,owner);assert.equal(node.meta.authoredSupport.status,'HOLD');assert.equal(node.gap_mm,undefined);assert.equal(node.frictionFactor,undefined);assert.equal(node.supportTag,'S14');assert.deepEqual(tx.segments,a.live.segments);assert.ok(tx.segments.every((m,i)=>m===a.live.segments[i]));assert.deepEqual(node.meta.authoredSupport.station.originStation,a.node.meta.authoredSupport.station);
 assert.deepEqual(node.meta.authoredSupport.law.rows.map(r=>r.id),['R1','R2']);assert.equal(validNodeUpdate(node,{type:'anchor'}),false);assert.equal(validNodeUpdate(node,{restraint:{z:true}}),false);assert.equal(validNodeUpdate(node,{pos:[1400,1,0]}),true);
 inversion(a.live,tx);
});
test('SK14 stale selection, epoch, moved station, changed host and forged mapping held, no silent solve',()=>{
 const s=state(),p=previewAuthoredSupport(s,station,input(guide,stop),'Z');
 for(const patch of [{selectedSegmentId:null},{modelRevision:2},{interactionEpoch:2},{interactionMode:'view'}])assert.equal(commitAuthoredSupport({...s,...patch},p),null);
 const a=apply(s,[guide,stop]),id=a.id,live=a.live,changed={...live.nodes,[id]:{...a.node,pos:[1401,0,0]}};
 assert.match(authoredSupportHolds(changed,'Z',live.segments)[0].reason,/station moved/);
 assert.match(authoredSupportHolds(live.nodes,'Y',live.segments)[0].reason,/vertical axis/);
 const missing=live.segments.slice(0,1);assert.match(authoredSupportHolds(live.nodes,'Z',missing)[0].reason,/ownership/);
 const forge=structuredClone(live);forge.nodes[id].meta.authoredSupport.law.rows[0].positiveGap_mm=2;
 assert.ok(authoredSupportHolds(forge.nodes,'Z',forge.segments).length);assert.equal(buildSketchAnalysisInput(forge).settings.deferRun,true);
});
test('SK14 authored UXML roundtrip exact signed rows, right-handed Y-up, review-only neutral contract',()=>{
 const s=state(),a=apply(s,[row('R1','REST','Y',{negativeGap:2,friction:0}),row('R2','GUIDE','Z',{positiveGap:3,negativeGap:1,friction:0})],'Y');
 const frame={upAxis:'Y',lengthUnit:'mm'},x=exportAuthoredUxml(a.live,frame);
 assert.equal(x.supports,1);const sup=x.graph.supports[0];assert.equal(sup.supportKind,'SKETCHER_MULTI_REVIEW');
 const all=[sup.restraint,...sup.restraint.additionalRestraints];assert.equal(all.length,3);assert.equal(all[0].direction,'Z+');assert.equal(all[0].storedMovementDirection,'Z-');assert.equal(all[1].direction,'Y+');assert.equal(all[1].storedMovementDirection,'Y-');
 const back=parseAuthoredUxml(x.text).native;assert.deepEqual(back.nodes,a.live.nodes);assert.deepEqual(back.segments,a.live.segments);assert.ok(x.loss.some(l=>l.field==='supportLaw'));assert.ok(x.loss.some(l=>l.field==='supportStationReview'));
});
test('SK14 actual Calc persisted hold remains after clearing diagnostics; exact compatible projection and changed live axes checked',async()=>{
 const {useAnalysisStore}=await import('../src/3d-analysis/AnalysisStore.js');
 const a=apply(state(),[rest,hold]),i=buildSketchAnalysisInput(a.live);useAnalysisStore.getState().importFromSketcher(i.nodes,i.segments,i.settings);useAnalysisStore.setState({importDiagnostics:[]});
 assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);useAnalysisStore.getState().runAnalysis({manual:true});assert.equal(useAnalysisStore.getState().overallResult,null);
 const b=apply(state(),[guide,stop]),j=buildSketchAnalysisInput(b.live);useAnalysisStore.getState().importFromSketcher(j.nodes,j.segments,{...j.settings,deferRun:true});
 const c=useAnalysisStore.getState();assert.deepEqual(c.nodes[b.id].restraint,{x:true,y:true,z:false,rx:false,ry:false,rz:false});assert.equal(authoredMechanicsHolds(c).length,0);
 const stale={...c,nodes:{...c.nodes,[b.id]:{...c.nodes[b.id],pos:[1401,0,0]}}};assert.match(authoredMechanicsHolds(stale)[0],/station moved/);
});
