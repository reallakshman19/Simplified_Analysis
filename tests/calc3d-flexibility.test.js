// Flexibility (PCD) (step S7 of docs/PLAN_3D_ONE_TAB_2026-12-10.md): PipeComponentData's force-method
// solver on the Load cases (PCD) inputs. Gates are hand formulas; agreement with the other PCD
// solvers is reported as consistency only (they share PCD's property code).
import test from 'node:test';
import assert from 'node:assert/strict';
import { solvePcdFlexibility, FLEX_METHOD_ID } from '../src/3d-analysis/solvers/pcdFlexibility.js';
import { loadCaseInput, solvePcdLoadCases } from '../src/3d-analysis/solvers/pcdLoadCases.js';
import { appDElbow } from '../src/3d-analysis/solvers/pcdArcs.js';
import { solveLoadCaseSupportLoads } from '../src/3d-analysis/solvers/loadCaseSupportLoads.js';
import { solvePcdFrameSupportLoads } from '../src/3d-analysis/solvers/pcdFrameSupportLoads.js';
import { segmentMass } from '../src/3d-analysis/solvers/segmentMass.js';
import { applyWeightDefaults } from '../src/3d-analysis/solvers/weightDefaults.js';
import { runPcdSolver } from '../src/core/pcd/pcdApi.js';
import { supportLoadOptionsOf } from '../src/3d-analysis/store/supportLoadOptions.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { findMethod } from '../src/3d-analysis/methods/registry.js';
import { NOZZLE_BASIS_TASKS } from '../src/3d-analysis/solvers/nozzleLoadBases.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { MOCK_MODELS, loadMockModel } from '../src/3d-analysis/mockModels.js';

const OD = 168.3, T = 7.11, MPA_PER_PSI = 0.006894757293168, R6 = 1.5 * 6 * 25.4;
const pipe = { od_mm: OD, wall_mm: T, materialDensity_kg_m3: 7850 }; // 6" Sch 40, empty, bare
const node = (id, x, y = 0, z = 0) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, startNode, endNode, length_mm) => ({ id, type: 'PIPE', startNode, endNode, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const ALL = { x: true, y: true, z: true, rx: true, ry: true, rz: true };
const anchor = (nodeId) => ({ id: `SUP-${nodeId}`, nodeId, type: 'anchor', restraint: ALL });
const rest = (nodeId, restraint) => ({ id: `SUP-${nodeId}`, nodeId, type: 'rest', restraint });
const COLD = { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 0 };
const E = COLD.E_psi * MPA_PER_PSI, G = E / 2.6, ro = OD / 2, ri = ro - T;
const I = (Math.PI / 4) * (ro ** 4 - ri ** 4), A = Math.PI * (ro ** 2 - ri ** 2);
const w = segmentMass(seg('w', 'a', 'b', 1000)).knownWeight_N / 1000; // N/mm
const near = (actual, expected, label, tol = 1e-6 * Math.max(1, Math.abs(expected))) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected}`);
const sus = (run, id) => run.cases.find((c) => c.id === 'SUS').rows.find((r) => r.supportId === id);
const threeRests = (L1, L2) => ({
  nodes: Object.fromEntries([node('A', 0), node('B', L1), node('C', L1 + L2)]),
  segments: [seg('S1', 'A', 'B', L1), seg('S2', 'B', 'C', L2)],
  supports: [rest('A', { x: true, y: true, z: true, rx: true }), rest('B', { y: true, z: true }), rest('C', { z: true })],
});

test('two equal spans on rests: 3/8, 10/8, 3/8 wL (hand)', () => {
  const L = 5000, run = solvePcdFlexibility(threeRests(L, L), { params: COLD });
  assert.equal(run.methodId, FLEX_METHOD_ID);
  near(sus(run, 'SUP-A').F_N.Z, (3 / 8) * w * L, 'A'); near(sus(run, 'SUP-B').F_N.Z, (10 / 8) * w * L, 'B'); near(sus(run, 'SUP-C').F_N.Z, (3 / 8) * w * L, 'C');
  assert.deepEqual(run.pullDowns, []);
});

test('8 m + 2 m on rests: the model needs C to pull down w L2/2 + M_B/L2 (three-moment by hand); warned, pointed to Load cases', () => {
  const L1 = 8000, L2 = 2000, MB = -(w * (L1 ** 3 + L2 ** 3)) / (8 * (L1 + L2));
  const run = solvePcdFlexibility(threeRests(L1, L2), { params: COLD });
  near(sus(run, 'SUP-C').F_N.Z, (w * L2) / 2 + MB / L2, 'C');
  assert.ok(sus(run, 'SUP-C').F_N.Z < 0);
  assert.deepEqual(run.pullDowns.map((p) => `${p.caseId} ${p.supportId}`), ['SUS SUP-C', 'OPE SUP-C']);
  const loads = solveLoadCaseSupportLoads(threeRests(L1, L2), { cases: { params: COLD }, solver: 'FLEXIBILITY' });
  const warn = loads.diagnostics.find((d) => d.code === 'SUPPORT_LOAD_FLEX_PULLS_DOWN');
  assert.match(warn.message, /A rest cannot, so the pipe lifts off there; Load cases \(PCD\) gives the loads with lift-off/u);
  assert.equal(loads.supportReactions.find((s) => s.nodeId === 'C').pullsDown, true);
  // Load cases (PCD), with contact, lets C lift off.
  assert.equal(solveLoadCaseSupportLoads(threeRests(L1, L2), { cases: { params: COLD } }).supportReactions.find((s) => s.nodeId === 'C').released, true);
});

test('restrained thermal: pipe between two anchors pushes E A alpha dT (hand)', () => {
  const heat = { ...COLD, deltaT_F: 200 };
  const model = { nodes: Object.fromEntries([node('A', 0), node('B', 5000)]), segments: [seg('S1', 'A', 'B', 5000)], supports: [anchor('A'), anchor('B')] };
  const run = solvePcdFlexibility(model, { params: heat });
  const ope = run.cases.find((c) => c.id === 'OPE').rows[0];
  near(ope.F_N.X - sus(run, 'SUP-A').F_N.X, E * A * heat.alpha_in_in_F * heat.deltaT_F, 'E A alpha dT');
});

test('cantilever round a 90° LR elbow: the true arc matches the unit-load hand integral (in and out of plane)', () => {
  const L1 = 3000, L2 = 2000, f = appDElbow(pipe, R6), q = Math.PI / 2;
  const model = { nodes: Object.fromEntries([node('A', 0), node('B', L1), node('C', L1, L2)]), segments: [seg('S1', 'A', 'B', L1), seg('S2', 'B', 'C', L2)], supports: [anchor('A')] };
  const tip = (load) => {
    const input = loadCaseInput(model, { params: COLD, twoWayRests: true });
    const baseSettings = { ...input.baseSettings, accelerationMmS2: [0, 0, 0], nodeOverrides: { C: { loads: load } } };
    return runPcdSolver('physical-flexibility-cases', { geometry: input.geometry, cases: [input.cases[0]], ranges: [], baseSettings }).results.cases.SUS.frame.results.nodeResults.C.displacement;
  };
  const integrate = (pieces) => pieces.reduce((d, { len, terms }) => {
    for (let j = 0; j < 20000; j += 1) { const [mb, mt, n, k] = terms((j + 0.5) / 20000); d += ((mb ** 2 * k) / (E * I) + mt ** 2 / (G * 2 * I) + n ** 2 / (E * A)) * (len / 20000); }
    return d;
  }, 0);
  const arc = (s) => [L1 - R6 + R6 * Math.sin(q * s), R6 - R6 * Math.cos(q * s)], tan = (s) => [Math.cos(q * s), Math.sin(q * s)];
  const inPlane = integrate([{ len: L1 - R6, terms: () => [L2, 0, 1, 1] }, { len: R6 * q, terms: (s) => [L2 - arc(s)[1], 0, tan(s)[0], f.k] }, { len: L2 - R6, terms: (s) => [(L2 - R6) * (1 - s), 0, 0, 1] }]);
  const outPlane = integrate([
    { len: L1 - R6, terms: (s) => [L1 - s * (L1 - R6), L2, 0, 1] },
    { len: R6 * q, terms: (s) => { const [x, y] = arc(s), [mx, my] = [L2 - y, -(L1 - x)], [tx, ty] = tan(s); return [mx * ty - my * tx, mx * tx + my * ty, 0, f.k]; } },
    { len: L2 - R6, terms: (s) => [(L2 - R6) * (1 - s), 0, 0, 1] },
  ]);
  near(tip({ x: 1 })[0], inPlane, 'in plane', 1e-6 * inPlane);
  near(tip({ z: 1 })[2], outPlane, 'out of plane', 1e-6 * outPlane);
});

test('every mock: rests are never dropped; SUS = Frame (PCD) with sharp corners; Load cases with two-way rests agrees (consistency)', () => {
  for (const mock of MOCK_MODELS) {
    loadMockModel(useAnalysisStore.getState(), mock.id);
    const s = useAnalysisStore.getState(), raw = useAppStore.getState().activeReportContext.input.model;
    const model = s.weightDefaults?.enabled ? applyWeightDefaults(raw, s.weightDefaults).model : raw;
    const frame = solvePcdFrameSupportLoads(model, { verticalAxis: s.verticalAxis });
    // Match the weight frame's modulus so the pipe and springs have the same relative stiffness.
    const options = { verticalAxis: s.verticalAxis, pressureAxialBasis: 'MEMBRANE_ONLY',
      params: { ...s.params, E_psi: frame.frame.modulusMPa / MPA_PER_PSI }, elbows: 'CHORDS' };
    // Explicit arcs remain curved with the CHORDS setting. Use the same frame formulation
    // for strict parity on those models and the consistency tolerance below for the force method.
    const run = model.segments.some((segment) => segment.raw?.arc)
      ? solvePcdLoadCases(model, { ...options, twoWayRests: true })
      : solvePcdFlexibility(model, options);
    if (frame.status === 'UNDEFINED' || run.status === 'UNDEFINED') continue;
    for (const r of frame.supportReactions) near(sus(run, r.supportId).F_N[s.verticalAxis], r.knownReaction_N, `${mock.id} ${r.supportId}`, 1e-6 * Math.max(1, Math.abs(r.knownReaction_N)) + 1e-6);
    const arcs = solvePcdFlexibility(model, { verticalAxis: s.verticalAxis, pressureAxialBasis: 'MEMBRANE_ONLY', params: s.params });
    const size = Math.max(1, ...arcs.consistency.rows.map((r) => r.F_N));
    assert.ok(arcs.consistency.maxDF_N <= 2e-3 * size, `${mock.id}: ${arcs.consistency.maxDF_N} N of ${size} N`);
  }
});

test('wiring: Solver group, cases passed, worker task, nozzle basis', async () => {
  assert.equal(findMethod('supportLoad', 'FLEX_PCD').group, 'Solver');
  const opts = supportLoadOptionsOf({ supportLoadMethod: 'FLEX_PCD', verticalAxis: 'Z', params: COLD, loadCases: null });
  assert.equal(opts.cases.elbows, 'ARCS');
  const out = await runTaskInline('pcd-flex-support-loads', { model: threeRests(5000, 5000), options: opts });
  assert.equal(out.methodId, FLEX_METHOD_ID);
  near(out.supportReactions.find((x) => x.nodeId === 'B').reaction_N, (10 / 8) * w * 5000, 'B via the worker task');
  assert.equal(NOZZLE_BASIS_TASKS.FLEX_PCD, 'pcd-flex-nozzle-loads');
  const nozzle = await runTaskInline('pcd-flex-nozzle-loads', { model: threeRests(5000, 5000), options: { verticalAxis: 'Z', params: COLD } });
  assert.equal(nozzle.basis, 'FLEXIBILITY_PCD_OPE');
  assert.equal(nozzle.consistency, undefined);
});
