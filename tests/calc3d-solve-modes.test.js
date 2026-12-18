// Solve modes (owner, 2026-12-18): each mode equals the old method combination, with the same numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';
import { lastBackgroundRun, lastNozzleRun, lastFlangeRun, lastCodeStressRun } from '../src/3d-analysis/store/runAnalysis.js';
import { SOLVE_MODES, solveModeOf, solveModePatch } from '../src/3d-analysis/methods/solveModes.js';
import { BEAM_ELEMENT_FEA_SETTINGS, usesBeamElementFEA } from '../src/3d-analysis/model/solverWorkflow.js';
import { CALC_METHODS } from '../src/core/solvers/gc3d/calcMethods.js';
import { SUPPORT_LOAD_METHODS } from '../src/3d-analysis/solvers/supportLoadMethods.js';
import { NOZZLE_LOAD_BASES } from '../src/3d-analysis/solvers/nozzleLoadBases.js';
import { FLANGE_BASES } from '../src/3d-analysis/model/flangeCheck.js';
import { buildCalc3DProject, parseCalc3DProject } from '../src/3d-analysis/project/calc3DProject.js';

const store = () => useAnalysisStore.getState();
const settled = () => Promise.all([lastBackgroundRun, lastNozzleRun, lastFlangeRun, lastCodeStressRun].map((last) => last()));
const RESULTS = ['legResults', 'nodeResults', 'overallResult', 'supportLoads', 'nozzleChecks', 'flangeChecks', 'codeStress', 'lumpedResult'];
const results = () => JSON.parse(JSON.stringify(Object.fromEntries(RESULTS.map((k) => [k, store()[k] ?? null]))));
const methods = () => ({ calcMethod: store().calcMethod, supportLoadMethod: store().supportLoadMethod, nozzleLoadBasis: store().nozzleLoadBasis,
  flangeBasis: store().flangeCheck.basis, activeSolver: store().activeSolver, forceConvention: store().forceConvention, ignoreShortDrops: store().ignoreShortDrops });

function open(mock) {
  loadMockModel(store(), mock);
  if (mock === 'l-bend') store().setAnchorNozzle('C', { vesselOD_in: 96, vesselThk_in: 0.75 });
}
/** The old way: each dropdown on its own. */
function oldCombination(settings) {
  store().setCalcMethod(settings.calcMethod);
  store().setSupportLoadMethod(settings.supportLoadMethod);
  store().setNozzleLoadBasis(settings.nozzleLoadBasis);
  store().setFlangeCheck({ basis: settings.flangeBasis });
  store().setForceConvention(settings.forceConvention);
}

test('every mode names real methods; Full analysis is the old Beam-element FEA preset', () => {
  for (const mode of SOLVE_MODES) assert.equal(mode.settings.forceConvention, '12EI', `${mode.id} fixes the default force convention`);
  const ids = { calcMethod: CALC_METHODS, supportLoadMethod: SUPPORT_LOAD_METHODS, nozzleLoadBasis: NOZZLE_LOAD_BASES, flangeBasis: FLANGE_BASES };
  for (const mode of SOLVE_MODES) for (const [key, list] of Object.entries(ids)) assert.ok(list.some((m) => m.id === mode.settings[key]), `${mode.id} ${key}`);
  const full = SOLVE_MODES.find((m) => m.id === 'FULL').settings;
  for (const [key, value] of Object.entries(BEAM_ELEMENT_FEA_SETTINGS)) assert.equal(full[key], value);
  assert.equal(full.flangeBasis, 'LOAD_CASES_PCD');
  assert.equal(new Set(SOLVE_MODES.map((m) => JSON.stringify(m.settings))).size, SOLVE_MODES.length, 'no two modes are the same');
});

test('a new model starts on Full analysis; the old FEA check agrees', () => {
  open('l-bend');
  assert.equal(solveModeOf(store()), 'FULL');
  assert.equal(usesBeamElementFEA(store()), true);
  store().setSupportLoadMethod('EQUAL_SHARE');
  assert.equal(solveModeOf(store()), 'CUSTOM');
  assert.equal(usesBeamElementFEA(store()), false);
});

for (const mock of ['l-bend', '3d-route', 'bm01']) {
  for (const mode of SOLVE_MODES) {
    test(`${mock}: ${mode.label} gives the same methods and numbers as the old dropdowns`, async () => {
      open(mock);
      oldCombination(mode.settings);
      await settled();
      const before = { methods: methods(), results: results() };
      assert.equal(solveModeOf(store()), mode.id);
      for (const key of ['supportLoads', 'legResults']) assert.ok(JSON.stringify(before.results[key] ?? null).length > 40, `${key} has numbers to compare`);
      if (mode.settings.calcMethod === 'CODE_PCD') assert.ok(before.results.codeStress?.status === 'done' && before.results.codeStress.code.length, 'code stress ran');

      open(mock);
      oldCombination({ calcMethod: 'LUMPED_GUIDED_CANTILEVER', supportLoadMethod: 'EQUAL_SHARE', nozzleLoadBasis: 'METHOD', flangeBasis: 'FRAME_PCD', forceConvention: '3EI' });
      assert.equal(solveModeOf(store()), 'CUSTOM');
      store().setSolveMode(mode.id);
      await settled();
      const after = { methods: methods(), results: results() };
      assert.deepEqual(after.methods, before.methods);
      assert.deepEqual(after.results, before.results);
      assert.equal(solveModeOf(store()), mode.id);
    });
  }
}

test('Custom keeps every method; picking it changes no setting and no result', async () => {
  open('l-bend');
  store().setSolveMode('FULL');
  await settled();
  const before = { methods: methods(), results: results(), revision: store().analysisRevision };
  store().setSolveMode('CUSTOM');
  assert.equal(store().solveModeCustom, true);
  assert.deepEqual(methods(), before.methods);
  assert.equal(store().analysisRevision, before.revision, 'no re-run');
  store().setSolveMode('FULL');
  assert.equal(store().solveModeCustom, false);
  assert.equal(store().analysisRevision, before.revision, 'already Full: no re-run');
  assert.equal(solveModePatch(store(), 'CUSTOM'), null);
  assert.equal(solveModePatch(store(), 'NOPE'), null);
});

test('one undo step per mode change', () => {
  open('l-bend');
  store().setSolveMode('QUICK');
  assert.equal(solveModeOf(store()), 'QUICK');
  store().undo();
  assert.equal(solveModeOf(store()), 'FULL');
});

test('Save/Open: a file opens on the mode its methods match, else Custom', () => {
  for (const id of ['QUICK', 'SECOND', 'FULL']) {
    open('l-bend');
    store().setSolveMode(id);
    const file = buildCalc3DProject(store());
    open('3d-route');
    store().loadCalc3DProject(parseCalc3DProject(JSON.stringify(file)));
    assert.equal(solveModeOf(store()), id);
  }
  open('l-bend');
  store().setSolveMode('QUICK');
  store().setSupportLoadMethod('FRAME');
  const file = buildCalc3DProject(store());
  open('3d-route');
  store().loadCalc3DProject(parseCalc3DProject(JSON.stringify(file)));
  assert.equal(solveModeOf(store()), 'CUSTOM');
  assert.equal(store().supportLoadMethod, 'FRAME');
});
