// Stress method "B31.3 code stress (Load cases, PCD)" (owner request 2026-12-11): the solver stress is
// picked in the Stress list, runs whatever the support-load method is, and is checked by hand here
// through the 3D Calc store. The solver's own hand gates are in calc3d-code-stress.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { lastBackgroundRun, lastCodeStressRun } from '../src/3d-analysis/store/runAnalysis.js';
import { findMethod } from '../src/3d-analysis/methods/registry.js';
import { isCodeStressMethod, isLumpedMethod } from '../src/core/solvers/gc3d/calcMethods.js';
import { ratioBySegment } from '../src/3d-analysis/store/codeStressRun.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';

const store = () => useAnalysisStore.getState();
const MPA_PER_PSI = 0.006894757293168, G = 9.80665;
const OD = 168.3, T = 7.11, L = 3000, RHO = 7850;

// Cantilever 3 m along X, anchored at A, free at B; Z up; steel only (no fluid, no insulation).
function cantilever() {
  useAnalysisStore.setState({
    nodes: { A: { pos: [0, 0, 0], type: 'anchor', supportType: 'anchor', restraint: {} }, B: { pos: [L, 0, 0], type: 'free' } },
    segments: [{
      id: 'S1', startNode: 'A', endNode: 'B', compType: 'PIPE', type: 'PIPE', od_in: OD / 25.4, wt_in: T / 25.4, od_mm: OD, wall_mm: T,
      material: 'A106-B', materialDensity_kg_m3: RHO, fluidDensity_kg_m3: 0, insulationThickness_mm: 0, length_mm: L, length_in: L / 25.4,
    }],
    verticalAxis: 'Z', supportLoadMethod: 'THREE_MOMENT',
  });
}

test('the B31.3 code stress is a Solver method in the Stress list; the hand-rule screens stay Empirical', () => {
  assert.equal(findMethod('calc', 'CODE_PCD').group, 'Solver');
  for (const id of ['PER_LEG', 'LUMPED_GUIDED_CANTILEVER', 'LUMPED_2D_BUNDLE']) assert.equal(findMethod('calc', id).group, 'Empirical', id);
  assert.equal(isCodeStressMethod('CODE_PCD'), true);
  assert.equal(isLumpedMethod('CODE_PCD'), false, 'the per-leg screen still runs underneath');
});

test('S_L by hand through the store: P·di²/(do²−di²) + M/Z at the anchor, M = wL²/2, w = ρ·g·A', async () => {
  cantilever();
  store().setCodeBasis({ source: 'Test basis: B31.3-2022 Table A-1, A106 B' });
  store().setLoadCases({ pressure: { value: 2 / MPA_PER_PSI, unit: 'psig' } }); // 2 MPa; the editor takes psig or barg
  store().setCalcMethod('CODE_PCD');
  assert.equal(store().codeStress.status, 'running', 'the support loads are three-moment, so the stress runs on its own');
  await lastCodeStressRun();
  const cs = store().codeStress;
  assert.equal(cs.status, 'done');
  const sus = cs.code.find((c) => c.id === 'SUS').rows.find((r) => r.segmentId === 'S1');

  const ca = (store().params.corrosionAllowance_in || 0) * 25.4;
  const diW = OD - 2 * T, di = OD - 2 * T + 2 * ca; // weight on the nominal wall, stress on the corroded one
  const w = RHO * G * (Math.PI / 4) * (OD ** 2 - diW ** 2) * 1e-9; // N/mm
  const Z = (Math.PI * (OD ** 4 - di ** 4)) / (32 * OD);
  const SL = (2 * di ** 2) / (OD ** 2 - di ** 2) + (w * L ** 2) / 2 / Z;
  assert.ok(Math.abs(sus.stress_MPa - SL) <= 1e-3 * SL, `S_L ${sus.stress_MPa} vs hand ${SL}`); // 0.1%: g and density rounding
  const Sh = store().params.Sh_psi * MPA_PER_PSI;
  assert.ok(Math.abs(sus.ratio - sus.stress_MPa / Sh) <= 1e-9, 'ratio = S_L / Sh');
  assert.deepEqual(cs.ratios, ratioBySegment(cs.code, store().segments));
  assert.ok(cs.ratios.S1 >= sus.ratio, 'the heatmap takes the worst category');

  const report = useAppStore.getState().activeReportContext.result.report;
  assert.ok(report.codeStressTable?.length, 'the report carries the code table');
});

test('no source on the allowables: the stress shows, the ratio does not', async () => {
  cantilever();
  store().setCodeBasis({ source: '' });
  store().setCalcMethod('CODE_PCD');
  await lastCodeStressRun();
  const sus = store().codeStress.code.find((c) => c.id === 'SUS').rows[0];
  assert.ok(sus.stress_MPa > 0);
  assert.equal(sus.ratio, null);
  assert.equal(store().codeStress.ratios.S1, null);
});

test('Load cases (PCD) support loads: one shared solve, same code rows', async () => {
  loadMockModel(store(), 'l-bend');
  store().setCodeBasis({ source: 'Test basis: B31.3-2022 Table A-1, A106 B' });
  store().setSupportLoadMethod('LOAD_CASES_PCD');
  store().setCalcMethod('CODE_PCD');
  await lastBackgroundRun();
  const loads = useAppStore.getState().activeReportContext.result.supportLoads;
  assert.equal(store().codeStress.status, 'done');
  assert.deepEqual(store().codeStress.code, loads.loadCases.code);
  const ids = new Set(store().segments.map((s) => s.id));
  assert.deepEqual(Object.keys(store().codeStress.ratios).sort(), [...ids].sort(), 'every canvas segment gets a ratio; the elbow row counts for both legs');
  const elbow = Math.max(...store().codeStress.code.flatMap((c) => c.rows.filter((r) => r.segmentId === 'elbow B').map((r) => r.ratio ?? -1)));
  assert.ok(elbow > 0, 'the elbow has a ratio');
  assert.ok(store().codeStress.ratios.S1 >= elbow && store().codeStress.ratios.S2 >= elbow);
});

test('another Stress method clears the code stress', () => {
  store().setCalcMethod('PER_LEG');
  assert.equal(store().codeStress, null);
});
