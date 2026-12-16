// WT-01 R02: tee branch stubs and olets carry their branch length (BRLEN) from the editor's UXML,
// and the stub takes the branch size, so the branch screen no longer reports BRLEN_REQUIRED.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { prepareSourceImport } from '../src/core/geometry/adapters/prepareSourceImport.js';

const load = (name) => prepareSourceImport('uxml', fs.readFileSync(new URL('./fixtures/uxml/' + name, import.meta.url), 'utf8'), { verticalAxis: 'Z' });
const brlenSegs = (p) => p.segments.filter((s) => s.properties?.brlen_mm > 0);

test('tee T2 (6x4): the branch stub carries BRLEN 130 mm and the 4" section', () => {
  const p = load('editor-tee-branch-wt01.uxml');
  const stubs = brlenSegs(p);
  assert.equal(stubs.length, 1, 'one stub per tee');
  assert.equal(stubs[0].properties.brlen_mm, 130);
  assert.equal(stubs[0].properties.od_mm, 114.3);
  assert.equal(stubs[0].properties.wall_mm, 6.02);
  const run = p.segments.filter((s) => s.properties?.type === 'TEE' && !(s.properties?.brlen_mm > 0));
  assert.ok(run.every((s) => s.properties.od_mm === 168.3), 'run halves keep the run size');
});

test('olet: its piece carries BRLEN from the branch face distance', () => {
  const p = load('editor-olet-drain-sp02.uxml');
  const o = brlenSegs(p);
  assert.equal(o.length, 1);
  assert.ok(o[0].properties.brlen_mm > 100 && o[0].properties.brlen_mm < 140, String(o[0].properties.brlen_mm));
});

test('3D Calc branch screen reads the stub BRLEN: no BRLEN_REQUIRED for the tee', async () => {
  const { useAnalysisStore } = await import('../src/3d-analysis/AnalysisStore.js');
  const p = load('editor-tee-branch-wt01.uxml');
  useAnalysisStore.getState().importFromSketcher(p.nodes, p.segments, { sourceFormat: 'uxml' });
  const diags = useAnalysisStore.getState().solverDiagnostics || [];
  assert.equal(diags.filter((d) => d.code === 'BRLEN_REQUIRED').length, 0, JSON.stringify(diags.map((d) => d.code)));
});
