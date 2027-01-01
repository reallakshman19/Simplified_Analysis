import test from 'node:test';import assert from 'node:assert/strict';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {toUxmlXml} from '../src/core/pcd/pcdApi.js';
function fixture(sign=1){
 const points=[0,100,887,1039].map((x,i)=>({id:'N'+i,point:[sign*x,0,0],restraint:'FREE',role:'NODE',componentId:'N'+i,meta:{}}));
 const members=[
 {id:'P',type:'PIPE',diameter:273,thickness:15,material:null,meta:{}},
 {id:'V',type:'VALVE',diameter:273,thickness:9,material:null,meta:{catalogRowId:'V',subtype:'GATE',endType:'FLANGED',faceToFaceMm:787,massKg:623}},
 {id:'W',type:'FLANGE',diameter:273,thickness:9,material:null,meta:{catalogRowId:'W',subtype:'WN',faceToFaceMm:152,flangeOdMm:510,flangeMatingNodeId:'N2',flangeMatingBasis:'valveFace',facing:'RF',internalMPa:1.25,massKg:86}}
 ];
 const segments=members.map((m,i)=>({...structuredClone(m),componentId:m.id,startAnchorId:points[i].id,endAnchorId:points[i+1].id}));
 const ports=segments.flatMap(s=>[['EP1',s.startAnchorId],['EP2',s.endAnchorId]].map(([role,anchorId])=>({id:s.id+':'+role,componentId:s.id,anchorId,role,connectsTo:anchorId})));
 return {header:{source:'pipetools-iso3d-sketch/v1',unit:'mm'},units:{coordinates:'MM',length:'MM'},adapter:{kind:'ISO3D_ROUNDTRIP_ADAPTER',isoDocState:{schema:'pipetools-iso3d-sketch/v1',unit:'mm'}},anchors:points,components:members,segments,ports,supports:[]};
}
const prep=g=>prepareSourceImport('uxml',toUxmlXml(g));
const both=(g,i,f)=>{f(g.components[i]);f(g.segments[i]);};
test('unassigned material remains null with an explicit warning, no assigned density or grade',()=>{const r=prep(fixture());assert.ok(r.segments.every(s=>s.properties.material==null&&!('materialDensity_kg_m3'in s.properties)));assert.equal(r.diagnostics.filter(d=>d.code==='PTS_NATIVE_MATERIAL_UNASSIGNED').length,3);});
test('contradictory duplicate material is not silently treated as unassigned',()=>{const g=fixture();g.components[0].material='Explicit grade';assert.throws(()=>prep(g),/inconsistent member/);});
test('explicit pressure remains independently populated without temperature',()=>{const r=prep(fixture()),p=r.segments[2].properties;assert.deepEqual(p.operating,{designPressure_barg:12.5});assert.ok(r.diagnostics.some(d=>d.code==='PTS_NATIVE_PROCESS_INCOMPLETE'));});
test('both global routing signs preserve the exact WN mating endpoint, OD, and valve length; no mechanical authority',()=>{for(const sign of [1,-1]){const r=prep(fixture(sign)),w=r.segments[2].properties,v=r.segments[1].properties;assert.equal(w.flangeMatingNodeId,'N2');assert.equal(w.flangeOdMm,510);assert.equal(v.faceToFaceMm,787);assert.equal(r.nodes.N3.pos[0],sign*1039);for(const p of [w,v]){assert.equal(p.componentMechanicsReview,'GEOMETRY_ONLY_UNQUALIFIED');assert.ok(!('massKg'in p)&&!('rigid'in p));}}});
test('conflicting face declaration is visibly unresolved and never substituted',()=>{const g=fixture();both(g,2,m=>m.meta.flangeMatingNodeId='N3');const r=prep(g);assert.equal(r.segments[2].properties.flangeMatingNodeId,undefined);assert.equal(r.segments[2].properties.ptsNativeMember.meta.flangeMatingNodeId,'N3');assert.ok(r.diagnostics.some(d=>/mating face unresolved/.test(d.message)));});
test('inconsistent physical face-to-face is not accepted as exact catalogue geometry',()=>{const g=fixture();both(g,2,m=>m.meta.faceToFaceMm=151);assert.throws(()=>prep(g),/unverified rigid inline body/);});
test('explicit reviewed source material and full process pair remain unchanged',()=>{const g=fixture();both(g,0,m=>{m.material='Explicit steel';m.meta.tOperate=212;m.meta.internalMPa=2;});const r=prep(g);assert.equal(r.segments[0].properties.material,'Explicit steel');assert.deepEqual(r.segments[0].properties.operating,{designTemperature_C:100,designPressure_barg:20});});
test('raw source and all original members/ports remain independent and exact',()=>{const g=fixture(),raw=toUxmlXml(g),r=prepareSourceImport('uxml',raw);assert.equal(r.sourceModel.rawText,raw);assert.deepEqual(r.sourceModel.sourceSegments,g.segments);assert.deepEqual(r.segments.map(s=>[s.id,s.startNode,s.endNode]),[['P','N0','N1'],['V','N1','N2'],['W','N2','N3']]);assert.ok(r.diagnostics.some(d=>d.code==='PTS_NATIVE_PROJECT_GEOMETRY_ONLY'));});
