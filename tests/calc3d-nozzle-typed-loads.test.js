// Step S9b of docs/PLAN_3D_ONE_TAB_2026-12-10.md: typed loads at a 3D Calc nozzle, as the former
// Pipe Solver › 3D Solver took its vendor nozzle loads for MIST and the flange.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runNozzleChecks } from '../src/core/solvers/gc3d/nozzleCheck.js';
import { mistShell } from '../src/core/solvers/equipment/equipmentLoads.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';

const model = (nozzle) => ({
  nodes: { N1: { pos: [0, 0, 0], type: 'anchor', nozzle }, N2: { pos: [240 * 25.4, 0, 0], type: 'anchor' } },
  segments: [{ id: 'S1', startNode: 'N1', endNode: 'N2', od_in: 6.625, wt_in: 0.28, material: 'A106-B', nps: 6 }],
  params: { designTemp_F: 300 },
});
const base = { vesselOD_in: 96, vesselThk_in: 0.75, nozzleOD_in: 6.625, allowStress_psi: 20000, loadsFrom: 'TYPED' };

test('typed loads replace the method loads: MIST and vendor use them; empty parts are zero', () => {
  const out = runNozzleChecks({ ...model({ ...base, typedLoads: { F_r: 1000, M_L: -2000, M_C: 3000 }, allowables: { M_L: 4000 } }), legResults: [] });
  const c = out.checks[0];
  assert.equal(c.loads.basis, 'TYPED');
  assert.deepEqual(c.local, { F_r: 1000, V_L: 0, V_C: 0, M_L: 2000, M_C: 3000, M_T: 0 });
  const shell = mistShell({ R: 48, T: 0.75, r: 6.625 / 2, f: 20000, F_r: 1000, M_l: 2000, M_c: 3000 });
  assert.equal(c.mist.interactionRatio, shell.interactionRatio);
  assert.equal(c.vendor.ratio, 0.5); // |−2000| / 4000
});

test('typed loads do not wait for a frame solve, and a typed sign meets its negative limit', () => {
  const nozzle = { ...base, typedLoads: { F_r: -300 }, allowables: { F_r: 1000 }, allowablesNegative: { F_r: 400 } };
  const out = runNozzleChecks({ ...model(nozzle), frame: { pending: true } });
  assert.equal(out.pending, undefined);
  assert.equal(out.checks[0].vendor.ratio, 0.75); // 300 / 400, the negative-direction limit
  assert.equal(out.checks[0].vendor.smallerLimitUsed, undefined);
});

test('the flange on "the nozzle check loads" takes the typed loads', () => {
  const out = runNozzleChecks({ ...model({ ...base, typedLoads: { F_r: 1000, M_L: 2000, M_C: 3000 }, flange: { ratingClass: 150, designPress_psi: 100 } }), legResults: [] });
  const f = out.checks[0].flange;
  assert.deepEqual([f.F_r, f.M_L, f.M_C], [1000, 2000, 3000]);
  assert.ok(Math.abs(f.equivalentLoad - (16 * Math.hypot(2000, 3000) + 4 * 1000 * f.G_in)) < 1e-9);
});

test('the store merges typed loads key by key and turns them off', () => {
  useAnalysisStore.setState({ nodes: { A: { type: 'anchor', pos: [0, 0, 0] } }, segments: [] });
  const st = useAnalysisStore.getState();
  st.setAnchorNozzle('A', { vesselOD_in: 48, loadsFrom: 'TYPED', typedLoads: { F_r: 1 } });
  st.setAnchorNozzle('A', { typedLoads: { M_C: 3 } });
  assert.deepEqual(useAnalysisStore.getState().nodes.A.nozzle.typedLoads, { F_r: 1, M_C: 3 });
  st.setAnchorNozzle('A', { loadsFrom: undefined });
  assert.equal(useAnalysisStore.getState().nodes.A.nozzle.loadsFrom, undefined);
});
