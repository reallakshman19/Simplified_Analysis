// Step S9a of docs/PLAN_3D_ONE_TAB_2026-12-10.md: the Koves flange screen the former
// Pipe Solver › 3D Solver ran at its vessel nozzle, now on 3D Calc nozzles for every method; and
// from Equipment Loads, the vendor combine rule (max, sum, SRSS) and signed limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveGC3D } from '../src/solvers/3d/solveGC3D.js';
import { parseCalc3DProject, buildCalc3DProject } from '../src/3d-analysis/project/calc3DProject.js';
import { flangeFrom3DSolver, pipeSolver3DToCalc3D } from '../src/3d-analysis/project/pipeSolver3DImport.js';
import { PIPE_SOLVER_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';
import { runExtendedSolver } from '../src/calc-extended/solver/ExtendedSolver.js';
import { runLumpedMethodFor3DCalc } from '../src/core/solvers/gc3d/calcMethods.js';
import { nozzleOf, checkNozzle, perLegAnchorLoads, runNozzleChecks } from '../src/core/solvers/gc3d/nozzleCheck.js';
import { compareVendor } from '../src/core/solvers/gc3d/nozzleVendor.js';
import { nozzleFlangeOf, flangeLoads } from '../src/core/solvers/gc3d/nozzleFlange.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';

const near = (actual, expected, label, tol = 1e-9) => assert.ok(Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected)), `${label}: ${actual} vs ${expected}`);
// App 2 Table 2-5.2, 8" class 300 spiral wound: winding 233.4-263.7 mm, b0 = 0.29823 in > 1/4 in.
const G_8_300 = 263.7 / 25.4 - Math.sqrt((263.7 - 233.4) / 4 / 25.4);
const STATUS = { PASS: 'WITHIN', SCREENING_ONLY: 'WITHIN', FAIL: 'EXCEEDS', NOT_QUALIFIED: 'NEEDS_INPUT' };

// An old 3D Solver project (fixture inputs) opened in 3D Calc, run on its lumped method, nozzle checks.
function viaCalc(inputs, methodology) {
  const c = parseCalc3DProject(JSON.stringify({ schemaVersion: 'pipe-solver-project-v1', projectVariant: '3d', methodology, extended: inputs }));
  const nodes = Object.fromEntries(Object.entries(c.sketch.nodes).map(([id, n]) => [id, { ...n, ...(c.nodeExtras[id] || {}) }]));
  const segments = c.sketch.segments.map((s) => ({ id: s.id, startNode: s.startNode, endNode: s.endNode, nps: s.properties.pipe.nps, schedule: s.properties.pipe.schedule, material: s.properties.material }));
  const lumped = runLumpedMethodFor3DCalc({ nodes, segments }, {
    params: c.params, methodId: c.settings.calcMethod, forceConvention: c.settings.forceConvention,
    frictionFactor: c.settings.frictionFactor, ignoreShortDrops: c.settings.ignoreShortDrops, shortDropLimit_ft: inputs.shortDropLimit_ft,
  });
  return { converted: c, out: runNozzleChecks({ nodes, segments, params: c.params, lumped }) };
}
const sameAs3DSolver = (inputs, methodology, label) => {
  const direct = runExtendedSolver({ ...inputs, methodology }).flange;
  const mine = viaCalc(inputs, methodology).out.checks[0].flange;
  assert.equal(mine.status, STATUS[direct.status], `${label} status ${mine.status} vs ${direct.status}`);
  for (const [a, b] of [['equivalentLoad', 'equivalentLoad'], ['allowableCapacity', 'allowableCapacity'], ['G_in', 'gasketG_in'], ['rating_psi', 'ratingPsi']]) {
    if (direct[b] === null) assert.equal(mine[a], null, `${label} ${a}`); else near(mine[a], direct[b], `${label} ${a}`, 1e-12);
  }
  return { direct, mine };
};

for (const fixture of PIPE_SOLVER_MOCKS['3d']) {
  for (const methodology of ['GUIDED_CANTILEVER', '2D_BUNDLE']) {
    test(`3D Solver ${fixture.id} (${methodology}): the same flange screen in 3D Calc`, () => {
      const { mine } = sameAs3DSolver(fixture.inputs, methodology, fixture.id);
      assert.equal(mine.loads, fixture.inputs.vessel.vendorNozzleLoads ? 'METHOD' : 'ARM');
      // S9b: with vendor nozzle loads, the 3D Solver's MIST (which needs them) is the same in 3D Calc.
      if (fixture.inputs.vessel.vendorNozzleLoads) {
        const direct = runExtendedSolver({ ...fixture.inputs, methodology }).mist;
        const check = viaCalc(fixture.inputs, methodology).out.checks[0];
        assert.equal(check.loads.basis, 'TYPED');
        assert.equal(check.mist.status, direct.status);
        near(check.mist.interactionRatio, direct.interactionRatio, 'MIST ratio', 1e-12);
        near(check.mist.interactionRatio, fixture.expectations[methodology].mist.interactionRatio, 'MIST fixture pin', 1e-9);
      }
      if (fixture.expectations[methodology].flange.equivalentLoad !== undefined) near(mine.equivalentLoad, fixture.expectations[methodology].flange.equivalentLoad, 'fixture pin');
    });
  }
}

// PILOT-SAMPLE-3D-001 (benchmarks/pilot-samples): 20 ft X, 15 ft Y, 12 ft Z, NPS 8 Sch 40, 70 to 300 °F, 250 psig, class 300, arm 24 in.
const pilot = {
  inputs: { material: 'Carbon Steel', pipeSize: 8, schedule: '40', tInstall: 70, tOperate: 300, corrosionAllowance: 0, millTolerance: 0, frictionFactor: 0.3 },
  vessel: { vesselOD: 48, vesselThk: 0.5, nozzleRad: 4.3125, designPress: 250, flangeClass: 300, momentArm: 24 },
  constraints: { maxStress: 20000 }, boundaryMovement: { x: 0, y: 0, z: 0 },
  nodes: [{ id: 'n1', x: 0, y: 0, z: 0 }, { id: 'n2', x: 20, y: 0, z: 0 }, { id: 'n3', x: 20, y: 15, z: 0 }, { id: 'n4', x: 20, y: 15, z: 12 }],
  segments: [{ id: 's1', startNodeId: 'n1', endNodeId: 'n2' }, { id: 's2', startNodeId: 'n2', endNodeId: 'n3' }, { id: 's3', startNodeId: 'n3', endNodeId: 'n4' }],
  anchors: { anchor1: 'n1', anchor2: 'n4' }, shortDropLimit_ft: 3,
};

test('PILOT-SAMPLE-3D-001 in 3D Calc: the manifest flange numbers, and by hand', () => {
  const { mine } = sameAs3DSolver(pilot, 'GUIDED_CANTILEVER', 'pilot');
  near(mine.equivalentLoad, 15946.407632279135, 'manifest EL');
  near(mine.allowableCapacity, 3168714.1953829774, 'manifest capacity');
  // Shear x arm: M_L = V_C (Y force 29.6722) x 24, M_C = V_L (Z force 18.1420) x 24, F_r = X force 65.8639.
  const M = Math.hypot(29.672231884608095 * 24, 18.14203511407278 * 24);
  near(mine.equivalentLoad, 16 * M + 4 * 65.86392280274606 * G_8_300, 'EL by hand');
  near(mine.allowableCapacity, Math.PI * G_8_300 ** 3 * (2 * 655 - 250), 'capacity by hand');
  assert.equal(mine.status, 'WITHIN');
});

test('3D Solver failures carry over: pressure over the rating, a stainless line; below 100 °F 3D Calc rates the flange', () => {
  const ten = PIPE_SOLVER_MOCKS['3d'].find((f) => f.id === '3d-ten-leg').inputs;
  const over = sameAs3DSolver({ ...ten, vessel: { ...ten.vessel, designPress: 700 } }, 'GUIDED_CANTILEVER', 'over');
  assert.equal(over.mine.status, 'EXCEEDS');
  near(over.mine.ptRatio, 700 / 655, 'P/rating');
  const ss = sameAs3DSolver({ ...ten, inputs: { ...ten.inputs, material: 'Austenitic Stainless Steel 18 Cr 8 Ni' } }, 'GUIDED_CANTILEVER', 'stainless');
  assert.match(ss.mine.missing.join(' '), /rating/);
  // The 3D Solver's table starts at 100 °F, so 70 °F was Not qualified. B16.5 rates -20 to 100 °F
  // at the 100 °F value (740 psi, class 300): 3D Calc gives a result there. A deliberate change.
  const cold = { ...ten, inputs: { ...ten.inputs, tOperate: 70 } };
  assert.equal(runExtendedSolver({ ...cold, methodology: 'GUIDED_CANTILEVER' }).flange.status, 'NOT_QUALIFIED');
  const mine = viaCalc(cold, 'GUIDED_CANTILEVER').out.checks[0].flange;
  assert.equal(mine.rating_psi, 740);
  near(mine.allowableCapacity, Math.PI * G_8_300 ** 3 * (2 * 740 - 435), '70 °F capacity');
});

// Per leg on an L-bend (6 in Sch 40 A106-B, anchor N1, 240 in X then 120 in Y), nozzle at N1.
const lBend = (nozzle) => {
  const payload = {
    nodes: { N1: { pos: [0, 0, 0], type: 'anchor', nozzle }, N2: { pos: [240 * 25.4, 0, 0], type: 'elbow' }, N3: { pos: [240 * 25.4, 120 * 25.4, 0], type: 'anchor' } },
    segments: [
      { id: 'S1', startNode: 'N1', endNode: 'N2', length_in: 240, od_in: 6.625, wt_in: 0.28, axis: 'X', compType: 'PIPE', material: 'A106-B', nps: 6 },
      { id: 'S2', startNode: 'N2', endNode: 'N3', length_in: 120, od_in: 6.625, wt_in: 0.28, axis: 'Y', compType: 'PIPE', material: 'A106-B', nps: 6 },
    ],
    params: { E_psi: 27600000, alpha_in_in_F: 6.5e-6, deltaT_F: 280, designTemp_F: 350, Sc_psi: 20000, Sh_psi: 20000, f: 1, Sa_psi: 30000, expansionRule: 'ANCHOR_NET' },
    fittingData: {}, includeSIF: false,
  };
  return { payload, legResults: solveGC3D(payload).results.legResults };
};

test('Koves by hand on Per leg loads: 6" class 150 spiral wound, 350 °F, load-case pressure', () => {
  const { payload, legResults } = lBend({ vesselOD_in: 96, vesselThk_in: 0.75, flange: { ratingClass: 150 } });
  const out = runNozzleChecks({ ...payload, legResults, flangePressure_psi: 150 });
  const f = out.checks[0].flange, loads = perLegAnchorLoads('N1', { ...payload, legResults });
  // Radial X, vessel Z, circumferential Y: F_r = F_X, M_L = M about Y, M_C = M about Z.
  const F = loads.F_lbf.X, M = Math.hypot(loads.M_inlbf.Y, loads.M_inlbf.Z);
  const G = 209.6 / 25.4 - Math.sqrt((209.6 - 182.6) / 4 / 25.4); // winding 182.6-209.6 mm, b0 0.2657 in
  const P_R = (230 + 200) / 2; // Group 1.1 class 150: 300 °F 230 psi, 400 °F 200 psi; 350 °F midway = 215
  assert.equal(f.rating_psi, P_R);
  near(f.G_in, G, 'G');
  near(f.equivalentLoad, 16 * M + 4 * F * G, 'EL');
  near(f.allowableCapacity, Math.PI * G ** 3 * (2 * P_R - 150), 'capacity');
  assert.equal(f.loads, 'METHOD');
  assert.equal(f.pressure_psi, 150);
  // A typed design pressure wins over the load-case pressure; no pressure at all needs input.
  assert.equal(runNozzleChecks({ ...lBend({ flange: { designPress_psi: 100 } }).payload, legResults, flangePressure_psi: 150 }).checks[0].flange.pressure_psi, 100);
  const none = runNozzleChecks({ ...lBend({ flange: {} }).payload, legResults });
  assert.equal(none.checks[0].flange.status, 'NEEDS_INPUT');
  assert.ok(none.diagnostics.some((d) => d.code === 'NOZZLE_FLANGE_NEEDS_INPUT'));
});

test('vendor combine rule (from Equipment Loads): largest, sum, root sum of squares, by hand', () => {
  const local = { F_r: 500, V_L: 0, V_C: 300, M_L: 0, M_C: 4000, M_T: 0 };
  const base = { allowables: { F_r: 1000, V_C: 1000, M_C: 8000 }, allowablesNegative: {} };
  const r = [0.5, 0.3, 0.5];
  near(compareVendor({ ...base, interaction: 'max' }, local).ratio, 0.5, 'max');
  near(compareVendor({ ...base, interaction: 'linear' }, local).ratio, 1.3, 'sum');
  near(compareVendor({ ...base, interaction: 'srss' }, local).ratio, Math.hypot(...r), 'srss');
  assert.equal(compareVendor({ ...base, interaction: 'linear' }, local).status, 'FAIL');
  assert.equal(compareVendor({ ...base, interaction: 'max' }, local).method, undefined, 'the default keeps the old result shape');
  assert.equal(compareVendor({ ...base, interaction: 'srss' }, local).method, 'srss');
});

test('signed limits: the sign of the load picks the limit; loads without signs use the smaller limit', () => {
  const nozzle = { allowables: { F_r: 1000 }, allowablesNegative: { F_r: 400 }, interaction: 'max' };
  const local = { F_r: 300, V_L: 0, V_C: 0, M_L: 0, M_C: 0, M_T: 0 };
  near(compareVendor(nozzle, local, { ...local, F_r: 300 }).ratio, 0.3, 'positive load, positive limit');
  near(compareVendor(nozzle, local, { ...local, F_r: -300 }).ratio, 0.75, 'negative load, negative limit');
  const magnitudes = compareVendor(nozzle, local, null);
  near(magnitudes.ratio, 0.75, 'no signs: smaller limit');
  assert.deepEqual(magnitudes.smallerLimitUsed, ['F_r']);
  // Through nozzleOf: blanks and non-positive limits are dropped, an unknown rule is max.
  const payload = { nodes: { A: { type: 'anchor', pos: [0, 0, 0], nozzle: { allowables: { F_r: 1000 }, allowablesNegative: { F_r: 400, V_L: -5 }, interaction: 'nope' } }, B: { type: 'anchor', pos: [1000, 0, 0] } }, segments: [{ id: 'S', startNode: 'A', endNode: 'B' }] };
  const n = nozzleOf('A', payload);
  assert.deepEqual(n.allowablesNegative, { F_r: 400 });
  assert.equal(n.interaction, 'max');
});

test('flange load sources: method, typed, shear x arm; each says what it is missing', () => {
  const local = { F_r: 100, V_L: 20, V_C: 30, M_L: 500, M_C: 700, M_T: 9 };
  assert.deepEqual(flangeLoads(nozzleFlangeOf({}), local), { F_r: 100, M_L: 500, M_C: 700 });
  assert.deepEqual(flangeLoads(nozzleFlangeOf({ loads: 'ARM', momentArm_in: 24 }), local), { F_r: 100, M_L: 720, M_C: 480 });
  assert.match(flangeLoads(nozzleFlangeOf({ loads: 'ARM' }), local).missing, /moment arm/);
  assert.deepEqual(flangeLoads(nozzleFlangeOf({ loads: 'TYPED', typed: { F_r: 1, M_L: 2, M_C: 3 } }), null), { F_r: 1, M_L: 2, M_C: 3 });
  assert.match(flangeLoads(nozzleFlangeOf({ loads: 'TYPED', typed: { F_r: 1 } }), local).missing, /typed loads/);
  const d = nozzleFlangeOf({ loads: 'X', gasket: 'Y', ratingClass: -1 });
  assert.deepEqual([d.loads, d.gasket, d.ratingClass, d.F_M], ['METHOD', 'SPIRAL_WOUND', 150, 1]);
  assert.equal(nozzleFlangeOf(null), null);
  // Typed G and rating win: G 10 in, 500 psi.
  const { payload, legResults } = lBend({ flange: { ratingClass: 300, G_in: 10, rating_psi: 500, designPress_psi: 100, gasket: 'RTJ' } });
  const f = runNozzleChecks({ ...payload, legResults }).checks[0].flange;
  assert.deepEqual([f.G_in, f.G_typed, f.rating_psi, f.rating_typed, f.gasketSource], [10, true, 500, true, 'typed']);
  near(f.allowableCapacity, Math.PI * 1000 * (2 * 500 - 100), 'typed capacity');
  // RTJ from the table when G is not typed: 6" class 300 R-45, pitch 8.3125 in.
  near(runNozzleChecks({ ...lBend({ flange: { ratingClass: 300, gasket: 'RTJ', designPress_psi: 100 } }).payload, legResults }).checks[0].flange.G_in, 8.3125, 'R-45', 1e-4);
});

test('a nozzle without a flange gives the same result as before S9a; a flange over its capacity fails the nozzle', () => {
  const { payload, legResults } = lBend({ vesselOD_in: 96, vesselThk_in: 0.75, allowables: { F_r: 1e6 } });
  const c = runNozzleChecks({ ...payload, legResults }).checks[0];
  assert.equal('flange' in c, false);
  assert.deepEqual(Object.keys(c.vendor), ['ratio', 'ratios', 'compared', 'status']);
  const big = lBend({ vesselOD_in: 96, vesselThk_in: 0.75, flange: { loads: 'TYPED', typed: { F_r: 1e5, M_L: 1e6, M_C: 1e6 }, designPress_psi: 100 } });
  const out = runNozzleChecks({ ...big.payload, legResults: big.legResults });
  assert.equal(out.checks[0].flange.status, 'EXCEEDS');
  assert.equal(out.checks[0].status, 'FAIL');
  assert.ok(out.diagnostics.some((d) => d.code === 'NOZZLE_CHECK_FAIL' && /flange Koves ratio/.test(d.message)));
});

test('old 3D Solver vessel flange: the typed nozzle loads when all three vendor loads are given, else shear x arm', () => {
  assert.equal(flangeFrom3DSolver({}), null);
  assert.deepEqual(flangeFrom3DSolver({ flangeClass: 300, designPress: 435, momentArm: 24, F_M: 1.2, gasketType: 'FLAT_RING' }, { F_r: 1 }),
    { ratingClass: 300, designPress_psi: 435, F_M: 1.2, gasket: 'FLAT_RING', loads: 'ARM', momentArm_in: 24 });
  assert.deepEqual(flangeFrom3DSolver({ flangeClass: 300 }, { F_r: 1, M_l: 2, M_c: 3 }), { ratingClass: 300, loads: 'METHOD' });
  assert.equal(flangeFrom3DSolver({}, { F_r: 1, M_l: 2, M_c: 3 }), null);
  // Vendor loads without flange data are kept on the nozzle as its typed loads (never dropped).
  const bare = pipeSolver3DToCalc3D({ ...pilot, vessel: { vendorNozzleLoads: { F_r: 1, M_l: 2, M_c: 3 } } }, 'GUIDED_CANTILEVER').nodeExtras.n1.nozzle;
  assert.deepEqual([bare.loadsFrom, bare.typedLoads, bare.flange], ['TYPED', { F_r: 1, M_L: 2, M_C: 3 }, undefined]);
  const { converted } = viaCalc(pilot, 'GUIDED_CANTILEVER');
  assert.ok(converted.notes.some((n) => /Flange data moved to that nozzle's flange screen, on shear x moment arm/.test(n)));
});

test('store: the flange merges field by field, flange: null removes it; Save and Open keep it', () => {
  const st = useAnalysisStore.getState();
  useAnalysisStore.setState({ nodes: { A: { type: 'anchor', pos: [0, 0, 0] } }, segments: [] });
  st.setAnchorNozzle('A', { vesselOD_in: 48, flange: { ratingClass: 300, typed: { F_r: 1 } } });
  st.setAnchorNozzle('A', { flange: { designPress_psi: 200, typed: { M_L: 2 } }, interaction: 'srss', allowablesNegative: { F_r: 10 } });
  const n = useAnalysisStore.getState().nodes.A.nozzle;
  assert.deepEqual(n.flange, { ratingClass: 300, designPress_psi: 200, typed: { F_r: 1, M_L: 2 } });
  assert.deepEqual([n.vesselOD_in, n.interaction, n.allowablesNegative], [48, 'srss', { F_r: 10 }]);
  const reopened = parseCalc3DProject(JSON.stringify(buildCalc3DProject(useAnalysisStore.getState())));
  assert.deepEqual(reopened.model.nodes.A.nozzle, n);
  st.setAnchorNozzle('A', { flange: null });
  assert.equal('flange' in useAnalysisStore.getState().nodes.A.nozzle, false);
  st.setAnchorNozzle('A', { vesselThk_in: 1 });
  assert.equal('flange' in useAnalysisStore.getState().nodes.A.nozzle, false);
});
