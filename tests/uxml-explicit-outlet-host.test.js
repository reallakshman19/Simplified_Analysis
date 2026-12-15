import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';
import {uxmlToCanonical} from '../src/core/geometry/adapters/uxmlToCanonical.js';
const source=readFileSync(new URL('./fixtures/uxml/editor-olet-drain-sp02.uxml',import.meta.url),'utf8');
const H='route:R1:seg:H',D='route:R1:seg:D';
function fixture({coincident=false,status='EXPLICIT_ENGINEERING',mutate=x=>x,namespace=''}={}){
 const g=fromUxmlXml(source,{idNamespace:namespace}),host=g.components.find(c=>c.id=== (namespace?namespace+':'+H:H)),o=g.components.find(c=>c.type==='OLET'),anchors=g.anchors.filter(a=>a.componentId===host.id),oa=g.anchors.filter(a=>a.componentId===o.id),seg=g.segments.find(s=>s.componentId===host.id);
 const d={version:1,kind:'MIDSPAN_RADIAL_OUTLET',confidence:'EXPLICIT_ENGINEERING',hostComponentId:host.id,hostSegmentId:seg.id,hostStartAnchorId:anchors.find(a=>a.role==='EP1').id,hostEndAnchorId:anchors.find(a=>a.role==='EP2').id,stationMm:848,fraction:848/1205,centerlinePointMm:{x:3000,y:5500,z:4000},outletComponentId:o.id,rootAnchorId:oa.find(a=>a.role==='EP1').id,outletFaceAnchorId:oa.find(a=>a.role==='EP2').id};
 const c={...o,derived:{...o.derived,engineeringOutletHostStatus:status,...(status==='UNRESOLVED'?{}:{engineeringOutletHost:mutate(d)})}};
 const other={...host,id:'COINCIDENT',anchorIds:['C1','C2'],segmentIds:['CS'],portIds:[]};
 const graph={...g,components:[...(coincident?[other]:[]),...g.components.map(x=>x.id===o.id?c:x)],anchors:[...g.anchors,...(coincident?anchors.map((a,i)=>({...a,id:'C'+(i+1),componentId:other.id})):[])],segments:[...g.segments,...(coincident?[{...seg,id:'CS',componentId:other.id,startAnchorId:'C1',endAnchorId:'C2'}]:[])]};
 return {xml:toUxmlXml(graph),host:host.id,outlet:o.id};
}
const read=o=>uxmlToCanonical(o.xml,{}),touch=(g,n)=>g.segments.filter(s=>s.startNodeId===n.id||s.endNodeId===n.id);
const seat=g=>g.nodes.find(n=>Math.hypot(n.x-3000,n.y-5500,n.z-4000)<1e-5);
test('CF1 explicit host cuts actual pipe at 848 mm',()=>{const f=fixture(),g=read(f).geometry,n=seat(g);assert.ok(n);assert.deepEqual(touch(g,n).map(s=>s.sourceComponentId).sort(),[f.host,f.host,f.outlet].sort());});
test('CF2 coincident host cannot capture declared outlet',()=>{const f=fixture({coincident:true}),g=read(f).geometry,n=seat(g);assert.ok(n);assert.equal(touch(g,n).filter(s=>s.sourceComponentId==='COINCIDENT').length,0);assert.equal(g.segments.filter(s=>s.sourceComponentId==='COINCIDENT').length,1);});
test('CF3 invalid host or segment identity never falls back to geometric host',()=>{for(const mutate of [d=>({...d,hostComponentId:'missing'}),d=>({...d,hostSegmentId:'missing'}),d=>({...d,rootAnchorId:d.outletFaceAnchorId})]){const r=read(fixture({mutate}));assert.equal(seat(r.geometry),undefined);assert.ok(r.notes.some(x=>x.includes('invalid or unresolved explicit outlet host')));}});
test('CF4 stale station or centre retained unresolved',()=>{for(const mutate of [d=>({...d,stationMm:849}),d=>({...d,centerlinePointMm:{...d.centerlinePointMm,y:5501}})])assert.equal(seat(read(fixture({mutate})).geometry),undefined);});
test('CF5 explicitly unresolved producer declaration cannot infer host',()=>{const r=read(fixture({status:'UNRESOLVED'}));assert.equal(seat(r.geometry),undefined);assert.ok(r.geometry.segments.some(s=>s.type==='OLET'));});
test('GF1 legacy actual WT-01 unique geometric host remains compatible',()=>assert.ok(seat(uxmlToCanonical(source,{}).geometry)));
test('GF2 namespaced IDs preserve host ownership',()=>{const f=fixture({namespace:'ns'}),r=read(f),n=seat(r.geometry);assert.ok(n);assert.equal(touch(r.geometry,n).filter(s=>s.sourceComponentId===f.host).length,2);});
