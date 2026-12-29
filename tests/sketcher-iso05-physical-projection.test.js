import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {previewUxmlPhysicalProjection,commitUxmlPhysicalProjection} from '../src/sketcher/adapters/reviewUxmlPhysicalProjection.js';
import {liveSupportCustody} from '../src/sketcher/commands/liveSupportCustody.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {makeNativeSketch,validateArchivedSourceSketch} from '../src/sketcher/adapters/nativeSketchFile.js';
import {mapPoint} from '../src/core/geometry/projectFrame.js';
const raw=fs.readFileSync('tests/fixtures/uxml/editor-wt01-c2.uxml','utf8'),oracle=JSON.parse(fs.readFileSync('tests/fixtures/uxml/wt01-pts-physical-oracle.json','utf8'));
const state=(axis='Z')=>({...prepareSourceImport('uxml',raw,{verticalAxis:axis}),interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]},historyLimit:20});
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
// Match endpoints independently, retaining inherited source support-station
// rounding (existing target import differs by at most ~1 micrometre).
const compare=(actual,expected,score)=>{const unmatched=expected.slice(),errors=[];for(const a of actual){const scores=unmatched.map(b=>score(a,b));const err=Math.min(...scores);assert.ok(err<0.002,'source geometry mismatch: '+JSON.stringify(a));errors.push(err);unmatched.splice(scores.indexOf(err),1);}assert.equal(unmatched.length,0);return Math.max(...errors);};
for(const axis of ['Z','Y'])test('ISO05 WT01 physical source comparison '+axis,()=>{
 const s=state(axis),p=previewUxmlPhysicalProjection(s);assert.ok(p);assert.equal(createHash('sha256').update(raw).digest('hex'),oracle.sha256);
 assert.deepEqual([p.before.nodeCount,p.before.segmentCount,p.counts.nodeCount,p.counts.segmentCount,p.counts.groupCount], [35,34,40,39,1]);assert.equal(p.receipts.length,7);
 const x=commitUxmlPhysicalProjection(s,p);assert.ok(x);assert.equal(x.history.past.length,1);
 assert.equal(x.sourceModel.rawText,raw);assert.deepEqual(x.sourceModel.records.map(r=>r.raw),s.sourceModel.records.map(r=>r.raw));assert.deepEqual(liveSupportCustody(x.nodes,x.segments,x.sourceModel),liveSupportCustody(s.nodes,s.segments,s.sourceModel));assert.equal(liveSupportCustody(x.nodes,x.segments,x.sourceModel).length,11);
 const map=q=>axis==='Y'?mapPoint(q,s.sourceModel.appliedOrientation):q;
 const nodeErr=compare(Object.values(x.nodes).map(n=>n.pos),oracle.nodes.map(map),dist);
 const actual=x.segments.map(e=>({type:e.properties.type,a:x.nodes[e.startNode].pos,b:x.nodes[e.endNode].pos}));
 const edgeErr=compare(actual,oracle.members.map(m=>({type:m.type,a:map(m.start),b:map(m.end)})),(a,b)=>a.type!==b.type?Infinity:Math.min(Math.max(dist(a.a,b.a),dist(a.b,b.b)),Math.max(dist(a.a,b.b),dist(a.b,b.a))));
 assert.ok(nodeErr<.000002&&edgeErr<.000002);
 const arcs=x.segments.filter(e=>e.properties.type==='ELBOW');assert.equal(arcs.length,4);for(const e of arcs){const a=e.properties.sourceElbowArc,ref=oracle.members.find(b=>b.source===e.properties.sourceComponentUid);assert.equal(a.radius,250);assert.ok(dist(a.center,map(ref.arc.centerMm))<1e-6);assert.equal(a.sweep,ref.arc.sweepRad);}
 const olet=x.segments.filter(e=>e.properties.type==='OLET');assert.equal(olet.length,2);assert.equal(olet.reduce((sum,e)=>sum+e.properties.weight_kg,0),.79);
 assert.equal(buildSketchAnalysisInput({...s,...x},'FULL_MODEL',{verticalAxis:axis}).settings.deferRun,true);
 const document=JSON.parse(JSON.stringify(makeNativeSketch({...s,...x},{upAxis:axis,lengthUnit:'mm'})));assert.deepEqual(validateArchivedSourceSketch(document).sourceModel.physicalProjection,x.sourceModel.physicalProjection);
 assert.deepEqual(x.history.past[0],{nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel});
});
test('ISO05 refuses edited, forged or stale imports and view mode',()=>{
 const s=state(),p=previewUxmlPhysicalProjection(s);assert.ok(p);
 const edited={...s,nodes:{...s.nodes,U5:{...s.nodes.U5,pos:[3001,0,1000]}}};
 assert.equal(previewUxmlPhysicalProjection(edited),null);assert.equal(commitUxmlPhysicalProjection(edited,p),null);
 assert.equal(previewUxmlPhysicalProjection({...s,interactionMode:'view'}),null);
 assert.equal(commitUxmlPhysicalProjection({...s,modelRevision:2},p),null);
 assert.equal(commitUxmlPhysicalProjection(s,{...p,receipts:[]}),null);
 const forged=structuredClone(s);forged.sourceModel.records[0].raw.type='VALVE';assert.equal(previewUxmlPhysicalProjection(forged),null);
});
