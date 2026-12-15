// WT-01 S-09: both temperature options in the UI.
// A: fill the Sketcher Temp/Press from the file's own line values (opt-in, one undo step).
// C: 3D Calc "each line's own temperature" basis for per leg (GC3D) and branch screening.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileProcessValues, fileProcessSummary, fillProcessFromFileTransaction } from '../src/sketcher/commands/fileProcessFill.js';
import { segmentThermalStrains, lineTemperature_C } from '../src/3d-analysis/model/lineTemperatures.js';
import { segmentStrainOf } from '../src/core/solvers/gc3d/expansionRules.js';
import { solveGC3D } from '../src/solvers/3d/solveGC3D.js';

const nodes = { a: { pos: [0, 0, 0] }, b: { pos: [1000, 0, 0] }, c: { pos: [2000, 0, 0] } };
const seg = (id, s, e, properties) => ({ id, startNode: s, endNode: e, properties });
const sketch = () => ({
  nodes, history: { past: [], future: [] }, historyLimit: 50,
  segments: [
    seg('s1', 'a', 'b', { sourceProcess: { format: 'UXML', temperature_C: 250, pressure_MPa: 1.5 } }),
    seg('s2', 'b', 'c', { sourceProcess: { format: 'UXML', temperature_C: 120, pressure_MPa: 1.5 }, operating: { designTemperature_C: 100 } }),
  ],
});

test('S-09 A: file values read as °C and barg', () => {
  assert.deepEqual(fileProcessValues(sketch().segments[0]), { temperature_C: 250, pressure_barg: 15 });
  assert.equal(fileProcessValues(seg('x', 'a', 'b', {})), null);
});

test('S-09 A: fill keeps typed values unless overwrite is chosen, in one undo step', () => {
  const state = sketch();
  assert.deepEqual(fileProcessSummary(state.segments), { available: 2, fillable: 2 });
  const r = fillProcessFromFileTransaction(state);
  assert.equal(r.count, 2);
  const [s1, s2] = r.patch.segments;
  assert.deepEqual(s1.properties.operating, { designTemperature_C: 250, designPressure_barg: 15, source: 'FILE' });
  assert.equal(s2.properties.operating.designTemperature_C, 100, 'typed temperature kept');
  assert.equal(s2.properties.operating.designPressure_barg, 15, 'empty pressure filled');
  assert.equal(r.patch.history.past.length, 1);
  assert.deepEqual(Object.keys(r.patch.history.past[0].segmentReplacements).sort(), ['s1', 's2']);
  const over = fillProcessFromFileTransaction(state, { overwrite: true });
  assert.equal(over.patch.segments[1].properties.operating.designTemperature_C, 120);
  assert.equal(fillProcessFromFileTransaction({ ...state, segments: r.patch.segments }), null, 'nothing left to fill');
});

test('S-09 C: line temperature is the Sketcher value, else the file value', () => {
  assert.deepEqual(lineTemperature_C({ operating: { designTemperature_C: 180 }, rawProperties: { sourceProcess: { temperature_C: 250 } } }), { value: 180, source: 'SKETCHER' });
  assert.deepEqual(lineTemperature_C({ rawProperties: { sourceProcess: { temperature_C: 250 } } }), { value: 250, source: 'FILE' });
  assert.equal(lineTemperature_C({}), null);
  const { strains, used } = segmentThermalStrains([
    { id: 'hot', material: 'A106-B', rawProperties: { sourceProcess: { temperature_C: 250 } } },
    { id: 'warm', material: 'A106-B', operating: { designTemperature_C: 120 } },
    { id: 'none', material: 'A106-B' },
  ], { installTemp_F: 70 });
  assert.ok(strains.hot > strains.warm && strains.warm > 0);
  assert.equal(strains.none, undefined);
  assert.deepEqual(used, { SKETCHER: 1, FILE: 1, GLOBAL: 1 });
  assert.equal(segmentStrainOf({}, [{ id: 'x' }], 1e-5, 100), null, 'no per-line values: global formulas unchanged');
});

// Per leg on an L-bend (6 in Sch 40, anchor N1, 240 in X then 120 in Y, anchor N3).
const lBend = (extra = {}) => ({
  nodes: { N1: { pos: [0, 0, 0], type: 'anchor' }, N2: { pos: [240 * 25.4, 0, 0], type: 'elbow' }, N3: { pos: [240 * 25.4, 120 * 25.4, 0], type: 'anchor' } },
  segments: [
    { id: 'S1', startNode: 'N1', endNode: 'N2', length_in: 240, od_in: 6.625, wt_in: 0.28, axis: 'X', compType: 'PIPE', material: 'A106-B', nps: 6 },
    { id: 'S2', startNode: 'N2', endNode: 'N3', length_in: 120, od_in: 6.625, wt_in: 0.28, axis: 'Y', compType: 'PIPE', material: 'A106-B', nps: 6 },
  ],
  params: { E_psi: 27600000, alpha_in_in_F: 6.5e-6, deltaT_F: 280, designTemp_F: 350, Sc_psi: 20000, Sh_psi: 20000, f: 1, Sa_psi: 30000, ...extra },
  fittingData: {}, includeSIF: false,
});
const maxStress = (r) => Math.max(...r.results.legResults.map((l) => l.Sb_psi));

for (const rule of ['ANCHOR_NET', 'TOTAL_RUN']) {
  test(`S-09 C (${rule}): per-line strain equal to α·ΔT gives the global result; a cooler line lowers it`, () => {
    const global = solveGC3D(lBend({ expansionRule: rule }));
    const same = solveGC3D(lBend({ expansionRule: rule, segmentThermalStrain: { S1: 6.5e-6 * 280, S2: 6.5e-6 * 280 } }));
    assert.ok(maxStress(global) > 0);
    assert.ok(Math.abs(maxStress(same) - maxStress(global)) < 1e-6 * maxStress(global));
    const cooler = solveGC3D(lBend({ expansionRule: rule, segmentThermalStrain: { S1: 6.5e-6 * 140, S2: 6.5e-6 * 140 } }));
    assert.ok(Math.abs(maxStress(cooler) - maxStress(global) / 2) < 1e-6 * maxStress(global), 'half the strain, half the stress');
    const trace = JSON.stringify(cooler.formulas ?? []).includes('PER_LINE');
    if (rule === 'TOTAL_RUN') assert.ok(trace, 'trace records the per-line basis');
  });
}
