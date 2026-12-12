import assert from 'node:assert/strict';
import test from 'node:test';
import { PCD_UPSTREAM, runPcdSolver } from '../src/core/pcd/pcdApi.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { appendixProjectInput } from '../src/3d-analysis/benchmarks/appendixSFrame.js';
import { buildCaepipeProblem2Project } from '../src/3d-analysis/benchmarks/caepipeProblem2Project.js';
import { loadCaseInput, solvePcdLoadCases } from '../src/3d-analysis/solvers/pcdLoadCases.js';

function near(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${actual} within ${tolerance} of ${expected}`);
}

test('CAEPIPE Problem 2 compares the published stations with the equivalent tee stiffness', async () => {
  const result = await runTaskInline('pcd-caepipe-problem-2-benchmark');
  assert.equal(result.pcdCommit, PCD_UPSTREAM.commit);
  assert.equal(result.checks.length, 317);
  assert.ok(result.residualMax < 0.01);
  near(result.massKg, 29994 / 9.80665, 1);

  const check = (group, label) => result.checks.find(row => row.group === group && row.label === label);
  for (const [id, expected, tolerance] of [['FX', 2967, 30], ['FY', -5270, 40], ['FZ', 1168, 15]]) {
    const row = check('Pump suction', `OPE 50 ${id}`);
    assert.equal(row.expected, expected);
    near(row.actual, expected, tolerance);
  }
  const mz = check('Pump suction', 'OPE 50 MZ');
  assert.equal(mz.expected, -1652);
  near(mz.actual, mz.expected, 75);
  near(check('Hangers', 'OPE 20B upward load').actual, 13200, 5);
  near(check('Hangers', 'OPE 115B upward load').actual, 5420, 20);
  near(check('Movements', 'OPE 20B DZ').actual, -21.367, 0.002);
  assert.equal(check('Movements', 'OPE 105 DX').expected, -0.897);
  near(check('Movements', 'OPE 45 RZ').actual, -0.044, 0.0025);
  near(check('Member end loads', 'OPE 40-45 · 45 FY').actual, 4097, 200);
  near(check('Flange bending', 'OPE flange 25').actual, 8488, 100);
});

test('the saved canvas applies both load zones, tapers the reducer and preserves the valve bore', () => {
  const project = JSON.parse(JSON.stringify(buildCaepipeProblem2Project()));
  const { model, options } = appendixProjectInput(project, 'CAEPIPE Problem 2');
  const input = loadCaseInput(model, options);
  const raw = runPcdSolver(input.solverId, { geometry: input.geometry, cases: input.cases, baseSettings: input.baseSettings });
  const member = (caseId, key) => raw.results.cases[caseId].frame.results.elementResults[key];
  for (const id of ['5-10', '115B-120A']) assert.equal(member('SUS', id).thermalStrain, 0);
  near(member('OPE', '5-10').thermalStrain, 0.0027715, 0.000001);
  near(member('OPE', '115B-120A').thermalStrain, (260 - 21.11) * 17.46e-6, 1e-10);
  assert.equal(member('OPE', '5-10').pressure.internalMPa, 1);
  assert.equal(member('OPE', '115B-120A').pressure.internalMPa, 3.2);
  const taper = member('OPE', '40-45').recoverySection.taper;
  assert.equal(taper.start.od, 273.05);
  assert.equal(taper.end.od, 219.07);
  const valve = member('OPE', '25-30').recoverySection;
  near(valve.odMm - 2 * valve.nominalWallMm, 273.05 - 2 * 9.271, 1e-8);
  assert.equal(model.segments.filter(s => s.type === 'FLANGE' && s.length_mm === 0).length, 5);
  const branch = input.geometry.segments.filter(s => s.id.startsWith('35-100'));
  const branchInertia = Math.PI / 64 * (168.27 ** 4 - (168.27 - 2 * 7.112) ** 4);
  const equivalentEI = 195122 * branchInertia * 1400 / (2.44 * (168.27 - 7.112));
  assert.ok(branch.length > 0);
  for (const part of branch) near(part.meta.componentStiffness.EIz_Nmm2, equivalentEI, 0.01);

  const loads = solvePcdLoadCases(model, { ...options, equipment: project.equipmentConfig });
  const native = raw.results.cases.OPE.frame.results.nodeResults['50'].reaction;
  const equipment = loads.equipmentLoads.connections['Pump suction'].records.OPE.wrench;
  for (const [i, value] of [...equipment.forceN, ...equipment.momentNmm].entries()) near(value, -native[i], 0.001);
});

test('pump MZ follows the last pipe rotation and changes when the tee stiffness is omitted', () => {
  const project = buildCaepipeProblem2Project();
  const { model, options } = appendixProjectInput(project, 'CAEPIPE Problem 2');
  const uniformModel = {
    ...model,
    segments: model.segments.map(({ componentStiffness: _stiffness, ...segment }) => segment),
  };
  const solve = input => solvePcdLoadCases(input, { ...options, equipment: project.equipmentConfig });
  const corrected = solve(model);
  const uniform = solve(uniformModel);
  const momentNm = result => result.equipmentLoads.connections['Pump suction'].records.OPE.wrench.momentNmm[2] / 1000;
  near(momentNm(uniform), -946.03, 0.05);
  near(momentNm(corrected), -1584.61, 0.05);

  const od = 219.07, wall = 8.1788, length = 2100;
  const polarInertia = Math.PI / 32 * (od ** 4 - (od - 2 * wall) ** 4);
  const torsionalRate = (195122 / (2 * (1 + 0.3))) * polarInertia / length / 1000;
  for (const result of [uniform, corrected]) {
    const rotation = result.cases.find(c => c.id === 'OPE').nodeDisplacements['45'].rz_rad;
    near(momentNm(result), torsionalRate * rotation, 1e-6);
  }
  near(torsionalRate * (-0.044 * Math.PI / 180), -1652, 4);
});
