// S5a: E and expansion from PCD's material curves, on the B31.3 basis (src/3d-analysis/model/materialBasis.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { PCD_MATERIAL_MODULUS, PCD_MATERIAL_EXPANSION } from '../src/core/pcd/pcdApi.js';
import {
  heatParamsOf, hotModulusRatio, materialCurveKey, meanAlpha_in_in_F, modulusAt_psi, resolveMaterialBasis,
} from '../src/3d-analysis/model/materialBasis.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { lastBackgroundRun, lastCodeStressRun, lastNozzleRun } from '../src/3d-analysis/store/runAnalysis.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';
import { buildCalc3DProject, parseCalc3DProject } from '../src/3d-analysis/project/calc3DProject.js';
import { buildErrorCheck } from '../src/3d-analysis/model/errorCheck.js';
import { segmentThermalStrains } from '../src/3d-analysis/model/lineTemperatures.js';
import { solvePcdLoadCases } from '../src/3d-analysis/solvers/pcdLoadCases.js';
import { solveNozzleFrameLoads } from '../src/3d-analysis/solvers/nozzleFrameLoads.js';

const CS = 'Carbon steels, C ≤ 0.3%', SS = 'Austenitic steels (TP304, 310, 316, 321, 347)';
const CS_EXPANSION = 'Carbon Steel Carbon-Moly-Low-Chrome (Through 3Cr-Mo)';
const st = () => useAnalysisStore.getState();
const near = (a, b, tol = 1e-9, label = '') => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${label} ${a} vs ${b}`);
const settle = async () => { for (let i = 0; i < 3; i += 1) await Promise.allSettled([lastBackgroundRun(), lastCodeStressRun(), lastNozzleRun()]); };
// Each test starts from the curves and the default temperatures.
const reset = () => {
  st().setLoadCases({ install: { value: 70, unit: 'F' }, operating: { value: 450, unit: 'F' } });
  loadMockModel(st(), 'l-bend');
  st().useMaterialCurves();
};

test('Ea, Em and the mean alpha are PCD table values for every material that has them', () => {
  const at = (table, key, T) => table.values[key][table.temperatures.indexOf(T)];
  let checked = 0;
  for (const name of Object.keys(PCD_MATERIAL_MODULUS.values)) {
    if (at(PCD_MATERIAL_MODULUS, name, 70) === null) continue;
    const basis = resolveMaterialBasis(name, 70, 400);
    near(basis.Ea_psi, at(PCD_MATERIAL_MODULUS, name, 70) * 1e6, 1e-12, name);
    const Em = at(PCD_MATERIAL_MODULUS, name, 400);
    if (Em !== null) near(basis.Em_psi, Em * 1e6, 1e-12, name);
    checked += 1;
  }
  assert.equal(checked, 35); // 47 rows less 12 empty category headings
  // Carbon steel 70 to 400 °F: 2.70 in per 100 ft in the table.
  near(meanAlpha_in_in_F(CS, 70, 400) * 330 * 1200, at(PCD_MATERIAL_EXPANSION, CS_EXPANSION, 400), 1e-12);
  // From a cold installation the strain is the difference of the two table values, not alpha from 70 °F.
  near(meanAlpha_in_in_F(CS, 0, 400) * 400 * 1200, 2.70 - at(PCD_MATERIAL_EXPANSION, CS_EXPANSION, 0), 1e-12);
  // Between rows: linear (450 °F is midway between 27.7 and 27.3 Msi).
  near(modulusAt_psi(CS, 450), 27.5e6, 1e-12);
});

test('grade names find their curve; a material PCD lacks uses carbon steel and says so', () => {
  for (const name of ['A106-B', 'Carbon Steel', 'A333-6']) assert.equal(materialCurveKey(name), CS, name);
  assert.equal(materialCurveKey('A312 TP304L'), SS);
  const p11 = resolveMaterialBasis('A335 P11', 70, 450);
  assert.equal(p11.Ea_psi, 29.5e6);
  assert.match(p11.warnings.E, /A335 P11.*carbon steel is used/);
  assert.match(p11.warnings.alpha, /no expansion curve/);
  // N06600 has E but no expansion curve: only expansion falls back.
  const inconel = resolveMaterialBasis('Alloy N06600', 70, 450);
  assert.equal(inconel.Ea_psi, 31e6);
  assert.equal(inconel.warnings.E, undefined);
  assert.ok(inconel.warnings.alpha);
  // Nothing covers 3000 °F: no number, never a zero.
  assert.equal(resolveMaterialBasis(CS, 70, 3000).alpha_in_in_F, null);
});

test('hand check: carbon steel L-bend, every stress and heat load scales by Ea·alpha over the old 27e6·6.72e-6', async () => {
  reset();
  st().setSolveMode('FULL'); await settle();
  const alpha = 3.16 / 1200 / 380; // 450 °F table value 3.16 in/100 ft
  near(st().params.E_psi, 29.5e6); near(st().params.alpha_in_in_F, alpha);
  const read = () => ({ leg: Math.max(...st().legResults.map((l) => l.Sb_psi)),
    ...Object.fromEntries(st().codeStress.code.map((c) => [c.id, Math.max(...c.rows.map((r) => r.stress_MPa))])) });
  const now = read();
  st().setParams({ E_psi: 27e6, alpha_in_in_F: 6.72e-6 }); await settle();
  const old = read(), factor = (29.5e6 * alpha) / (27e6 * 6.72e-6);
  near(now.leg / old.leg, factor, 1e-6, 'per leg');
  near(now.EXP / old.EXP, factor, 1e-6, 'S_E');
  near(now.SUS / old.SUS, 1, 1e-6, 'sustained stress does not depend on E');
  reset(); await settle();
});

test('a temperature change moves alpha and Em, not Ea; a stainless pipe takes its own curve', () => {
  reset();
  st().setLoadCases({ operating: { value: 600, unit: 'F' } });
  near(st().params.alpha_in_in_F, 4.60 / 1200 / 530);
  assert.equal(st().params.E_psi, 29.5e6);
  near(hotModulusRatio(st().params), 26.7 / 29.5);
  st().updateSegmentProperty([st().segments[0].id], { material: 'A312 TP304L' });
  assert.equal(st().params.E_psi, 28.3e6);
  near(st().params.alpha_in_in_F, 6.24 / 1200 / 530);
  reset();
});

test('a typed value stays through a temperature change and a re-send, until the curves are asked for', () => {
  reset();
  st().setParams({ E_psi: 28e6 });
  assert.deepEqual([st().params.materialBasis.E, st().params.materialBasis.alpha], ['TYPED', 'CURVES']);
  assert.equal(hotModulusRatio(st().params), null, 'no Em/Ea for a typed E');
  st().setLoadCases({ operating: { value: 600, unit: 'F' } });
  assert.equal(st().params.E_psi, 28e6);
  near(st().params.alpha_in_in_F, 4.60 / 1200 / 530, 1e-9, 'alpha still follows the curve');
  loadMockModel(st(), '3d-route');
  assert.equal(st().params.E_psi, 28e6, 'same material: the typed value stays');
  st().useMaterialCurves();
  assert.deepEqual([st().params.E_psi, st().params.materialBasis.E], [29.5e6, 'CURVES']);
  reset();
});

test('saved files: an old file keeps its numbers, a new one keeps its basis', () => {
  reset();
  const saved = JSON.parse(JSON.stringify(buildCalc3DProject(st())));
  assert.ok(st().loadCalc3DProject(parseCalc3DProject(JSON.stringify(saved))));
  assert.deepEqual(st().params.materialBasis, saved.params.materialBasis);
  const old = JSON.parse(JSON.stringify(saved));
  delete old.params.materialBasis;
  Object.assign(old.params, { E_psi: 27e6, alpha_in_in_F: 6.72e-6 });
  assert.ok(st().loadCalc3DProject(parseCalc3DProject(JSON.stringify(old))));
  assert.deepEqual([st().params.E_psi, st().params.alpha_in_in_F, st().params.materialBasis.E], [27e6, 6.72e-6, 'FILE']);
  st().setLoadCases({ operating: { value: 600, unit: 'F' } });
  assert.equal(st().params.alpha_in_in_F, 6.72e-6, 'a file value does not move with temperature');
  st().setLoadCases({ operating: { value: 450, unit: 'F' } });
  loadMockModel(st(), 'l-bend');
  assert.equal(st().params.E_psi, 29.5e6, 'a new sketch does not inherit the last file');
  reset();
});

// A 6 m guided cantilever: heat pushes axially on the far anchor, so the reaction is E·A·alpha·dT.
const OD = 168.3, WALL = 7.11, AREA = (Math.PI / 4) * (OD ** 2 - (OD - 2 * WALL) ** 2);
const straight = () => ({
  nodes: { A: { id: 'A', point: { x_mm: 0, y_mm: 0, z_mm: 0 } }, B: { id: 'B', point: { x_mm: 6000, y_mm: 0, z_mm: 0 } } },
  segments: [{ id: 'S1', type: 'PIPE', startNode: 'A', endNode: 'B', length_mm: 6000, pipe: { od_mm: OD, wall_mm: WALL, materialDensity_kg_m3: 7850 }, contents: { fluidDensity_kg_m3: 0 }, insulation: {}, component: {}, operating: {} }],
  supports: ['A', 'B'].map((id) => ({ id: `SUP-${id}`, nodeId: id, type: 'anchor', restraint: { x: true, y: true, z: true } })),
});

test('hot reaction = weight part + heat part × Em/Ea, in load cases and the nozzle frame', () => {
  const params = heatParamsOf({ E_psi: 29.5e6, alpha_in_in_F: 3.16 / 1200 / 380, deltaT_F: 380, materialBasis: { E: 'CURVES', alpha: 'CURVES', material: CS, Em_psi: 27.5e6, warnings: [] } });
  const ratio = 27.5 / 29.5, heat = 29.5e6 * 0.006894757293168 * AREA * (3.16 / 1200);
  const run = solvePcdLoadCases(straight(), { params: { ...params, installTemp_F: 70 } });
  const row = run.hotReactions.rows.find((r) => r.supportId === 'SUP-B'), sus = run.cases.find((c) => c.id === 'SUS').rows.find((r) => r.supportId === 'SUP-B');
  near(Math.abs(row.F_N.X), heat * ratio, 1e-6, 'axial');
  near(row.F_N.Z, sus.F_N.Z, 1e-6, 'weight does not scale');
  near(Math.abs(run.anchors.B.operating.F_N.X), heat, 1e-6, 'the OPE load stays on Ea');
  near(Math.abs(run.anchors.B.hot.F_N.X), heat * ratio, 1e-6);
  const frame = solveNozzleFrameLoads(straight(), { params });
  near(Math.abs(frame.anchors.B.hot.F_N.X), heat * ratio, 1e-6, 'nozzle frame');
  near(frame.anchors.B.hot.F_N.Z, frame.anchors.B.operating.F_N.Z, 1e-6);
  // A typed E has no Em, so no hot reactions are shown.
  assert.equal(solvePcdLoadCases(straight(), { params: { E_psi: 29.5e6, alpha_in_in_F: 6.9e-6, deltaT_F: 380 } }).hotReactions, undefined);
});

test('a member with its own temperature takes alpha at that temperature', () => {
  const model = straight();
  model.segments[0].operating = { temperature_C: (600 - 32) * 5 / 9 };
  const params = { E_psi: 29.5e6, alpha_in_in_F: 3.16 / 1200 / 380, deltaT_F: 380, installTemp_F: 70 };
  const axial = (extra) => Math.abs(solvePcdLoadCases(model, { params: { ...params, ...extra } }).anchors.B.operating.F_N.X);
  const EA = 29.5e6 * 0.006894757293168 * AREA;
  near(axial({ expansionMaterial: CS }), EA * 4.60 / 1200, 1e-6, 'from the curve at 600 °F');
  near(axial({}), EA * (3.16 / 1200 / 380) * 530, 1e-6, 'a typed alpha is used as typed');
  const { strains } = segmentThermalStrains([{ id: 'L', material: 'A106-B', operating: { designTemperature_C: (600 - 32) * 5 / 9 } }], { installTemp_F: 70 });
  near(strains.L, 4.60 / 1200, 1e-9, 'per-line basis');
});

test('the error check names a missing curve and mixed materials', () => {
  reset();
  const codes = () => buildErrorCheck(st()).groups.map((g) => g.code);
  assert.ok(!codes().some((c) => c.startsWith('MATERIAL')), codes().join());
  st().updateSegmentProperty([st().segments[0].id], { material: 'A335 P11' });
  assert.ok(codes().includes('MATERIAL_CURVE_MISSING'));
  assert.ok(codes().includes('MATERIALS_SHARE_ONE_E'));
  reset();
});
