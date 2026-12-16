// WT-01 SP-07 (S-05): UXML pieces keep their line (pipelineRef); the Sketcher Model explorer
// groups them as lines; a bulk edit sets Temp on one line's segments in one undo step.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { prepareSourceImport } from '../src/core/geometry/adapters/prepareSourceImport.js';
import { branchIndex, branchSelection } from '../src/sketcher/modelBranchIndex.js';
import { useSketchStore } from '../src/sketcher/SketcherStore.js';
import { sharedValue, bulkSegmentEditTransaction } from '../src/sketcher/commands/bulkSegmentEdit.js';

const raw = fs.readFileSync(new URL('./fixtures/uxml/editor-olet-drain-sp02.uxml', import.meta.url), 'utf8');
const temp = (s) => s.properties.operating?.designTemperature_C;

function loaded() {
  const prepared = prepareSourceImport('uxml', raw, { verticalAxis: 'Z' });
  return prepared;
}

test('SP-07: UXML pieces keep their pipelineRef and group into lines', () => {
  const p = loaded();
  const sk = p.sketch ?? p;
  const index = branchIndex(sk.nodes, sk.segments, p.sourceModel ?? sk.sourceModel);
  assert.ok(index.size >= 1, 'at least one line');
  for (const b of index.values()) assert.match(b.id, /^line:/);
  const grouped = [...index.values()].reduce((n, b) => n + b.segmentIds.size, 0);
  assert.equal(grouped, sk.segments.filter((s) => s.properties.pipelineRef).length);
});

test('SP-07: bulk edit sets one line only, blank means values differ, one undo restores', () => {
  const segs = [1, 2, 3, 4].map((i) => ({ id: 'S' + i, startNode: 'N' + i, endNode: 'N' + (i + 1),
    properties: { type: 'PIPE', pipelineRef: i < 3 ? 'L-A' : 'L-B', pipe: { dn_mm: 200, schedule: '40' }, operating: { designTemperature_C: 20 * i } } }));
  const nodes = Object.fromEntries([1, 2, 3, 4, 5].map((i) => ['N' + i, { pos: [1000 * i, 0, 0], type: 'free', meta: {} }]));
  useSketchStore.setState({ nodes, segments: segs, sourceModel: { format: 'uxml' }, history: { past: [], future: [] } });
  const s = useSketchStore.getState();
  const index = branchIndex(s.nodes, s.segments, s.sourceModel);
  assert.deepEqual([...index.keys()].sort(), ['line:L-A', 'line:L-B']);
  const ids = branchSelection(index, 'line:L-A').segments;
  assert.equal(sharedValue(s.segments.filter((x) => ids.includes(x.id)), 'temperature_C'), '', 'differs');
  assert.equal(sharedValue(s.segments.filter((x) => ids.includes(x.id)), 'schedule'), '40', 'shared');
  assert.equal(s.updateSegmentsBulk(ids, 'temperature_C', 232), 2);
  const after = useSketchStore.getState().segments;
  assert.deepEqual(after.map(temp), [232, 232, 60, 80]);
  useSketchStore.getState().undo();
  assert.deepEqual(useSketchStore.getState().segments.map(temp), [20, 40, 60, 80], 'one undo restores the line');
});

test('SP-07: schedule bulk edit changes pipe pieces only and resizes their wall', () => {
  const state = { segments: [
    { id: 'P', properties: { type: 'PIPE', pipe: { dn_mm: 200, schedule: '40', wall_mm: 8.18 } } },
    { id: 'V', properties: { type: 'VALVE', pipe: { dn_mm: 200 } } }], history: { past: [], future: [] } };
  const r = bulkSegmentEditTransaction(state, ['P', 'V'], 'schedule', '80');
  assert.equal(r.count, 1);
  const p = r.patch.segments.find((s) => s.id === 'P').properties.pipe;
  assert.equal(p.schedule, '80');
  assert.ok(p.wall_mm > 8.18, 'thicker wall for Sch 80');
});
