// Modes (PCD) (step S10 of docs/PLAN_3D_ONE_TAB_2026-12-10.md): PipeComponentData's linear modes
// on the 3D Calc model, in Advanced. Gates are hand formulas for beams (Blevins, Table 8-1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { solvePcdModes, meshForModes, MODES_METHOD_ID } from '../src/3d-analysis/solvers/pcdModal.js';
import { segmentMass } from '../src/3d-analysis/solvers/segmentMass.js';
import { normalizeModes, DEFAULT_MODES } from '../src/3d-analysis/model/modesSettings.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { buildCalc3DProject, parseCalc3DProject } from '../src/3d-analysis/project/calc3DProject.js';
import { create3DSimplifiedReport, create3DSimplifiedReportMarkdown } from '../src/3d-analysis/reporting/create3DSimplifiedReport.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';

const OD = 168.3, T = 7.11, MPA_PER_PSI = 0.006894757293168;
const pipe = { od_mm: OD, wall_mm: T, materialDensity_kg_m3: 7850 }; // 6" Sch 40, empty, bare
const seg = (id, startNode, endNode, length_mm) => ({ id, type: 'PIPE', startNode, endNode, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const node = (id, x) => [id, { id, point: { x_mm: x, y_mm: 0, z_mm: 0 } }];
const ALL = { x: true, y: true, z: true, rx: true, ry: true, rz: true };
const params = { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 0 };
const E = params.E_psi * MPA_PER_PSI, ro = OD / 2, ri = ro - T, I = (Math.PI / 4) * (ro ** 4 - ri ** 4);
const m = segmentMass(seg('w', 'a', 'b', 1000)).knownMass_kg; // kg/m
const L = 3000, base = Math.sqrt((E * 1e6 * I * 1e-12) / (m * (L / 1000) ** 4)); // sqrt(EI / m L^4), SI
const near = (actual, expected, label, rel = 1e-4) => assert.ok(Math.abs(actual - expected) <= rel * Math.abs(expected), `${label}: ${actual} vs ${expected}`);
const span = (supports) => ({ nodes: Object.fromEntries([node('A', 0), node('B', L)]), segments: [seg('S1', 'A', 'B', L)], supports });
const cantilever = () => span([{ id: 'SUP-A', nodeId: 'A', type: 'anchor', restraint: ALL }]);
const simple = () => span([
  { id: 'SUP-A', nodeId: 'A', type: 'rest', restraint: { x: true, y: true, z: true, rx: true } },
  { id: 'SUP-B', nodeId: 'B', type: 'rest', restraint: { y: true, z: true } },
]);

test('cantilever, one 3 m segment: f1 and f2 by hand (1.8751^2, 4.6941^2 over 2 pi)', () => {
  const run = solvePcdModes(cantilever(), { params, count: 4 });
  assert.equal(run.methodId, MODES_METHOD_ID);
  assert.equal(run.status, 'CALCULATED');
  near(run.modes[0].frequencyHz, (1.875104 ** 2 / (2 * Math.PI)) * base, 'f1'); // 18.054 Hz
  near(run.modes[1].frequencyHz, run.modes[0].frequencyHz, 'f1 in the other plane');
  near(run.modes[2].frequencyHz, (4.694091 ** 2 / (2 * Math.PI)) * base, 'f2'); // 113.14 Hz
  near(run.totalMassKg, m * L / 1000, 'total mass', 1e-9);
  near(run.modes[0].periodSec, 1 / run.modes[0].frequencyHz, 'period', 1e-12);
  assert.ok(!run.warnings.some((w) => /~\d+: /.test(w)), 'no per-piece notes');
  assert.equal(run.warnings.length, new Set(run.warnings).size, 'each note once');
});

test('simply supported span on rests: f1 = (pi/2) sqrt(EI/mL^4), f2 = 4 f1, mode 1 effective mass (8/pi^2) mL', () => {
  const run = solvePcdModes(simple(), { params, count: 4 });
  assert.equal(run.status, 'CALCULATED');
  near(run.modes[0].frequencyHz, (Math.PI / 2) * base, 'f1'); // 50.68 Hz
  near(run.modes[2].frequencyHz, 4 * run.modes[0].frequencyHz, 'f2', 5e-4); // 202.74 vs 202.72 Hz: 10 elements of 300 mm
  // Modes 1 and 2 are the same shape in Y and in Z: together they carry (8/pi^2) mL in each.
  const pair = (a) => run.modes[0].effectiveMassPct[a] + run.modes[1].effectiveMassPct[a];
  near(pair('Y'), (100 * 8) / Math.PI ** 2, 'Y %', 1e-3);
  near(pair('Z'), (100 * 8) / Math.PI ** 2, 'Z %', 1e-3);
  assert.equal(run.lowModes.length, 0);
});

test('the low-frequency limit flags modes below it (4 Hz by default, set per project)', () => {
  assert.deepEqual(DEFAULT_MODES, { count: 6, lowFrequencyHz: 4 });
  const run = solvePcdModes(cantilever(), { params, count: 4, lowFrequencyHz: 20 });
  assert.deepEqual(run.lowModes, [1, 2]);
  assert.match(run.warnings[0], /^Modes 1, 2 below 20 Hz/);
  assert.deepEqual(normalizeModes({ count: 0, lowFrequencyHz: -1 }), DEFAULT_MODES);
  assert.deepEqual(normalizeModes({ count: 80, lowFrequencyHz: 2.5 }), { count: 50, lowFrequencyHz: 2.5 });
});

test('the modal mesh cuts straight pipe only and keeps the mass', () => {
  const geometry = { nodes: [{ id: 'A', x: 0, y: 0, z: 0, meta: {} }, { id: 'B', x: 1000, y: 0, z: 0, meta: {} }],
    segments: [{ id: 'P', type: 'PIPE', startNodeId: 'A', endNodeId: 'B', meta: { massKg: 10 } }, { id: 'E', type: 'ELBOW', startNodeId: 'B', endNodeId: 'A', meta: { massKg: 2 } }] };
  const out = meshForModes(geometry);
  assert.equal(out.segments.filter((s) => s.type === 'PIPE').length, 4); // at least 4 pieces
  assert.equal(out.segments.filter((s) => s.type === 'ELBOW').length, 1);
  near(out.segments.reduce((s, g) => s + g.meta.massKg, 0), 12, 'mass', 1e-12);
});

test('no pipe: UNDEFINED with a plain word', () => {
  const run = solvePcdModes({ nodes: {}, segments: [], supports: [] });
  assert.equal(run.status, 'UNDEFINED');
  assert.deepEqual(run.warnings, ['No pipe in the model.']);
});

test('the worker task gives the same modes', async () => {
  const direct = solvePcdModes(cantilever(), { params, count: 2 });
  const task = await runTaskInline('pcd-modes', { model: cantilever(), options: { params, count: 2 } });
  assert.deepEqual(task.modes.map((x) => x.frequencyHz), direct.modes.map((x) => x.frequencyHz));
});

test('3D Calc: Run modes on the L-bend mock, settings saved and opened, report table', async () => {
  const store = useAnalysisStore;
  loadMockModel(store.getState(), 'l-bend');
  store.getState().setModes({ count: 8, lowFrequencyHz: 5 });
  await store.getState().runModes();
  const r = store.getState().modesResult;
  assert.equal(r.status, 'CALCULATED');
  assert.equal(r.revision, store.getState().analysisRevision);
  assert.equal(r.modes.length, 8);
  assert.ok(!r.warnings.some((w) => /^\S*~\S*: /.test(w)), 'no per-piece or per-arc notes');
  assert.equal(r.warnings.filter((w) => /Poisson/.test(w)).length, 1, 'the Poisson note once');
  for (let i = 1; i < r.modes.length; i += 1) {
    assert.ok(r.modes[i].frequencyHz >= r.modes[i - 1].frequencyHz, 'modes in order');
    for (const a of ['X', 'Y', 'Z']) assert.ok(r.modes[i].cumulativePct[a] >= r.modes[i - 1].cumulativePct[a] - 1e-9 && r.modes[i].cumulativePct[a] <= 100 + 1e-9, `cumulative ${a}`);
  }
  const saved = parseCalc3DProject(JSON.parse(JSON.stringify(buildCalc3DProject(store.getState()))));
  assert.deepEqual(saved.modes, { count: 8, lowFrequencyHz: 5 });
  assert.deepEqual(parseCalc3DProject({ ...buildCalc3DProject(store.getState()), modes: undefined }).modes, DEFAULT_MODES);
  const report = create3DSimplifiedReport({ model: { segments: [], nodes: {} }, modes: r });
  assert.equal(report.modesTable.rows.length, 8);
  assert.ok(report.methodIds.includes(MODES_METHOD_ID));
  assert.match(create3DSimplifiedReportMarkdown(report), /## Modes \(PCD, Advanced\)/);
  assert.equal(create3DSimplifiedReport({ model: { segments: [], nodes: {} } }).modesTable, undefined);
});
