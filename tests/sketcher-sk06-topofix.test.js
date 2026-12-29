import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {connectivityInventory} from '../src/sketcher/topology/spatialEndIndex.js';
import {previewSourceReference,commitSourceReference,previewSourceSupportBatch,commitSourceSupportBatch} from '../src/sketcher/commands/reviewedSourceRepair.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {stagedToSketch} from '../src/sketcher/adapters/stagedToSketch.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';import {planAutoConnect} from '../src/sketcher/topology/repairPlan.js';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const n=(x,b,y=0,more={})=>({type:'free',pos:[x,y,0],meta:{sourceBranchId:b,...more}}),p=(id,a,b,branch)=>({id,startNode:a,endNode:b,properties:{type:'PIPE',sourceBranchId:branch}});
function fixture(){const link={branchId:'B1',targetBranchId:'B2',field:'HREF',reference:'target',status:'coordinate-or-port-mismatch',referenceCandidateCount:1,canonicalSourceNode:'S',nearestReferencedPorts:[{canonicalId:'T'}]};return {link,state:{nodes:{A:n(0,'B1'),S:n(100,'B1'),T:n(100.001,'B2'),B:n(200,'B2')},segments:[p('P','A','S','B1'),p('Q','T','B','B2')],sourceModel:{links:[link],records:[]},history:{past:[],future:[]},interactionMode:'edit',modelRevision:1,interactionEpoch:1}};}
test('source-specific preview uses only named port, raw source immutable, groups 2→1, stale and protected refuse',()=>{
 const {state:s,link}=fixture(),h=hash(s),v=previewSourceReference(s,link,'T',.01,'drawing revision A');assert.ok(v);assert.equal(v.groupsBefore,2);assert.equal(v.groupsAfter,1);assert.equal(hash(s),h);
 const t=commitSourceReference(s,v);assert.ok(t);assert.deepEqual(t.nodes.T.meta.userReferenceConnections[0].originalSource,s.nodes.S);assert.equal(hash(s.sourceModel),hash({...s,...t}.sourceModel));assert.equal(commitSourceReference({...s,modelRevision:2},v),null);
 assert.equal(previewSourceReference(s,link,'B',1,'drawing'),null);assert.equal(previewSourceReference(s,link,'T',0,'drawing'),null);
 for(const meta of [{sourceSupportRecords:['R']},{uxmlSupportRecords:[{componentId:'R'}]},{internalPort:true},{catalogueTeeGroup:'G'}])assert.equal(previewSourceReference({...s,nodes:{...s.nodes,S:n(100,'B1',0,meta)}},link,'T',1,'drawing'),null);
 const undo=swapGraphPatch(t.nodes,t.segments,t.history.past[0]);assert.deepEqual(undo.nodes,s.nodes);assert.deepEqual(undo.segments,s.segments);
});
test('all-or-none source support preview, immutable records, duplicate and stale refuse',()=>{
 const {state:s}=fixture();s.nodes.U=n(20,'B1',.01,{sourceSupportRecords:['R1']});s.nodes.V=n(50,'B1',2,{sourceSupportRecords:['R2']});s.sourceModel.records=[{id:'R1',type:'SUPPORT'},{id:'R2',type:'SUPPORT'}];
 const choices=[{nodeId:'U',segmentId:'P'},{nodeId:'V',segmentId:'P'}];assert.equal(previewSourceSupportBatch(s,choices,.1),null);
 const h=hash(s.sourceModel),v=previewSourceSupportBatch(s,choices,3);assert.ok(v);const t=commitSourceSupportBatch(s,v);assert.ok(t);assert.equal(hash(s.sourceModel),h);assert.deepEqual(t.nodes.V.meta.sourceSupportAttachment.originalPosition,[50,2,0]);assert.equal(t.nodes.V.type,'free');assert.equal(commitSourceSupportBatch({...s,interactionEpoch:2},v),null);
 const dupe={...s,nodes:{...s.nodes,V:n(50,'B1',2,{sourceSupportRecords:['R1']})}};assert.equal(previewSourceSupportBatch(dupe,choices,3),null);
});
test('actual WT01 and ASIM source inventory is read-only with source custody and bounded scan',()=>{
 const wt=prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8'),{verticalAxis:'Z'});
 const a=stagedToSketch(JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8')));
 for(const [name,s] of [['WT01',wt],['ASIM',a]]){const h=hash(s.sourceModel),g=hash({nodes:s.nodes,segments:s.segments}),r=connectivityInventory(s,7);assert.ok(r.groups.length);assert.ok(r.examined<=250001);assert.equal(hash(s.sourceModel),h);assert.equal(hash({nodes:s.nodes,segments:s.segments}),g);assert.equal(planAutoConnect({...s,toleranceMm:7}).ok,false);assert.equal(r.custody.length,s.sourceModel.records.filter(x=>x.type==='SUPPORT'||x.classification).length);console.log(name,JSON.stringify({groups:r.groups.length,ends:r.ends.length,orphans:r.orphans.length,pairs:r.nearby.length,supports:r.custody.length,examined:r.examined,sourceHash:h}));}
});
test('50k sparse endpoint inventory bounded, explicit zero tolerance and dense guard',()=>{
 const nodes={},segments=[];for(let i=0;i<25000;i++){nodes['A'+i]={type:'free',pos:[i*100,0,0]};nodes['B'+i]={type:'free',pos:[i*100+10,0,0]};segments.push({id:'P'+i,startNode:'A'+i,endNode:'B'+i,properties:{type:'PIPE'}});}
 const r=connectivityInventory({nodes,segments},7);assert.equal(r.ends.length,50000);assert.equal(r.groups.length,25000);assert.equal(r.nearby.length,0);assert.equal(r.truncated,false);
 assert.equal(connectivityInventory({nodes,segments},0).nearby.length,0);assert.equal(connectivityInventory({nodes,segments},8),null);
});
