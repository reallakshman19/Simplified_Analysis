import test from 'node:test';
import assert from 'node:assert/strict';
import { calcKovesFlange, runExtendedSolver } from './ExtendedSolver.js';
import { run2DScreeningSolver } from './run2DScreeningSolver.js';
import { formatUnit } from '../utils/units.js';
import { L_Bend_GM, MultiPlane_10Leg_GM } from '../mocks/mock-data.js';
import {
  buildPipeSolverProjectSnapshot,
  detectPipeSolverProjectVariant,
  parseAndValidatePipeSolverProject,
} from '../project/pipeSolverProjectCodec.js';
import { useExtendedStore } from '../store/useExtendedStore.js';
import { usePipeRackStore } from '../../piperack/store/usePipeRackStore.js';

function closeTo(actual, expected, tol = 1e-4, label = 'value') {
  assert.ok(Math.abs(actual - expected) <= tol, `${label}: expected ${expected} ± ${tol}, got ${actual}`);
}

test('ExtendedSolver calculates 10-leg GM with short drop ignored and SCREENING_ONLY when vendor loads omitted', () => {
  const results = runExtendedSolver(MultiPlane_10Leg_GM);

  assert.ok(results.meta.shortDropsIgnored > 0);
  closeTo(results.meta.e, 0.0182, 1e-6, 'e');
  closeTo(results.meta.E, 28300000, 1, 'E');
  assert.equal(results.meta.OD, 8.625);
  closeTo(results.meta.I_eff, 72.48924, 1e-4, 'I_eff');

  const xRes = results.axes.X;
  assert.equal(Math.abs(xRes.netDiff), 50);
  assert.equal(xRes.bendingLeg, 67);
  closeTo(xRes.delta, 0.91, 1e-4, 'X delta');
  assert.ok(xRes.force > 0);
  assert.equal(xRes.status, 'PASS');

  const yRes = results.axes.Y;
  assert.equal(Math.abs(yRes.netDiff), 30);
  assert.equal(yRes.bendingLeg, 77);
  closeTo(yRes.delta, 0.546, 1e-4, 'Y delta');
  assert.ok(yRes.force > 0);
  assert.equal(yRes.status, 'PASS');

  const zRes = results.axes.Z;
  assert.equal(Math.abs(zRes.netDiff), 1);
  closeTo(zRes.delta, 0.0182, 1e-4, 'Z delta');
  assert.equal(zRes.status, 'PASS');

  // Unverified piping screening reactions never earn Koves PASS or overall PASSED
  assert.equal(results.mist.status, 'NOT_QUALIFIED');
  assert.equal(results.flange.status, 'SCREENING_ONLY');
  assert.equal(results.flange.isQualified, false);
  assert.equal(results.flange.loadSource, 'PIPING_FLEXIBILITY_SCREENING');
  assert.equal(results.status, 'SCREENING_ONLY');

  // Explicit balanced vendor loads qualify to PASSED
  const qualified = runExtendedSolver({
    ...MultiPlane_10Leg_GM,
    vessel: { ...MultiPlane_10Leg_GM.vessel, vendorNozzleLoads: { F_r: 1000, M_l: 2000, M_c: 3000 } },
  });
  assert.equal(qualified.mist.status, 'PASS');
  assert.equal(qualified.flange.status, 'PASS');
  assert.equal(qualified.flange.isQualified, true);
  assert.equal(qualified.status, 'PASSED');
});

test('ExtendedSolver reduces I_eff with corrosion & mill tolerance and stays continuous at NPS 16 Sch 40', () => {
  const gmWithCorrosion = structuredClone(MultiPlane_10Leg_GM);
  gmWithCorrosion.inputs.corrosionAllowance = 0.125;
  gmWithCorrosion.inputs.millTolerance = 12.5;

  const corroded = runExtendedSolver(gmWithCorrosion);
  assert.ok(corroded.meta.I_eff < 72.48924);
  assert.ok(corroded.axes.X.force < 30);

  // NPS 16 Sch 40 (OD=16, t=0.5) must produce identical I_eff=731.942 whether ca/mt omitted or 0/0 (F1)
  const omitted = runExtendedSolver({
    ...L_Bend_GM,
    inputs: { material: 'Carbon Steel', pipeSize: 16, schedule: '40', tOperate: 300 },
    vessel: { flangeCheckApplicable: false },
  });
  const explicitZero = runExtendedSolver({
    ...L_Bend_GM,
    inputs: { material: 'Carbon Steel', pipeSize: 16, schedule: '40', tOperate: 300, corrosionAllowance: 0, millTolerance: 0 },
    vessel: { flangeCheckApplicable: false },
  });
  closeTo(omitted.meta.I_eff, 731.9420009, 1e-4, 'NPS 16 omitted I_eff');
  closeTo(explicitZero.meta.I_eff, omitted.meta.I_eff, 1e-9, 'NPS 16 explicit zero I_eff');
  closeTo(explicitZero.axes.X.force, omitted.axes.X.force, 1e-9, 'NPS 16 continuous Fx');
});

test('ExtendedSolver applies tInstall differential thermal strain and cold B31.3 contraction (F2)', () => {
  const zeroDiff = runExtendedSolver({
    ...L_Bend_GM,
    inputs: { ...L_Bend_GM.inputs, tInstall: 300, tOperate: 300 },
    vessel: { flangeCheckApplicable: false },
  });
  assert.equal(zeroDiff.status, 'SCREENING_ONLY');
  closeTo(zeroDiff.axes.X.delta, 0, 1e-9, 'tInstall == tOperate delta');
  closeTo(zeroDiff.axes.X.force, 0, 1e-9, 'tInstall == tOperate Fx');

  const cold = runExtendedSolver({
    ...L_Bend_GM,
    inputs: { ...L_Bend_GM.inputs, tInstall: 70, tOperate: -50 },
    vessel: { flangeCheckApplicable: false },
  });
  assert.equal(cold.status, 'SCREENING_ONLY');
  closeTo(cold.meta.e, -0.0084, 1e-6, 'ASME B31.3 C-1 contraction at -50 F');
  assert.ok(cold.axes.X.delta < 0);
  assert.ok(cold.axes.X.force < 0);

  const badInstall = runExtendedSolver({
    ...L_Bend_GM,
    inputs: { ...L_Bend_GM.inputs, tInstall: -500, tOperate: 300 },
    vessel: { flangeCheckApplicable: false },
  });
  assert.equal(badInstall.status, 'NOT_QUALIFIED');
  assert.equal(badInstall.diagnostics[0].code, 'EXT_INSTALL_TEMPERATURE_OUT_OF_RANGE');
});

test('MIST and Koves prevent negative force/moment sign cancellation (F3)', () => {
  const posLoads = { F_r: 25000, M_l: 200000, M_c: 0 };
  const negLoads = { F_r: -25000, M_l: -200000, M_c: -0 };
  const posRes = runExtendedSolver({
    ...L_Bend_GM,
    vessel: { ...L_Bend_GM.vessel, vendorNozzleLoads: posLoads },
  });
  const negRes = runExtendedSolver({
    ...L_Bend_GM,
    vessel: { ...L_Bend_GM.vessel, vendorNozzleLoads: negLoads },
  });

  closeTo(negRes.flange.equivalentLoad, posRes.flange.equivalentLoad, 1e-6, 'Koves eqLoad invariant to sign');
  closeTo(negRes.mist.interactionRatio, posRes.mist.interactionRatio, 1e-9, 'MIST ratio invariant to sign');
  assert.equal(negRes.flange.status, 'FAIL');
  assert.equal(negRes.status, 'FAILED');

  const kovesNeg = calcKovesFlange({ M_E: 200000, F_E: -25000, G: 10.625, P_D: 435, P_R: 655, F_M: 1 });
  assert.equal(kovesNeg.status, 'FAILED');
  assert.equal(kovesNeg.results.equivalentLoad, 4262500);
});

test('2D Screening Solver uses solveSimplified2D Kellogg U-Loop & Z-Shape and codec distinguishes config/workspace (F5, F7)', () => {
  const uLoop = run2DScreeningSolver({
    shape: 'U-Loop',
    geometry: { L: 100, W: 10, H: 16 },
    inputs: { ...L_Bend_GM.inputs, frictionFactor: 0.3 },
    constraints: { maxStress: 20000 },
    methodology: '2D_BUNDLE',
  });
  assert.equal(uLoop.methodId, 'SIMPLIFIED_2D_LOOP_OR_MULTI_LEG');
  assert.ok(uLoop.simplified2D?.results?.stats?.Ix > 0);
  closeTo(uLoop.axes.X.stress, 6164.1924283, 1e-3, 'Kellogg U-loop max_stress');
  assert.ok(uLoop.axes.Y.force > 0, 'Kellogg U-loop guide reaction Fz should populate axes.Y.force');
  closeTo(uLoop.axes.Y.force, uLoop.simplified2D.results.stats.Fz, 1e-6, 'Kellogg U-loop guide reaction parity');
  assert.equal(formatUnit('Metric', 'moment', 1000, 2), '112.98');

  assert.equal(detectPipeSolverProjectVariant({ activeSubTab: 'workspace', analysisPayload: null, pipeRackLines: [] }), 'workspace');
  assert.equal(detectPipeSolverProjectVariant({ activeSubTab: 'config', analysisPayload: null, pipeRackLines: [] }), null);
  assert.equal(detectPipeSolverProjectVariant({ extended: { activeSubTab: 'workspace' } }), 'workspace');
  assert.equal(detectPipeSolverProjectVariant({ extended: { activeSubTab: 'config' } }), null);

  const workspaceSnap = buildPipeSolverProjectSnapshot({
    extendedState: { ...useExtendedStore.getState(), activeSubTab: 'workspace' },
    pipeRackState: usePipeRackStore.getState(),
  });
  assert.equal(workspaceSnap.projectVariant, 'workspace');
  assert.equal(workspaceSnap.activeSubTab, 'workspace');
  const parsedWorkspace = parseAndValidatePipeSolverProject(JSON.stringify(workspaceSnap));
  assert.equal(parsedWorkspace.projectVariant, 'workspace');
  assert.equal(parsedWorkspace.activeSubTab, 'workspace');
});
