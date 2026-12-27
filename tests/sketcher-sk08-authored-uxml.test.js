import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {exportAuthoredUxml,parseAuthoredUxml} from '../src/sketcher/adapters/exportAuthoredUxml.js';import {authorWt01} from './helpers/authorWt01.js';
import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {connectedGroups} from '../src/sketcher/topology/validateSketchTopology.js';import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';import {saveRecovery,readRecovery,recoveryDirty,RECOVERY_KEY} from '../src/sketcher/adapters/recoveryCheckpoint.js';
const frame={upAxis:'Z',lengthUnit:'mm'},raw=readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8');
const source=fromUxmlXml(raw);
const close=(x,y)=>Math.abs(x-y)<1e-6;
test('WT01 authored from blank, 1x/2x actual production route and fitting commands; independent source anchors and dimensions',()=>{
 for(const scale of [1,2]){const s=authorWt01(scale),result=exportAuthoredUxml(s,frame),g=result.graph;assert.equal(s.sourceModel,null);assert.equal(connectedGroups(s.nodes,s.segments).length,1);assert.equal(result.supports,11);assert.equal(Object.keys(s.nodes).length,39);assert.equal(s.segments.length,38);
  for(const a of source.anchors)assert.ok(g.anchors.some(b=>Math.hypot(...['x','y','z'].map(k=>scale*a.point[k]-b.point[k]))<1e-6),'Missing scaled original anchor '+a.id);
  const counts=Object.fromEntries(['ELBOW','TEE','REDUCER','OLET','FLANGE','GASKET','VALVE'].map(t=>[t,g.components.filter(c=>c.type===t).length]));assert.deepEqual(counts,{ELBOW:4,TEE:2,REDUCER:1,OLET:1,FLANGE:2,GASKET:2,VALVE:1});
  for(const c of g.components.filter(c=>c.type==='ELBOW'))assert.ok(close(c.derived.engineeringGeometry.bendRadiusMm,250*scale));
  const dimensions={FLANGE:{flangeOdMm:345,flangeThicknessMm:27,flangeBoreMm:202.7,flangeHubBaseOdMm:246,flangeHubEndOdMm:219.1,flangeHubLengthMm:73},GASKET:{gasketOdMm:279.4,gasketBoreMm:215.9,gasketThicknessMm:3.2},VALVE:{faceToFaceMm:292,valveOverallHeightMm:960,valveHandwheelDiaMm:350},OLET:{oletOdMm:88.9,oletHeightMm:38.1,oletWallMm:11.905,outletBoreMm:65.09}};
  for(const c of g.components.filter(c=>dimensions[c.type]))for(const [k,v] of Object.entries(dimensions[c.type]))assert.ok(close(c.derived.dimensions[k],v*scale),k);
  const guide=Object.values(s.nodes).find(n=>n.supportTag==='S-05');assert.equal(guide.meta.authoredSupport.law.additionalRestraints[0].gap_mm,3*scale);assert.equal(guide.meta.authoredSupport.status,'HOLD');assert.equal(buildSketchAnalysisInput(s).settings.deferRun,true);
  const ports=new Map(g.ports.map(p=>[p.id,p]));for(const p of g.ports)for(const id of p.connectedPortIds){assert.ok(ports.get(id).connectedPortIds.includes(p.id));assert.equal(ports.get(id).authoredNodeId,p.authoredNodeId);}
  const restored=prepareSourceImport('uxml',result.text,{verticalAxis:'Z'});assert.equal(restored.summary.sourceFormat,'authored-uxml');assert.deepEqual(restored.nodes,JSON.parse(JSON.stringify(s.nodes)));assert.deepEqual(restored.segments,JSON.parse(JSON.stringify(s.segments)));assert.equal(restored.sourceModel,null);
  console.log('WT01 scale',scale,'source anchors',source.anchors.length,'physical component rows',g.components.length,'support records',g.supports.length,'reciprocal port links',g.ports.reduce((a,p)=>a+p.connectedPortIds.length,0)/2,'review',result.loss.length);
 }
});
test('Y-up authored neutral coordinates right-handed stored Z, exact native restore; tampered port/length/axis refuse',()=>{
 const s={nodes:{A:{type:'anchor',pos:[1,2,3]},B:{type:'free',pos:[100,2,3]}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',od_mm:10,wall_mm:1}}],sourceModel:null};const x=exportAuthoredUxml(s,{upAxis:'Y',lengthUnit:'mm'});assert.deepEqual(x.graph.anchors[0].point,{x:1,y:-3,z:2});assert.deepEqual(parseAuthoredUxml(x.text).native.nodes,s.nodes);
 for(const modify of [g=>g.segments[0].length+=1,g=>g.ports[0].connectedPortIds.push('fake'),g=>g.anchors[0].point.x+=1,g=>g.header.axes.source.map='mirror']){const c=structuredClone(x.graph);modify(c);assert.throws(()=>parseAuthoredUxml(toUxmlXml(c)),/witness|conflict/);}
 assert.throws(()=>exportAuthoredUxml({...s,sourceModel:{format:'uxml'}},frame),/source/);assert.throws(()=>exportAuthoredUxml({...s,nodes:{...s.nodes,X:{type:'free',pos:[0,0,0]}}},frame),/Detached/);
});
test('local checkpoint atomic quota failure and exact source-independent dirty detection',()=>{
 const s=authorWt01(1),m=new Map(),storage={setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k)??null};const p=saveRecovery(storage,s,frame,'2026-12-27T00:00:00Z');assert.deepEqual(readRecovery(storage).document.nodes,JSON.parse(JSON.stringify(s.nodes)));assert.equal(recoveryDirty(s,frame,p),false);assert.equal(recoveryDirty({...s,designTemperature:100},frame,p),true);const old=m.get(RECOVERY_KEY);assert.throws(()=>saveRecovery({...storage,setItem(){throw Error('quota');}},s,frame),/quota/);assert.equal(m.get(RECOVERY_KEY),old);
});
