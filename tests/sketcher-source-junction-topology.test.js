import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stagedToSketch} from '../src/sketcher/adapters/stagedToSketch.js';
import {solve} from '../src/sketcher/commands/physicalPortAutoConnect.js';
const raw=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
test('actual ASIM reciprocal source junction reconstruction',()=>{
 const g=stagedToSketch(raw),r=g.sourceModel.junctionReceipts;
 assert.equal(r.length,210);assert.equal(r.filter(x=>x.type==='TEE').length,148);assert.equal(r.filter(x=>x.type==='OLET').length,62);
 assert.equal(g.sourceModel.records.length,4608);assert.equal(new Set(g.segments.map(s=>s.id)).size,g.segments.length);
 assert.ok(g.segments.every(s=>g.nodes[s.startNode]&&g.nodes[s.endNode]&&Math.hypot(...g.nodes[s.startNode].pos.map((v,i)=>v-g.nodes[s.endNode].pos[i]))>0));
 assert.ok(g.sourceModel.links.filter(l=>l.status==='exact').every(l=>l.canonicalSourceNode===l.canonicalTargetNode&&g.nodes[l.canonicalSourceNode]));
 const by=new Map(g.sourceModel.records.map(r=>[r.id,r]));assert.equal(g.sourceModel.links.filter(l=>l.evidenceClass==='SOURCE_PORT_NOT_FOUND'&&['TEE','OLET'].includes(by.get(l.targetRecordId)?.type)).length,4);
 const gaskets=g.segments.filter(s=>s.properties.type==='GASK');assert.equal(gaskets.length,682);
 const o=solve({...g,config:{toleranceMm:25,lateralMm:.01,angleDeg:5,diameterMm:.5,maxPasses:8}});assert.equal(o.segments.length,g.segments.length);
 const len=(g,s)=>Math.hypot(...g.nodes[s.startNode].pos.map((v,i)=>v-g.nodes[s.endNode].pos[i]));const index=new Map(o.segments.map(s=>[s.id,s]));assert.ok(gaskets.every(s=>Math.abs(len(g,s)-len(o,index.get(s.id)))<1e-9));
});
