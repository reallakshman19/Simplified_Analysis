import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stagedToSketch} from '../src/sketcher/adapters/stagedToSketch.js';
import {buildGraphFromComponents,buildComponentsFromGraph} from '../src/sketcher/GraphTranslator.js';
import {solve} from '../src/sketcher/commands/physicalPortAutoConnect.js';
const raw=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
test('actual ASIM reciprocal source junction reconstruction',()=>{
 const g=stagedToSketch(raw),r=g.sourceModel.junctionReceipts;
 assert.equal(r.length,214);assert.equal(r.filter(x=>x.type==='TEE').length,149);assert.equal(r.filter(x=>x.type==='OLET').length,65);
 assert.equal(g.sourceModel.records.length,4608);assert.equal(new Set(g.segments.map(s=>s.id)).size,g.segments.length);
 assert.ok(g.segments.every(s=>g.nodes[s.startNode]&&g.nodes[s.endNode]&&Math.hypot(...g.nodes[s.startNode].pos.map((v,i)=>v-g.nodes[s.endNode].pos[i]))>0));
 assert.ok(g.sourceModel.links.filter(l=>l.status==='exact').every(l=>l.canonicalSourceNode===l.canonicalTargetNode&&g.nodes[l.canonicalSourceNode]));
 assert.equal(r.filter(x=>x.declaredPortResidualMm!=null).length,4);assert.equal(g.diagnostics.filter(x=>x.code==='SOURCE_BRANCH_TERMINAL_COORDINATE_MISMATCH').length,4);
 const gaskets=g.segments.filter(s=>s.properties.type==='GASK');assert.equal(gaskets.length,682);
 const o=solve({...g,config:{toleranceMm:25,lateralMm:.01,angleDeg:5,diameterMm:.5,maxPasses:8}});assert.equal(o.segments.length,g.segments.length);
 const len=(g,s)=>Math.hypot(...g.nodes[s.startNode].pos.map((v,i)=>v-g.nodes[s.endNode].pos[i]));const index=new Map(o.segments.map(s=>[s.id,s]));assert.ok(gaskets.every(s=>Math.abs(len(g,s)-len(o,index.get(s.id)))<1e-9));
});

test('actual source gaskets survive legacy viewer roundtrip',()=>{
 const records=raw.objects.flatMap(b=>b.children).filter(r=>r.type==='GASK');
 const components=records.map((r,i)=>({id:r.attributes.REF||'G'+i,type:'GASK',points:[r.attributes.APOS,r.attributes.LPOS],bore:r.enrichedAttributes.nominalBoreMm,od_mm:r.enrichedAttributes.pipeOdMm}));
 const g=buildGraphFromComponents(components),round=buildComponentsFromGraph(g.nodes,g.segments);
 assert.equal(round.length,682);assert.ok(round.every((r,i)=>r.type==='GASKET'&&r.points.every((p,j)=>['x','y','z'].every(k=>p[k]===components[i].points[j][k]))));
 assert.equal(buildGraphFromComponents([{id:'g',type:'GASK',points:[{x:0,y:0,z:0},{x:.3,y:0,z:0}],bore:20}]).segments.length,1);
});
