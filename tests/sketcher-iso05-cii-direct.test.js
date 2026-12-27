import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';import {exportEditedUxml} from '../src/sketcher/adapters/exportEditedUxml.js';
const raw=fs.readFileSync('tests/fixtures/uxml/cii-rigid-source-control.uxml','utf8');
test('ISO05C exact same source legacy CII RIGID_AXIS loads three known anchor IDs and 130N once; body mechanics held',()=>{
 assert.equal(createHash('sha256').update(raw).digest('hex'),'a246b07ba2baba6a7ee4491c622297301f4bc55eb50e66cbc44506bc48fd0f91');
 const s=prepareSourceImport('uxml',raw);assert.equal(Object.keys(s.nodes).length,3);assert.equal(s.segments.length,2);assert.equal(s.nodes['N:root'].type,'anchor');assert.deepEqual(s.nodes['N:in'].pos,[1000,0,0]);assert.deepEqual(s.nodes['N:out'].pos,[1086,0,0]);
 const b=s.segments.find(x=>x.id==='body');assert.equal(b.properties.type,'RIGID');assert.equal(b.properties.calc3dRigid,true);assert.equal(b.properties.componentWeight_kg,130/9.80665);assert.equal(b.properties.material,'UNKNOWN');assert.equal(s.sourceModel.records.find(r=>r.id==='body').raw.type,'UNKNOWN');assert.equal(s.sourceModel.rawText,raw);assert.equal(buildSketchAnalysisInput(s).settings.deferRun,true);const altered=structuredClone(s);delete altered.sourceModel.legacyCiiProjection;delete altered.segments.find(m=>m.id==='body').properties.componentMechanicsReview;assert.ok(buildSketchAnalysisInput(altered).settings.sourceCriticalHolds.some(x=>x.includes('legacy CII rigid bodies')));assert.throws(()=>exportEditedUxml(s),/native Save/);
});
test('ISO05C zero mass retained and source type/axis/length/unit/conflict refuse, no inferred replacement',()=>{
 for(const mutate of [g=>g.components[1].rawAttributes.WEIGHT=130,g=>g.components[1].rawAttributes['CII-RIGID-TYPE']=2,g=>g.segments[1].type='PIPE_AXIS',g=>g.components[1].rawAttributes.LENGTH=60,g=>g.units.weight='LB',g=>g.segments[1].endAnchorId='root']){
  const g=fromUxmlXml(raw);mutate(g);assert.throws(()=>prepareSourceImport('uxml',toUxmlXml(g)),/CII source/);
 }
 const g=fromUxmlXml(raw);g.components[1].rawAttributes['CII-RIGID-WEIGHT-N']=0;g.components[1].rawAttributes.WEIGHT=0;const s=prepareSourceImport('uxml',toUxmlXml(g));assert.equal(s.segments.find(m=>m.id==='body').properties.componentWeight_kg,0);
});
