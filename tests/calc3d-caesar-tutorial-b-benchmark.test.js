import assert from 'node:assert/strict';
import test from 'node:test';
import { PCD_UPSTREAM } from '../src/core/pcd/pcdApi.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { appendixProjectInput } from '../src/3d-analysis/benchmarks/appendixSFrame.js';
import { buildCaesarTutorialBProject } from '../src/3d-analysis/benchmarks/caesarTutorialBProject.js';
import { solvePcdLoadCases } from '../src/3d-analysis/solvers/pcdLoadCases.js';
import { applySupportEdit } from '../src/3d-analysis/store/supportEdits.js';

function near(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${actual} within ${tolerance} of ${expected}`);
}

test('Tutorial B canvas cases reproduce the published pump, hanger and contact changes', async () => {
  const result = await runTaskInline('pcd-caesar-tutorial-b-benchmark');
  assert.equal(result.pcdCommit, PCD_UPSTREAM.commit);
  const at = (rows, label, id) => rows.find(row => row.label === label).values.find(row => row.id === id);
  const check = (rows, label, id, published, tolerance) => {
    const { reference, actual } = at(rows, label, id);
    assert.equal(reference, published);
    near(actual, published, tolerance);
  };
  for (const [axis, value, tolerance] of [['FX', 136, 3], ['FY', -206, 2], ['FZ', -235, 4],
    ['MX', -2755, 60], ['MY', -1540, 60], ['MZ', 1520, 50]]) {
    check(result.pump, `OPE ${axis}`, 'B3', value, tolerance);
  }
  check(result.pump, 'SUS FY', 'B3', 337, 3);
  check(result.pump, 'OPE FZ', 'B2', -747, 20);
  check(result.pump, 'OPE MZ', 'B2', -300, 10);
  check(result.hanger, 'OPE load', 'B2', 904, 5);
  check(result.hanger, 'SUS load', 'B3', 2540, 1);
  check(result.hanger, 'OPE load', 'B3', 2202, 1);
  near(at(result.contacts, 'OPE node 35', 'A').actual.clearanceIn, 0.1323, 0.002);
  assert.equal(at(result.contacts, 'OPE node 35', 'A').actual.state, 'lifted off');
  assert.equal(at(result.contacts, 'OPE node 35', 'B2').actual.state, 'holding');
  assert.equal(at(result.contacts, 'OPE node 35', 'B3').actual.state, 'no rest');
  assert.equal(at(result.contacts, 'OPE node 33', 'B3').actual.state, 'holding');
  assert.ok(at(result.contacts, 'OPE node 33', 'B3').actual.forceLbf > at(result.contacts, 'SUS node 33', 'B3').actual.forceLbf);
  assert.equal(at(result.contacts, 'OPE node 140', 'B3').reference, null);
});

test('a saved flexible anchor applies travel to the spring base and reports the combined reaction', () => {
  const project = JSON.parse(JSON.stringify(buildCaesarTutorialBProject()));
  const { model, options } = appendixProjectInput(project, 'Tutorial B3');
  const vessel = model.supports.find(s => s.nodeId === '40');
  const equipment = { connections: [{ id: 'Vessel', nodeId: '40', combinations: [{ id: 'OPE', terms: [{ frameCase: 'OPE', factor: 1 }] }] }] };
  const result = solvePcdLoadCases(model, { ...options, equipment });
  const [sus, ope] = result.cases;
  for (const [frame, baseZ] of [[sus, 0], [ope, -2.54]]) {
    const row = frame.rows.find(s => s.nodeId === '40');
    const motion = frame.nodeDisplacements['40'];
    near(row.F_N.Z, vessel.anchorSpringRates.z * (baseZ - motion.dz_mm), 1e-6);
    near(row.M_Nm.X, -vessel.anchorSpringRates.rx * motion.rx_rad / 1000, 1e-6);
    near(row.M_Nm.Y, -vessel.anchorSpringRates.ry * motion.ry_rad / 1000, 1e-6);
  }
  const vesselOpe = ope.rows.find(s => s.nodeId === '40');
  const reactionOnVessel = result.equipmentLoads.connections.Vessel.records.OPE.wrench.forceN[2];
  near(reactionOnVessel, -vesselOpe.F_N.Z, 1e-6);
  assert.equal(applySupportEdit(project.model.nodes['40'], { type: 'rest' }).anchorSpringRates, undefined);
});
