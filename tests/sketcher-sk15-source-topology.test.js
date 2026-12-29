import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {sourceOrientation,mapPoint} from '../src/core/geometry/projectFrame.js';
import {stagedTopologyInventory,stagedSourceReview,previewStagedProjection,commitStagedProjection} from '../src/sketcher/adapters/stagedSourceTopology.js';
import {referenceReviewIndex,referencePortChoices} from '../src/sketcher/commands/sourceReferenceReview.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {makeNativeSketch,validateArchivedSourceSketch} from '../src/sketcher/adapters/nativeSketchFile.js';
const source=readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url));
const raw=JSON.parse(source),h=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const state=(data=raw,orientation=null)=>({...prepareSourceImport('staged',data,{verticalAxis:orientation?.projectUpAxis??'Z',orientation}),interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]},workingPlane:'XY',workingElevation:0,designTemperature:70});
const frozen=state(),before=stagedTopologyInventory(frozen),ids=before.candidates.map(r=>r.id);
const rawIdentity=s=>h({branches:s.sourceModel.branches,records:s.sourceModel.records.map(r=>r.raw)});
const count=(rows,key)=>rows.reduce((m,r)=>(m[r[key]]=(m[r[key]]||0)+1,m),{});
const position=p=>[p.x,p.y,p.z];
const original=(id)=>{const [b,c]=id.match(/\d+/g).map(Number);return raw.objects[b].children[c];};
// Independent graph components by adjacency flood fill (not application DSU).
function bfs(s){
 const adj=new Map();for(const e of s.segments){assert.notEqual(e.startNode,e.endNode);for(const [a,b] of [[e.startNode,e.endNode],[e.endNode,e.startNode]]){assert.ok(s.nodes[a]&&s.nodes[b]);if(!adj.has(a))adj.set(a,[]);adj.get(a).push(b);}}
 const seen=new Set();let groups=0;for(const id of adj.keys())if(!seen.has(id)){groups++;const q=[id];seen.add(id);for(let i=0;i<q.length;i++)for(const k of adj.get(q[i]))if(!seen.has(k)){seen.add(k);q.push(k);}}
 return {groups,orphans:Object.keys(s.nodes).length-adj.size};
}
test('SK15 immutable real-source inventory classifies every raw boundary, component CREF, group, orphan, near pair and support',()=>{
 assert.equal(createHash('sha256').update(source).digest('hex'),'88e62782772d743e9236d13775476826f9649ab06d3161de35dc500baa85a9c6');
 assert.deepEqual(before.totals,{groups:190,ends:369,orphans:148,nearby:74,references:552,crefs:216,candidates:215});
 assert.deepEqual(count(before.candidates,'kind'),{OLET_BRANCH_LEG:62,POINT_INSTRUMENT_ATTACHMENT:5,TEE_THREE_PORT:148});
 assert.deepEqual(count(before.references,'status'),{SOURCE_BACKED:220,BOUNDARY_UNDECLARED:132,EXACT_EXISTING:162,HOLD:38});
 const residuals=before.references.filter(r=>r.detail==='NO_EXACT_LIVE_BRANCH_PORT').map(r=>r.witness.distanceMm).sort((a,b)=>a-b);
 assert.equal(residuals.length,4);for(const [i,v] of [0.001,0.001,0.282453536,0.374221859].entries())assert.ok(Math.abs(residuals[i]-v)<1e-8);
 assert.equal(before.references.filter(r=>r.detail==='COINCIDENT_DEGENERATE_FITTING_PORT').length,2);
 assert.equal(before.custody.length,1331);assert.equal(before.truncated,false);assert.equal(before.nearby.filter(r=>r.classification==='PROXIMITY_ONLY_NO_REPAIR').length,74);
 assert.deepEqual(count(before.orphans,'classification'),{SOURCE_BACKED_POINT_ATTACHMENT:5,SUPPORT_CUSTODY_HOLD:143});
 assert.deepEqual(bfs(frozen),{groups:190,orphans:148});
});
test('SK15 four actual source controls: 0 shared pipe, 29 tee, 173.14 OLET, 0 point device',()=>{
 const exact=frozen.sourceModel.links.find(l=>l.branchId==='B4'&&l.field==='TREF');assert.equal(exact.status,'exact');assert.equal(exact.canonicalSourceNode,exact.canonicalTargetNode);
 const tee=before.candidates.find(r=>r.recordId==='B0-C8'),olet=before.candidates.find(r=>r.recordId==='B4-C2'),point=before.candidates.find(r=>r.recordId==='B6-C0');
 assert.equal(tee.lengthMm,29);assert.deepEqual(tee.center,[133320.992,718875,1925.69]);assert.deepEqual(tee.port,[133349.992,718875,1925.69]);assert.ok(Math.abs(olet.lengthMm-173.14)<1e-8);assert.equal(point.lengthMm,0);assert.equal(point.kind,'POINT_INSTRUMENT_ATTACHMENT');
 const p=previewStagedProjection(frozen,[tee.id,olet.id,point.id]);assert.ok(p);assert.equal(p.segmentDelta,3);const t=commitStagedProjection(frozen,p);assert.ok(t);
 assert.equal(t.segments.filter(s=>s.properties.sourceRecordId===tee.recordId).length,3);assert.equal(t.segments.filter(s=>s.properties.sourceRecordId===olet.recordId).length,1);assert.equal(t.segments.filter(s=>s.properties.sourceRecordId===point.recordId).length,0);
 assert.deepEqual(t.nodes[olet.sourceNode].meta.sourceSupportRecords,['B0-C1']);assert.equal(t.nodes[point.sourceNode],undefined);assert.ok(t.nodes[point.centerNode].meta.sourcePointRecords.includes(point.recordId));
 assert.equal(rawIdentity(t),rawIdentity(frozen));console.log('SK15_WITNESSES',JSON.stringify(p.receipts.map(r=>({id:r.recordId,kind:r.kind,center:r.center,port:r.port,lengthMm:r.lengthMm}))));
});
test('SK15 all 215 selected projections: independent raw coordinate/reciprocity check, no moves, support custody, exact group count and native archive',()=>{
 const rawHash=rawIdentity(frozen),baselineGraph=h({nodes:frozen.nodes,segments:frozen.segments});const p=previewStagedProjection(frozen,ids);assert.ok(p);assert.deepEqual([p.groupsBefore,p.groupsAfter,p.orphansAfter,p.segmentDelta],[190,23,143,358]);assert.equal(h({nodes:frozen.nodes,segments:frozen.segments}),baselineGraph);
 const t=commitStagedProjection(frozen,p);assert.ok(t);assert.equal(t.history.past.length,1);assert.equal(t.history.past[0].nodes,frozen.nodes);assert.equal(t.history.past[0].sourceModel,frozen.sourceModel);assert.equal(rawIdentity(t),rawHash);
 assert.deepEqual(bfs(t),{groups:23,orphans:143});let maxError=0;
 for(const r of t.sourceModel.topologyRepairs){const orig=original(r.recordId),a=orig.attributes;assert.deepEqual(r.center,position(a.POS));
  if(r.kind!=='POINT_INSTRUMENT_ATTACHMENT'){
   const b=raw.objects[Number(r.branchId.slice(1))],p=b.attributes[r.field==='HREF'?'HPOS':'TPOS'];assert.equal(a.CREF,b.name);assert.ok([orig.name,a.REF,a.NAME].includes(b.attributes[r.field]));
   assert.deepEqual(r.port,position(p));maxError=Math.max(maxError,Math.abs(Math.hypot(...r.center.map((x,i)=>x-r.port[i]))-r.lengthMm));assert.ok(r.lengthMm>0);
   assert.ok(r.edges.every(e=>t.segments.find(s=>s.id===e.id)?.properties.componentMechanicsReview==='GEOMETRY_ONLY_UNQUALIFIED'));
  }else assert.equal(r.edges.length,0);
 }
 assert.equal(maxError,0);for(const [id,n] of Object.entries(frozen.nodes)){if(t.nodes[id])assert.deepEqual(t.nodes[id].pos,n.pos);else assert.ok(t.sourceModel.topologyRepairs.some(r=>r.kind==='POINT_INSTRUMENT_ATTACHMENT'&&r.sourceNode===id));}
 const after=stagedTopologyInventory({...frozen,...t});assert.deepEqual(after.totals,{groups:23,ends:159,orphans:143,nearby:49,references:552,crefs:216,candidates:0});assert.deepEqual(after.custody,before.custody);assert.equal(referenceReviewIndex(t.nodes,t.segments).size,220);
 assert.equal(after.references.filter(r=>r.status==='HOLD').length,38);assert.equal(after.crefs.filter(r=>r.status==='HOLD_RECIPROCAL_GEOMETRY').length,6);
 const doc=makeNativeSketch({...frozen,...t},{upAxis:'Z',lengthUnit:'mm'});validateArchivedSourceSketch(doc);const reopened=JSON.parse(JSON.stringify(doc));assert.equal(h(reopened.sourceModel),h(t.sourceModel));assert.equal(h(reopened.nodes),h(t.nodes));
 const input=buildSketchAnalysisInput({...frozen,...t});assert.equal(input.settings.deferRun,true);assert.ok(input.settings.sourceDiagnostics.some(d=>d.code==='ANALYSIS_AUTHORED_FITTING_REVIEW'));
 console.log('SK15_BATCH',JSON.stringify({before:before.totals,after:after.totals,types:count(p.receipts,'kind'),rawHash,maxError,supports:after.custody.length,referenceStatus:count(after.references,'status')}));
});
test('SK15 removal of source reciprocal, conflicting BPOS, assigned support, moved port and stale preview refuse',()=>{
 const target=before.candidates.find(r=>r.recordId==='B0-C8'),id=target.id,p=previewStagedProjection(frozen,[id]);assert.ok(p);
 assert.equal(commitStagedProjection({...frozen,modelRevision:2},p),null);assert.equal(commitStagedProjection({...frozen,interactionEpoch:2},p),null);assert.equal(commitStagedProjection({...frozen,interactionMode:'view'},p),null);assert.equal(previewStagedProjection(frozen,[id,id]),null);
 const edited={...frozen,nodes:{...frozen.nodes,[target.sourceNode]:{...frozen.nodes[target.sourceNode],pos:target.port.map((x,i)=>x+(i===0?1:0))}}};assert.equal(previewStagedProjection(edited,[id]),null);assert.equal(commitStagedProjection(edited,p),null);
 const assigned={...frozen,nodes:{...frozen.nodes,[target.sourceNode]:{...frozen.nodes[target.sourceNode],restraint:{x:true}}}};assert.equal(previewStagedProjection(assigned,[id]),null);
 for(const mutate of [a=>delete a.CREF,a=>a.BPOS={x:0,y:0,z:0}]){
  const records=frozen.sourceModel.records.map(r=>{if(r.id!==target.recordId)return r;const raw=structuredClone(r.raw);mutate(raw.attributes);return {...r,raw};});
  const s={...frozen,sourceModel:{...frozen.sourceModel,records}};assert.equal(previewStagedProjection(s,[id]),null);
 }
 const b=frozen.sourceModel.branches.map(b=>b.id===target.branchId?{...b,attributes:{...b.attributes,HREF:null}}:b);assert.equal(previewStagedProjection({...frozen,sourceModel:{...frozen.sourceModel,branches:b}},[id]),null);
 const old=frozen.sourceModel.links.find(x=>x.targetRecordId===target.recordId);assert.deepEqual(referencePortChoices(frozen,old),[]);
 const t=commitStagedProjection(frozen,p),moved={...t,nodes:{...t.nodes,[target.sourceNode]:edited.nodes[target.sourceNode]}};assert.equal(referenceReviewIndex(moved.nodes,moved.segments).size,0);assert.equal(stagedSourceReview(moved).references.find(r=>r.key===target.keys[0]).detail,'STALE_REVIEWED_PROJECTION');
});
test('SK15 Y-up exact source witness and unchanged raw, no orientation guessing',()=>{
 const orientation=sourceOrientation('Z','Y'),s=state(raw,orientation),r=stagedSourceReview(s).candidates.find(x=>x.recordId==='B0-C8');assert.ok(r);assert.deepEqual(r.center,mapPoint([133320.992,718875,1925.69],orientation));assert.deepEqual(r.port,mapPoint([133349.992,718875,1925.69],orientation));assert.equal(r.lengthMm,29);
 const p=previewStagedProjection(s,[r.id]),t=commitStagedProjection(s,p);assert.ok(t);assert.equal(rawIdentity(t),rawIdentity(s));
});

test('SK15 actual full Calc intake and manual Run refuse 506 geometry-only legs even after diagnostics clear',async()=>{
 const {useAnalysisStore}=await import('../src/3d-analysis/AnalysisStore.js');
 const {authoredMechanicsHolds}=await import('../src/3d-analysis/store/authoredMechanicsHold.js');
 const p=previewStagedProjection(frozen,ids),t=commitStagedProjection(frozen,p);
 const input=buildSketchAnalysisInput({...frozen,...t});const calc=useAnalysisStore.getState();
 calc.importFromSketcher(input.nodes,input.segments,input.settings);
 const live=useAnalysisStore.getState();
 assert.equal(Object.keys(live.nodes).length,4098);assert.equal(live.segments.length,4028);
 assert.equal(live.segments.filter(m=>m.rawProperties?.componentMechanicsReview==='GEOMETRY_ONLY_UNQUALIFIED').length,506);
 assert.equal(live.importDiagnostics.filter(d=>d.code==='ANALYSIS_AUTHORED_FITTING_REVIEW').length,506);
 assert.equal(live.importPreview,true);assert.equal(live.inputReceipt,null);assert.equal(live.overallResult,null);
 useAnalysisStore.setState({importDiagnostics:[]});
 const reasons=authoredMechanicsHolds(useAnalysisStore.getState());
 assert.equal(reasons.filter(x=>x.includes('reviewed geometry only; mechanical coverage not qualified.')).length,506);
 assert.equal(reasons.filter(x=>x.includes('source support custody')).length,1331);
 assert.ok(reasons.includes('Staged source requires reviewed conversion before solving.'));
 assert.equal(reasons.length,1838);
 useAnalysisStore.getState().runAnalysis({manual:true});
 const held=useAnalysisStore.getState();assert.equal(held.importPreview,true);assert.equal(held.inputReceipt,null);assert.equal(held.overallResult,null);assert.equal(held.legResults.length,0);
 assert.match(held.inputInvalidation,/unresolved mechanics/);
 console.log('SK15_CALC_PERSISTED_GUARD',JSON.stringify({nodes:4098,segments:4028,heldLegs:506,manualRunRefused:true,diagnosticsCleared:true,noReceipt:true}));
});
