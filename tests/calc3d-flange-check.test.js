// Flange check (step S8a of docs/PLAN_3D_ONE_TAB_2026-12-10.md): gasket G by ASME VIII-1 App 2 from
// PCD's rows, the B16.5 rating, the Koves-style screen (UG-44(b) form) and the flange member forces
// from the PCD solvers. Gates are hand values; Load cases vs Flexibility is consistency only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogGasketG, gasketG, npsKey } from '../src/3d-analysis/flanges/gasketSeating.js';
import { flangeRating } from '../src/3d-analysis/flanges/flangeRating.js';
import { solveFlangeChecks } from '../src/3d-analysis/flanges/solveFlangeChecks.js';
import { DEFAULT_FLANGE_CHECK, applyFlangeEdit, normalizeFlangeCheck } from '../src/3d-analysis/model/flangeCheck.js';
import { loadPcdFlangeCatalog, resolveFlangePressureBasis } from '../src/core/pcd/pcdApi.js';
import { segmentMass } from '../src/3d-analysis/solvers/segmentMass.js';
import { memberSections } from '../src/3d-analysis/solvers/pcdLoadCaseRows.js';
import { applyWeightDefaults } from '../src/3d-analysis/solvers/weightDefaults.js';
import { TASKS } from '../src/3d-analysis/run/tasks.js';
import { buildCalc3DProject, parseCalc3DProject } from '../src/3d-analysis/project/calc3DProject.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { lastBackgroundRun } from '../src/3d-analysis/store/runAnalysis.js';
import { useAppStore } from '../src/store/appStore.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';
import { lookupGasketG } from '../src/calc-extended/db/gasketTable.js';

const near = (actual, expected, label, tol = 1e-6 * Math.max(1, Math.abs(expected))) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected}`);
const IN = 25.4, N_PER_LBF = 4.4482216152605, NMM_PER_INLBF = N_PER_LBF * IN;

test('G by App 2 Table 2-5.2 from PCD rows, by hand: 6" class 150 spiral wound, flat ring, ring joint; a narrow face', async () => {
  const catalog = await loadPcdFlangeCatalog();
  // Spiral wound: winding 182.6-209.6 mm inside the 215.9 mm raised face. N = 13.5, b0 = 6.75 mm = 0.26575 in > 1/4,
  // b = 0.5 sqrt(0.26575) in = 6.54695 mm, G = 209.6 - 2b = 196.5061 mm.
  const sw = catalogGasketG(catalog, { nps: 6, ratingClass: 150, type: 'SPIRAL_WOUND' });
  near(sw.G_mm, 209.6 - 2 * 0.5 * Math.sqrt(6.75 / IN) * IN, 'SW'); near(sw.G_mm, 196.5061, 'SW hand', 1e-3);
  // Flat ring 168-222 mm, cut at the 215.9 mm raised face: N = 23.95, b0 = 11.975 mm, G = 215.9 - 2(0.5 sqrt(0.471457) in) = 198.4597 mm.
  near(catalogGasketG(catalog, { nps: 6, ratingClass: 150, type: 'FLAT_RING' }).G_mm, 198.4597, 'flat ring', 1e-3);
  // Ring joint: class 150 6" takes R-43, pitch 7.625 in.
  const rtj = catalogGasketG(catalog, { nps: 6, ratingClass: 150, type: 'RTJ' });
  near(rtj.G_mm, 7.625 * IN, 'RTJ', 0.01); assert.match(rtj.source, /R-43/u);
  // 1/2" spiral wound: winding 0.75-1.25 in, b0 = 1/8 in <= 1/4, so G is the mean, 1.0 in.
  near(catalogGasketG(catalog, { nps: 0.5, ratingClass: 150, type: 'SPIRAL_WOUND' }).G_mm, 25.45, '1/2 SW', 0.01);
  assert.equal(gasketG({ type: 'FLAT_RING', contactOd_mm: 10, contactId_mm: 20 }), null);
  assert.deepEqual([npsKey(6), npsKey(0.5), npsKey(2.5), npsKey(3.3)], ['6', '0+1/2', '2+1/2', null]);
  assert.match(catalogGasketG(catalog, { nps: 3.5, ratingClass: 150, type: 'SPIRAL_WOUND' }).missing, /no ASME B16.20/u);
});

test('Pipe Solver reads the same App 2 G; the old raised-face G (8.5 in) read Koves capacity 1.33 times high for 6" class 150', async () => {
  const sw = catalogGasketG(await loadPcdFlangeCatalog(), { nps: 6, ratingClass: 150, type: 'SPIRAL_WOUND' });
  near(lookupGasketG(6, 150).G_in * IN, sw.G_mm, 'Pipe Solver table = 3D Calc catalog G');
  near(lookupGasketG(6, 150, 'RTJ').G_in, 7.625, 'RTJ R-43 pitch (stored in mm)', 1e-3);
  near((215.9 / sw.G_mm) ** 3, 1.3263, 'old / new capacity', 1e-3);
});

test('B16.5 Group 1.1 rating by hand: interpolation, the -20 to 100 °F band, and no carbon steel table for other metals', () => {
  const rate = (o) => flangeRating(resolveFlangePressureBasis, { material: 'CARBON STEEL', ...o });
  near(rate({ ratingClass: 150, temperature_F: 250 }).ratingPsi, 245, '250 °F: (260 + 230) / 2');
  near(rate({ ratingClass: 300, temperature_F: 70 }).ratingPsi, 740, '70 °F in the -20 to 100 band');
  near(rate({ ratingClass: 600, temperature_F: 450 }).ratingPsi, (1265 + 1205) / 2, 'class 600 at 450 °F');
  assert.equal(rate({ ratingClass: 900, temperature_F: 300 }).ratingPsi, null);
  const ss = flangeRating(resolveFlangePressureBasis, { ratingClass: 150, material: 'SS316', temperature_F: 300 });
  assert.equal(ss.ratingPsi, null); assert.match(ss.note, /type the rating/u);
  near(flangeRating(resolveFlangePressureBasis, { ratingClass: 150, material: 'SS316', temperature_F: 300, typed_psi: 275 }).ratingPsi, 275, 'typed');
});

// A cantilever: anchor at A, pipe 1000 mm, a 100 mm flange, pipe 1000 mm to a free end. 6" Sch 40, empty.
const pipe = { od_mm: 168.3, wall_mm: 7.11, materialDensity_kg_m3: 7850, material: 'CARBON STEEL' };
const node = (id, x) => [id, { id, point: { x_mm: x, y_mm: 0, z_mm: 0 } }];
const seg = (id, type, startNode, endNode, length_mm) => ({ id, type, startNode, endNode, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const cantilever = {
  nodes: Object.fromEntries([node('A', 0), node('B', 1000), node('C', 1100), node('D', 2100)]),
  segments: [seg('S1', 'PIPE', 'A', 'B', 1000), seg('F1', 'FLANGE', 'B', 'C', 100), seg('S2', 'PIPE', 'C', 'D', 1000)],
  supports: [{ id: 'SUP-A', nodeId: 'A', type: 'anchor', restraint: { x: true, y: true, z: true, rx: true, ry: true, rz: true } }],
};
const COLD = { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 0 };

test('a subdivided flange requires recovery from every piece of each case', async () => {
  const groups = new Map([['F1', ['F1~0', 'F1~1']]]);
  const recovery = (bendingResultantNmm) => ({ sectionRecovery: { sections: [{ axialN: 0, bendingResultantNmm, torsionNmm: 0 }] } });
  const elementResults = { 'F1~0': recovery(100) };
  const incomplete = memberSections({ elementResults }, ['F1'], groups);
  assert.deepEqual(incomplete, {});
  elementResults['F1~1'] = recovery(500);
  const complete = memberSections({ elementResults }, ['F1'], groups);
  assert.equal(complete.F1.bending_Nmm, 500);

  const settings = applyFlangeEdit(DEFAULT_FLANGE_CHECK, { segmentId: 'F1', G_mm: 5 * IN, rating_psi: 200 });
  const loadCaseRun = { status: 'CALCULATED', cases: [{ id: 'SUS', sections: complete }, { id: 'OPE', sections: incomplete }] };
  const result = await solveFlangeChecks(cantilever, { settings, loadCaseRun, temperature_F: 70 });
  assert.equal(result.status, 'PARTIAL');
  assert.deepEqual(result.rows[0].missing, ['forces unavailable in OPE']);
});

test('flange forces by statics on a cantilever, and the Koves ratio by hand with typed G and rating, every basis', async () => {
  const W2 = segmentMass(cantilever.segments[2]).knownWeight_N, WF = segmentMass(cantilever.segments[1]).knownWeight_N;
  const M = W2 * (100 + 500) + WF * 50; // N·mm at B, the flange end nearer the anchor
  const settings = applyFlangeEdit(applyFlangeEdit(DEFAULT_FLANGE_CHECK, { segmentId: 'F1', G_mm: 5 * IN }), { segmentId: 'F1', rating_psi: 200 });
  for (const basis of ['LOAD_CASES_PCD', 'FLEX_PCD', 'FRAME_PCD']) {
    const r = await solveFlangeChecks(cantilever, { settings: { ...settings, basis }, temperature_F: 70, pressure_MPa: 100 * 0.006894757293168, params: COLD });
    const row = r.rows[0], c = row.governing;
    near(c.M_Nm * 1000, M, `${basis} M`, 1e-6 * M); near(c.F_N, 0, `${basis} F`, 1e-6 * M / 1000);
    // (16 M + 4 F G) / (pi G^3 [(P_R - P_D) + P_R]), G = 5 in, P_R = 200, P_D = 100 psi
    near(c.ratio, (16 * M / NMM_PER_INLBF) / (Math.PI * 125 * 300), `${basis} Koves`, 1e-6);
    near(row.ptRatio, 0.5, 'P / P_R');
    assert.equal(row.status, 'WITHIN');
  }
});

test('BM-01: Load cases and Flexibility give the same flange forces (consistency, not independent)', async () => {
  loadMockModel(useAnalysisStore.getState(), 'bm01');
  const st = useAnalysisStore.getState();
  const model = applyWeightDefaults(useAppStore.getState().activeReportContext.input.model, st.weightDefaults).model;
  const run = (basis) => solveFlangeChecks(model, { settings: { basis }, temperature_F: st.params.designTemp_F, params: st.params });
  const [lc, fx] = await Promise.all([run('LOAD_CASES_PCD'), run('FLEX_PCD')]);
  assert.deepEqual(lc.rows.map((r) => r.segmentId), ['BM01-S03', 'BM01-S05', 'BM01-S14', 'BM01-S16']);
  for (const [i, r] of lc.rows.entries()) {
    const a = r.cases.find((c) => c.caseId === 'OPE'), b = fx.rows[i].cases.find((c) => c.caseId === 'OPE');
    near(a.M_Nm, b.M_Nm, `${r.segmentId} M`, 2e-3 * Math.abs(a.M_Nm)); near(a.F_N, b.F_N, `${r.segmentId} F`, 2e-3 * Math.abs(a.F_N));
    assert.equal(r.gasket, 'SPIRAL_WOUND'); assert.equal(r.classAssumed, true);
  }
});

test('settings: defaults, edits, save and open', () => {
  assert.deepEqual(normalizeFlangeCheck(null), { basis: 'LOAD_CASES_PCD', gasket: 'SPIRAL_WOUND', F_M: 1, perFlange: {} });
  const notes = [];
  assert.equal(normalizeFlangeCheck({ basis: 'NOPE' }, notes).basis, 'LOAD_CASES_PCD'); assert.equal(notes.length, 1);
  let s = applyFlangeEdit(null, { segmentId: 'F1', gasket: 'RTJ' });
  s = applyFlangeEdit(s, { segmentId: 'F1', G_mm: 150 });
  assert.deepEqual(s.perFlange, { F1: { gasket: 'RTJ', G_mm: 150 } });
  assert.deepEqual(applyFlangeEdit(s, { segmentId: 'F1', gasket: null, G_mm: null }).perFlange, {});
  const saved = JSON.parse(JSON.stringify(buildCalc3DProject({ nodes: {}, segments: [], params: {}, flangeCheck: s })));
  assert.deepEqual(parseCalc3DProject(saved).flangeCheck, s);
});

test('the default static worker fills BM-01 flange checks, and a model without flanges clears them', async () => {
  assert.equal(typeof TASKS['pcd-flange-check'], 'function');
  loadMockModel(useAnalysisStore.getState(), 'bm01');
  assert.equal(useAnalysisStore.getState().flangeChecks.pending, true);
  await lastBackgroundRun();
  const done = useAnalysisStore.getState().flangeChecks;
  assert.equal(done.rows.length, 4); assert.ok(Number.isFinite(done.maxRatio));
  loadMockModel(useAnalysisStore.getState(), 'l-bend');
  assert.equal(useAnalysisStore.getState().flangeChecks, null);
});

test('WT-01 S-13: each flange is rated at its own segment design pressure and temperature', async () => {
  const withDesign = { ...cantilever, segments: cantilever.segments.map((s) => (s.id === 'F1' ? { ...s, operating: { designPressure_barg: 15, designTemperature_C: 250 } } : s)) };
  const settings = applyFlangeEdit(DEFAULT_FLANGE_CHECK, { segmentId: 'F1', G_mm: 5 * IN });
  const r = await solveFlangeChecks(withDesign, { settings, temperature_F: 70, pressure_MPa: 0, params: COLD });
  const row = r.rows[0];
  near(row.pressure_psi, 15 * 14.503773773020923, 'segment design pressure in psi');
  near(row.temperature_F, 482, 'segment design temperature in °F');
  assert.equal(row.pressureSource, 'segment design pressure'); assert.equal(row.temperatureSource, 'segment design temperature');
  const atAmbient = flangeRating(resolveFlangePressureBasis, { ratingClass: 150, material: pipe.material, temperature_F: 70 }).ratingPsi;
  assert.ok(row.rating_psi < atAmbient, `rating at 482 °F (${row.rating_psi}) is below the ambient rating (${atAmbient})`);
  near(row.ptRatio, row.pressure_psi / row.rating_psi, 'P/T ratio uses the design pressure');
  assert.equal(row.status, 'EXCEEDS', '15 barg at 250 °C is over Class 150 Group 1.1');
  // Without segment design values the case values are used, as before.
  const plain = (await solveFlangeChecks(cantilever, { settings, temperature_F: 70, pressure_MPa: 0, params: COLD })).rows[0];
  assert.equal(plain.pressure_psi, 0); assert.equal(plain.pressureSource, 'load-case pressure'); assert.equal(plain.temperature_F, 70);
});
