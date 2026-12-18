/**
 * Nozzle checks for a 3D Calc run (step S3b of docs/PLAN_3D_ONE_TAB_2026-12-10.md). With the
 * "Frame (PCD)" load basis the frame loads run in the worker: the checks show as running first,
 * then onDone gets them, but only if no newer run started. A new run cancels the older one.
 */
import { runNozzleChecks } from '../../core/solvers/gc3d/nozzleCheck.js';
import { createLatestRunner, isCancelled } from '../run/runInWorker.js';
import { NOZZLE_BASIS_TASKS } from '../solvers/nozzleLoadBases.js';
import { movementsOf } from './supportLoadOptions.js';
import { heatParamsOf } from '../model/materialBasis.js';

const runner = createLatestRunner();
let last = Promise.resolve();

/** The latest background nozzle run, settled either way (for tests). */
export const lastNozzleRun = () => last;
export const cancelNozzleRun = () => runner.cancel();

const hasNozzle = (nodes) => Object.values(nodes).some((n) => n?.type === 'anchor' && n.nozzle);

export function checkNozzlesWithFrame({ pressure_MPa = 0, ...inputs }, frame) {
  const flangePressure_psi = pressure_MPa > 0 ? pressure_MPa / 0.006894757293168 : null;
  return runNozzleChecks({ ...inputs, frame, flangePressure_psi });
}

export function startNozzleChecks({ basis, model, verticalAxis, weightDefaults, pressure_MPa = 0, elbows = 'ARCS', includeFriction, current, onDone, shared, ...inputs }) {
  const check = (frame) => checkNozzlesWithFrame({ ...inputs, pressure_MPa }, frame);
  const taskId = NOZZLE_BASIS_TASKS[basis];
  if (!taskId || !model || !hasNozzle(inputs.nodes)) return check();
  if (!shared) {
    const task = { model, options: { verticalAxis, weightDefaults, params: { ...inputs.params, ...heatParamsOf(inputs.params) }, movements_in: movementsOf(inputs.nodes), pressure_MPa, elbows, includeFriction } };
    last = runner.start(taskId, task).then((frame) => {
      if (current()) onDone(check(frame));
    }, (error) => {
      if (isCancelled(error) || !current()) return;
      onDone(check({ status: 'UNDEFINED', anchors: {}, message: `the frame run failed (${error.message}).` }));
    });
  }
  return check({ pending: true });
}
