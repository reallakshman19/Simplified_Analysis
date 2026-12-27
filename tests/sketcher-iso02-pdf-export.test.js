import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {createPdfDrawing,drawingGraph,pdfInputSha256,validDrawingPdf,pdfDrawingWitness,pdfDrawingCurrent} from '../src/sketcher/pdf/drawingUxml.js';
import {exportAuthoredUxml} from '../src/sketcher/adapters/exportAuthoredUxml.js';import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {fromUxmlXml} from '../src/core/pcd/pcdApi.js';import {pdfSettingsOverrides} from '../src/sketcher/pdf/pdfSettings.js';
const p={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106-B',bore:100,pipe:{od_mm:114.3,wall_mm:6.02,material:'A106-B',dn_mm:100},lineId:'L1'};
const frame={upAxis:'Z',lengthUnit:'mm'};
const fixture=()=>({version:1,projectFrame:frame,nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'},C:{pos:[3000,3000,0],type:'anchor'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'B',endNode:'C',properties:p}],sourceModel:null,modelRevision:1});
test('ISO02 exact authored drawing adaptation preserves graph, normalizes support and removes false shared open ends',()=>{
 const s=fixture(),n=exportAuthoredUxml(s,frame),before=JSON.stringify(n.graph),r=createPdfDrawing(s,frame),g=fromUxmlXml(r.text);
 assert.equal(r.reciprocalPorts,2);assert.equal(g.components.filter(x=>x.type==='SUPPORT'&&x.normalizedType==='SUPPORT').length,2);
 assert.equal(g.ports.filter(x=>x.authoredNodeId==='B').filter(x=>x.connectsTo!=='ENDPOINT').length,2);
 assert.equal(JSON.stringify(n.graph),before);assert.deepEqual(g.anchors.map(x=>x.point),n.graph.anchors.map(x=>x.point));
 const invalid=structuredClone(n.graph);invalid.ports[1].connectedPortIds.push('fake');assert.throws(()=>drawingGraph(invalid),/multi-port joint/);
 const broken=structuredClone(n.graph);broken.ports[2].connectedPortIds=[];assert.throws(()=>drawingGraph(broken),/reciprocal/);
});
test('ISO02 actual WT01 edited-source path and no unsupported case/graph downgrade',()=>{
 const raw=readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8'),s=prepareSourceImport('uxml',raw,{verticalAxis:'Z'});
 const d=createPdfDrawing(s,frame);assert.equal(d.mode,'EDITED_SOURCE_UXML');assert.equal(fromUxmlXml(d.text).supports.length,11);assert.match(d.warning,/Native review decisions/);
 assert.throws(()=>createPdfDrawing({...s,sketchCaseProfile:{}},frame),/case settings/);
 assert.throws(()=>createPdfDrawing({...s,sourceModel:{schema:'pcf-source/v1'}},frame),/supported UXML export/);
});
test('ISO02 exact source extractor SHA, source style validation, PDF receipt and stale witness',async()=>{
 const bytes=readFileSync(new URL('../public/iso-pdf/uxml-iso-5.0.1.zip',import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),'debd095ede1988a17fd5a670fd5134130fde21af490c95023401f2531cf11b07');
 assert.deepEqual(pdfSettingsOverrides({width:16.5,height:11.7}),{});assert.throws(()=>pdfSettingsOverrides({width:16.5,height:20}),/landscape/);
 assert.deepEqual(pdfSettingsOverrides({width:20,height:11,quadrant:'NE','solver.max_sheets':3}),{sheet_size_in:[20,11],quadrant:'NE',solver:{max_sheets:3}});
 const s=fixture(),sha=await pdfInputSha256(createPdfDrawing(s,frame).text),w=pdfDrawingWitness(s,frame);
 assert.equal(pdfDrawingCurrent(w,s,frame),true);assert.equal(pdfDrawingCurrent(w,{...s,modelRevision:2},frame),false);
 const pdf=new TextEncoder().encode('%PDF-1.4');assert.equal(validDrawingPdf(pdf,{pages:1,layoutClashes:0,qaFindings:0,inputSha256:sha},sha),true);assert.equal(validDrawingPdf(pdf,{pages:1,layoutClashes:0,qaFindings:0,inputSha256:'other'},sha),false);
});
