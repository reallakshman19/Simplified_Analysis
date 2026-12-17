import assert from 'node:assert/strict';
import test from 'node:test';
import { PCD_UPSTREAM } from '../src/core/pcd/pcdApi.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { appendixProjectInput } from '../src/3d-analysis/benchmarks/appendixSFrame.js';
import { buildCaesarTutorialAProject } from '../src/3d-analysis/benchmarks/caesarTutorialAProject.js';
import { TUTORIAL_A_UNITS } from '../src/3d-analysis/benchmarks/caesarTutorialAInput.js';
import { solvePcdLoadCases } from '../src/3d-analysis/solvers/pcdLoadCases.js';
import { solvedSpringCase } from '../src/3d-analysis/professional/springAid.js';
import { applySupportEdit } from '../src/3d-analysis/store/supportEdits.js';

const near = (actual, expected, tolerance) => assert.ok(Math.abs(actual - expected) <= tolerance,
  `Expected ${actual} within ${tolerance} of ${expected}`);

test('CAESAR II Tutorial A compares a published installed and operating state', async () => {
  const result = await runTaskInline('pcd-caesar-tutorial-a-benchmark');
  assert.equal(result.pcdCommit, PCD_UPSTREAM.commit);
  assert.equal(result.checks.length, 143);
  assert.ok(result.frameResidualMax < 0.1);
  assert.deepEqual(result.contact.map(({ caseId, actual }) => [caseId, actual]),
    [['SUS', 'Bearing'], ['OPE', 'Lifted off']]);

  const close = (label, reference, tolerance) => {
    const check = result.checks.find(row => row.label === label);
    assert.equal(check.expected, reference, label);
    assert.ok(Math.abs(check.difference) <= tolerance, label + ': ' + check.actual);
  };
  close('OPE 28 DY', 0.7502, 0.003);
  close('OPE 35 DY', 0.1323, 0.003);
  close('SUS 35 FY', -740, 3);
  close('OPE 28 FY', -1209, 3);
  close('OPE 5 MZ', -5905.3, 120);
  close('SUS 40 · 35-40', 1591.4, 25);
  close('EXP node 10 · header max', 16004.9, 450);
  close('SUS 10 · 5-10', 1137.9, 12);
  close('SUS 10 · 10-603', 1104.5, 75);
});

test('the published CAESAR bending at node 10 follows from pump loads and full SIFs', () => {
  // CAESAR SUS report at node 5: FX 22 lbf, FZ −11 lbf, MX −77.8 and MZ 597.2 ft·lbf.
  // Between 5 and 10, weight is axial, so only the nozzle shears change those bending moments.
  const pipeOdIn = 8.625, corrodedIdIn = pipeOdIn - 2 * (0.322 - 0.0313), spanIn = 24;
  const sectionModulusIn3 = Math.PI * (pipeOdIn ** 4 - corrodedIdIn ** 4) / (32 * pipeOdIn);
  const inPlaneMoment = 597.2 * 12 + 22 * spanIn;
  const outOfPlaneMoment = -77.8 * 12 + 11 * spanIn;
  const fullSifBending = Math.hypot(1.996 * inPlaneMoment, 2.328 * outOfPlaneMoment) / sectionModulusIn3;
  near(fullSifBending, 1006.2, 0.3);
  near(0.75 * fullSifBending, 754.6, 0.1);
});

test('the serialized canvas sample reproduces the benchmark frame, including spring preload', async () => {
  const project = JSON.parse(JSON.stringify(buildCaesarTutorialAProject()));
  const { model, options } = appendixProjectInput(project, 'Tutorial A');
  const result = solvePcdLoadCases(model, { ...options, equipment: project.equipmentConfig });
  const reference = await runTaskInline('pcd-caesar-tutorial-a-benchmark');
  const calculated = (label) => reference.checks.find(row => row.label === label).actual;
  const { IN, LBF } = TUTORIAL_A_UNITS;
  const [sus, ope] = result.cases;
  const at = (frame, id) => frame.rows.find(row => row.nodeId === id);

  assert.ok(result.cases.every(frame => frame.contactConverged));
  assert.equal(at(sus, '35').state, 'holding');
  assert.equal(at(ope, '35').state, 'lifted off');
  near(ope.nodeDisplacements['35'].dy_mm / IN, calculated('OPE 35 DY'), 0.00001);
  near(-at(sus, '35').F_N.Y / LBF, calculated('SUS 35 FY'), 0.001);
  near(-at(ope, '28').F_N.Y / LBF, calculated('OPE 28 FY'), 0.001);
  near(result.anchors['5'].operating.M_inlbf.X / 12, calculated('OPE 5 MX'), 0.001);
  assert.ok(result.code.every(category => category.rows.some(row => row.segmentId === '28-30')));
  const hanger = solvedSpringCase({ loadCases: result }, '28', 'Y');
  near(hanger.cold_N / LBF, -calculated('SUS 28 FY'), 0.001);
  near(hanger.hot_N / LBF, -calculated('OPE 28 FY'), 0.001);
  near(hanger.travel_mm, 19.04634, 0.001);
  near(hanger.variationPct, 16.12647, 0.001);
  const pump = result.equipmentLoads.connections['Pump discharge'].records;
  for (const id of ['SUS', 'OPE']) {
    const { forceN, momentNmm } = pump[id].wrench;
    for (const [index, axis] of ['X', 'Y', 'Z'].entries()) {
      near(forceN[index] / LBF, calculated(`${id} 5 F${axis}`), 0.001);
      near(momentNmm[index] / (12 * IN * LBF), calculated(`${id} 5 M${axis}`), 0.001);
    }
  }
});

test('the variable spring hanger preset retains spring mechanics and has its own display mounting', () => {
  const spring = { type: 'spring', spring_N_per_mm: 50, spring_preload_N: 5000 };
  const hanger = applySupportEdit(spring, { type: 'spring-hanger', supportTag: ' SH-1 ' });
  assert.equal(hanger.type, 'spring');
  assert.equal(hanger.springMount, 'hanger');
  assert.equal(hanger.supportTag, 'SH-1');
  assert.equal(hanger.spring_N_per_mm, 50);
  assert.equal(hanger.spring_preload_N, 5000);
  assert.equal(applySupportEdit(hanger, { type: 'spring' }).springMount, undefined);
});

test('Tutorial A canvas applies the saved multiplier to primary bending only', () => {
  const project = buildCaesarTutorialAProject();
  const run = (sustainedSifMultiplier) => {
    const { model, options } = appendixProjectInput({
      ...project, codeBasis: { ...project.codeBasis, sustainedSifMultiplier },
    }, 'Tutorial A');
    return solvePcdLoadCases(model, { ...options, occasional: { enabled: true, gx: 0.1 } });
  };
  const reduced = run(0.75), full = run(1);
  const row = (result, category, id) => result.code.find(c => c.id === category).rows.find(r => r.segmentId === id);
  const peakPiece = (result, category, id, zone) => row(result, category, id).pieces
    .filter(piece => piece.zone === zone).reduce((peak, piece) => piece.stress_MPa > peak.stress_MPa ? piece : peak);
  for (const category of ['SUS', 'OCC']) {
    for (const [member, zone] of [['5-10', 'bend'], ['28-30', 'elbow']]) {
      const reducedPiece = peakPiece(reduced, category, member, zone), fullPiece = peakPiece(full, category, member, zone);
      near(reducedPiece.sif, 0.75 * fullPiece.sif, 1e-8);
      assert.ok(fullPiece.stress_MPa > reducedPiece.stress_MPa);
    }
  }
  near(row(reduced, 'SUS', '5-10').stress_MPa / TUTORIAL_A_UNITS.PSI, 820.77, 0.02);
  near(row(full, 'SUS', '5-10').stress_MPa / TUTORIAL_A_UNITS.PSI, 1050.41, 0.02);
  assert.deepEqual(full.code.find(c => c.id === 'EXP'), reduced.code.find(c => c.id === 'EXP'));
  assert.deepEqual(full.cases, reduced.cases);
  assert.deepEqual(full.anchors, reduced.anchors);
});
