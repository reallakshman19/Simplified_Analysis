import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stagedToSketch} from '../src/sketcher/adapters/stagedToSketch.js';
import {classifyStagedSupport} from '../src/sketcher/adapters/stagedSupportRecognition.js';
import {resolveKindPure} from '../src/sketcher/adapters/loadcalcSupportKindResolver.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';

test('ASIM recognizes every explicit family and matches LOADCALC on all 1,331 records', () => {
  const input = JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url)));
  const sketch = stagedToSketch(input);
  assert.deepEqual(sketch.summary.supportRecognition,{REST:769,GUIDE:136,LINESTOP:46,unresolved:380});
  for (const row of sketch.sourceModel.records.filter(r=>r.classification)) {
    assert.equal(row.classification.kind,resolveKindPure(row.raw.attributes)||null,row.id);
  }
  assert.deepEqual([Object.keys(sketch.nodes).length,sketch.segments.length],[3955,3670]);
  const analysis=buildSketchAnalysisInput(sketch);
  assert.deepEqual(analysis.geometry.summary.sourceSupportCustody,{connected:1077,unattached:254,missing:0,duplicate:0,unassigned:1077});
  const carried=Object.values(analysis.nodes).flatMap(n=>n.meta?.sourceSupportEvidence||[]);
  assert.equal(carried.length,1331);
  assert.ok(carried.some(e=>e.classification.kind==='LINESTOP'&&e.classification.evidence.some(v=>v.field==='SUPPORT_KIND')));
  assert.ok(Object.values(analysis.nodes).every(n=>!n.supportType&&!n.support&&!n.restraint));
});

test('family rules resolve catalog codes and evidence without treating orientation as a restraint', () => {
  const c=(attributes,type='SUPPORT')=>classifyStagedSupport({type,attributes});
  assert.equal(c({SKEY:'CA150'}).kind,'REST');
  assert.equal(c({CMPSUPTYPE:'PG-50',MDSSUPPTYPE:'GT5'}).kind,'GUIDE');
  assert.equal(c({DTXR:'Directional anchor on shoe'}).kind,'LINESTOP');
  assert.equal(c({SPRE:'/MDS/ST06.6-PMP'}).kind,'LINESTOP');
  assert.equal(c({},'LINE_STOP').kind,'LINESTOP');
  assert.deepEqual(c({SUPPORT_KIND:'REST',SUPPORT_TYPE:'Line stop'}),{kind:null,basis:'CONFLICT',evidence:[{field:'SUPPORT_KIND',value:'REST'},{field:'SUPPORT_TYPE',value:'Line stop'}]});
  assert.equal(c({ORI:'Y is E and Z is U', NODEGAP:0, SUPPORT_TAG:'GUIDE_NOTES'}).kind,null);
  assert.equal(c({SUPPORT_TYPE:'TR-100'}).kind,null);
});
