// Step 4 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md, nozzle only (owner 2026-12-08): an anchor
// marked as a vessel nozzle is checked with the MIST shell screen of the former 3D Solver and
// the vendor's allowable loads, using the piping loads of the chosen 3D Calc method.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveGC3D } from '../src/solvers/3d/solveGC3D.js';
import { mistShell } from '../src/core/solvers/equipment/equipmentLoads.js';
import { nozzleOf, perLegAnchorLoads, lumpedAnchorLoads, runNozzleChecks } from '../src/core/solvers/gc3d/nozzleCheck.js';
import { runLumpedMethodFor3DCalc } from '../src/core/solvers/gc3d/calcMethods.js';
import { PIPE_SOLVER_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';

const near = (actual, expected, label, tol = 1e-9) => assert.ok(Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected)), `${label}: ${actual} vs ${expected}`);

// Anchor N1, 240 in along X, elbow N2, 120 in along Y, anchor N3 (6 in Sch 40, carbon steel).
const vessel = { vesselOD_in: 96, vesselThk_in: 0.75 };
const lBend = (nozzle) => {
  const payload = {
    nodes: {
      N1: { pos: [0, 0, 0], type: 'anchor', ...(nozzle ? { nozzle } : {}) },
      N2: { pos: [240 * 25.4, 0, 0], type: 'elbow' },
      N3: { pos: [240 * 25.4, 120 * 25.4, 0], type: 'anchor' },
    },
    segments: [
      { id: 'S1', startNode: 'N1', endNode: 'N2', length_in: 240, od_in: 6.625, wt_in: 0.28, axis: 'X', compType: 'PIPE', material: 'A106-B' },
      { id: 'S2', startNode: 'N2', endNode: 'N3', length_in: 120, od_in: 6.625, wt_in: 0.28, axis: 'Y', compType: 'PIPE', material: 'A106-B' },
    ],
    params: { E_psi: 27600000, alpha_in_in_F: 6.5e-6, deltaT_F: 280, Sc_psi: 20000, Sh_psi: 20000, f: 1, Sa_psi: 30000, expansionRule: 'ANCHOR_NET' },
    fittingData: {}, includeSIF: false,
  };
  return { payload, legResults: solveGC3D(payload).results.legResults };
};

test('nozzle defaults: nozzle OD from the pipe, radial along the pipe, vessel axis Z, shell stress from the 3D Solver table', () => {
  const { payload } = lBend(vessel);
  const n = nozzleOf('N1', payload);
  assert.equal(n.nozzleOD_in, 6.625);
  assert.equal(n.radialAxis, 'X');
  assert.equal(n.vesselAxis, 'Z');
  assert.equal(n.circAxis, 'Y');
  assert.equal(n.allowStress_psi, 20000);
  assert.equal(n.allowStressSource, 'design_stress.json');
  // A vessel axis equal to the radial axis is moved off it.
  assert.equal(nozzleOf('N1', { ...payload, nodes: { ...payload.nodes, N1: { ...payload.nodes.N1, nozzle: { ...vessel, vesselAxis: 'X' } } } }).vesselAxis, 'Y');
  assert.equal(nozzleOf('N3', payload), null);
  assert.equal(nozzleOf('N2', { ...payload, nodes: { ...payload.nodes, N2: { ...payload.nodes.N2, nozzle: vessel } } }), null);
});

test('per leg: shear and moment from the leg at the anchor, axial force from the leg at its far end', () => {
  const { payload, legResults } = lBend(vessel);
  const s1 = legResults.find((l) => l.legId === 'S1');
  const s2 = legResults.find((l) => l.legId === 'S2');
  // The per-axis parts add up to the leg totals.
  near(Object.values(s1.components).reduce((sum, c) => sum + c.F_lbf, 0), s1.F_lbf, 'S1 F');
  const loads = perLegAnchorLoads('N1', { ...payload, legResults });
  near(loads.F_lbf.Y, s1.components.Y.F_lbf, 'shear Y');
  near(loads.F_lbf.X, s2.components.X.F_lbf, 'axial X from S2');
  near(loads.M_inlbf.Z, s1.components.Y.M_inlbf, 'moment about Z');
  assert.equal(loads.F_lbf.Z, 0);
  assert.equal(loads.M_inlbf.X, 0);
  assert.equal(loads.M_inlbf.Y, 0);
});

test('per leg: MIST with those loads; vendor allowables compared where given', () => {
  const { payload, legResults } = lBend(vessel);
  const loads = perLegAnchorLoads('N1', { ...payload, legResults });
  const out = runNozzleChecks({ ...payload, legResults });
  assert.equal(out.checks.length, 1);
  const [check] = out.checks;
  // Radial X, vessel Z, circumferential Y: F_r = F_X, V_C = F_Y, M_C = M_Z (vector along the vessel axis).
  near(check.local.F_r, loads.F_lbf.X, 'F_r');
  near(check.local.V_C, loads.F_lbf.Y, 'V_C');
  near(check.local.M_C, loads.M_inlbf.Z, 'M_C');
  assert.equal(check.local.M_L, 0);
  const expected = mistShell({ R: 48, T: 0.75, r: 6.625 / 2, f: 20000, F_r: loads.F_lbf.X, M_l: 0, M_c: loads.M_inlbf.Z });
  near(check.mist.interactionRatio, expected.interactionRatio, 'MIST ratio');
  assert.equal(check.mist.status, expected.interactionRatio <= 1 ? 'PASS' : 'FAIL');
  assert.equal(check.vendor.status, 'NOT_GIVEN');

  const tight = lBend({ ...vessel, allowables: { M_C: check.local.M_C / 2, F_r: check.local.F_r * 4 } });
  const vendor = runNozzleChecks({ ...tight.payload, legResults: tight.legResults });
  near(vendor.checks[0].vendor.ratio, 2, 'vendor ratio');
  near(vendor.checks[0].vendor.ratios.F_r, 0.25, 'F_r ratio');
  assert.equal(vendor.checks[0].status, 'FAIL');
  assert.equal(vendor.status, 'FAIL');
  assert.ok(vendor.diagnostics.some((d) => d.code === 'NOZZLE_CHECK_FAIL'));
});

test('incomplete vessel data is not qualified; no nozzle means no check', () => {
  const partial = lBend({ vesselOD_in: 96 });
  const out = runNozzleChecks({ ...partial.payload, legResults: partial.legResults });
  assert.equal(out.checks[0].status, 'NOT_QUALIFIED');
  assert.equal(out.status, 'NOT_QUALIFIED');
  assert.ok(out.diagnostics.some((d) => d.code === 'NOZZLE_DATA_INCOMPLETE'));
  const none = lBend();
  assert.deepEqual(runNozzleChecks({ ...none.payload, legResults: none.legResults }), { checks: [], diagnostics: [], status: null });
});

test('lumped route: force per axis from the route, moment S·Z across the anchor pipe', () => {
  const input = PIPE_SOLVER_MOCKS['3d'][0].inputs;
  const anchors = new Set([input.anchors.anchor1, input.anchors.anchor2]);
  const nodes = Object.fromEntries(input.nodes.map((n) => [n.id, {
    pos: [n.x * 304.8, n.y * 304.8, n.z * 304.8], type: anchors.has(n.id) ? 'anchor' : 'elbow',
    ...(n.id === input.anchors.anchor1 ? { nozzle: vessel } : {}),
  }]));
  const segments = input.segments.map((s) => ({ id: s.id, startNode: s.startNodeId, endNode: s.endNodeId, nps: String(input.inputs.pipeSize), schedule: input.inputs.schedule, material: input.inputs.material }));
  const params = { installTemp_F: 70, designTemp_F: input.inputs.tOperate, Sa_psi: input.constraints.maxStress };
  const lumped = runLumpedMethodFor3DCalc({ nodes, segments }, { params, methodId: 'LUMPED_GUIDED_CANTILEVER', forceConvention: '12EI' });
  assert.ok(!lumped.diagnostics.some((d) => d.code === 'LUMPED_ROUTE_NOZZLE_FLANGE_NOT_RUN'));
  assert.ok(lumped.diagnostics.some((d) => d.code === 'LUMPED_ROUTE_FLANGE_NOT_RUN'));
  const loads = lumpedAnchorLoads(input.anchors.anchor1, { nodes, segments, lumped });
  const Z = (2 * lumped.meta.I_eff) / lumped.meta.OD;
  for (const axis of ['X', 'Y', 'Z']) near(loads.F_lbf[axis], Math.abs(lumped.axes[axis].force ?? 0), `F ${axis}`);
  const total = (v) => v.X + v.Y + v.Z;
  const pipeAxis = nozzleOf(input.anchors.anchor1, { nodes, segments, params }).radialAxis;
  const across = ['X', 'Y', 'Z'].filter((a) => a !== pipeAxis).reduce((sum, a) => sum + Math.abs(lumped.axes[a].stress ?? 0) * Z, 0);
  near(total(loads.M_inlbf), across, 'moments');
  const out = runNozzleChecks({ nodes, segments, params, lumped });
  assert.equal(out.checks.length, 1);
  assert.equal(out.checks[0].loads.basis, 'LUMPED_ROUTE');
  assert.ok(Number.isFinite(out.checks[0].mist.interactionRatio));
});
