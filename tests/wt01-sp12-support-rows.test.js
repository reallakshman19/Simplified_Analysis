// WT-01 SP-12 (S-06): a REST + GUIDE support shows as two rows in the Sketcher; turning the guide
// off pushes a rest (lateral free) to 3D Calc; on again pushes vertical + lateral.
import test from 'node:test';
import assert from 'node:assert/strict';
import { supportRows, supportRowsLabel, supportRowsUpdate } from '../src/sketcher/commands/supportRows.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';

const evidence = { rows: [{ kind: 'REST', direction: 'Z', unilateral: true }, { kind: 'GUIDE', direction: 'LATERAL', gap: 3 }], kinds: ['REST', 'GUIDE'] };
const s05 = () => ({ pos: [3000, 0, 0], type: 'guide', supportType: 'guide', supportTag: 'S-05', restraint: {}, meta: { uxmlSupportRecords: [evidence] } });
const props = { pipe: { od_mm: 168.3, wall_mm: 7.11, nps: '6', schedule: '40' }, material: 'A106-B', materialDensity_kg_m3: 7850 };
function pushed(node) {
  useAnalysisStore.getState().importFromSketcher({ A: { pos: [0, 0, 0], type: 'anchor' }, B: node, C: { pos: [6000, 0, 0], type: 'anchor' } },
    [{ id: 'S1', startNode: 'A', endNode: 'B', properties: props }, { id: 'S2', startNode: 'B', endNode: 'C', properties: props }]);
  const m = useAppStore.getState().activeReportContext.input.model;
  return m.supports.find((s) => s.nodeId === 'B');
}

test('SP-12: REST + GUIDE reads as two rows and a clear label', () => {
  const rows = supportRows(s05());
  assert.deepEqual(rows.map((r) => [r.kind, r.on, r.fromFile]), [['REST', true, true], ['GUIDE', true, true]]);
  assert.equal(supportRowsLabel(rows), 'Rest + Guide (lateral, gap 3 mm)');
  assert.equal(supportRows({ type: 'anchor' }), null, 'other types keep the single-type editor');
});

test('SP-12: pushed to 3D Calc, the guide holds vertical and lateral; guide off frees lateral', () => {
  const on = pushed(s05());
  assert.equal(on.restraint.z, true); assert.equal(on.restraint.y, true, 'lateral held');
  const off = { ...s05(), ...supportRowsUpdate(s05(), 'GUIDE', false) };
  assert.equal(supportRowsLabel(supportRows(off)), 'Rest');
  const rest = pushed(off);
  assert.equal(rest.restraint.z, true); assert.equal(rest.restraint.y, false, 'lateral free');
  const back = { ...off, ...supportRowsUpdate(off, 'GUIDE', true) };
  assert.equal(pushed(back).restraint.y, true);
});

test('SP-12: guide without rest releases the vertical', () => {
  const g = { ...s05(), ...supportRowsUpdate(s05(), 'REST', false) };
  assert.equal(supportRowsLabel(supportRows(g)), 'Guide (lateral, gap 3 mm)');
  const s = pushed(g);
  assert.equal(s.restraint.z, false); assert.equal(s.restraint.y, true);
});
