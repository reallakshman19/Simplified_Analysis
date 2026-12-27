import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { softwareQaPresentation, calcModelDisposition, sketchModelDisposition } from '../src/benchmarking/qualificationPresentation.js';
import { prepareSourceImport } from '../src/core/geometry/adapters/prepareSourceImport.js';
import { sketchReadiness } from '../src/sketcher/adapters/sketchReadiness.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { authoredMechanicsHolds } from '../src/3d-analysis/store/authoredMechanicsHold.js';

test('SM01E recorded qualified QA is separate from model disposition and not presented as green model pass', () => {
  const qa=softwareQaPresentation('QUALIFIED');
  assert.equal(qa.text,'Software QA: Qualified');
  assert.equal(softwareQaPresentation('QUALIFIED',true).text,'QA Q');
  assert.match(qa.description,/Not approval of the current model/);
  assert.notEqual(qa.background,'#052e16');
  assert.equal(softwareQaPresentation('FAILED').text,'Software QA: Failed');
  assert.equal(softwareQaPresentation('missing').text,'Software QA: Not Run');
});

test('SM01E model status cannot become a pass by having successful software evidence, preview or stale results', () => {
  const full={hasGeometry:true,receiptStatus:'current',outcome:'PASSED'};
  assert.equal(calcModelDisposition({...full,sourceHeld:true,importPreview:true}).state,'HOLD');
  assert.equal(calcModelDisposition({...full,upstreamStale:true}).state,'STALE');
  assert.equal(calcModelDisposition({...full,importPreview:true}).state,'PREVIEW');
  assert.equal(calcModelDisposition({...full,receiptStatus:'running'}).state,'RUNNING');
  assert.equal(calcModelDisposition({...full,outcome:'NOT_QUALIFIED'}).state,'REVIEW');
  assert.deepEqual(calcModelDisposition(full),{state:'CALCULATED',label:'Model: results available',tone:'neutral'});
  assert.equal(calcModelDisposition({hasGeometry:true}).state,'NOT_ASSESSED');
  assert.equal(sketchModelDisposition('HOLD').tone,'warning');
  assert.equal(sketchModelDisposition('INPUT_READY').tone,'neutral');
  assert.equal(sketchModelDisposition(null).state,'NOT_ASSESSED');
});

test('SM01E actual exact WT01 source readiness and shared Calc hold determine separate model disposition', () => {
  const wt=readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8');
  const sketch=prepareSourceImport('uxml',wt,{verticalAxis:'Z'});
  const r=sketchReadiness(sketch);
  assert.equal(sketchModelDisposition(r.analysisStatus).state,'HOLD');
  useAnalysisStore.getState().importFromSketcher(r.input.nodes,r.input.segments,r.input.settings);
  const s=useAnalysisStore.getState();
  assert.equal(s.importPreview,true);
  assert.ok(authoredMechanicsHolds(s).length);
  assert.equal(calcModelDisposition({hasGeometry:s.segments.length>0,sourceHeld:authoredMechanicsHolds(s).length>0,importPreview:s.importPreview,receiptStatus:s.inputReceipt?.status,outcome:s.overallResult}).state,'HOLD');
});
