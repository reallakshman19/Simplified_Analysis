/**
 * Nozzle checks for a 3D Calc run (step S3b of docs/PLAN_3D_ONE_TAB_2026-12-10.md). With the
 * "Frame (PCD)" load basis the frame loads run in the worker: the checks show as running first,
 * then onDone gets them, but only if no newer run started. A new run cancels the older one.
 */
import { runNozzleChecks } from '../../core/solvers/gc3d/nozzleCheck.js';
import { createLatestRunner, isCancelled } from '../run/runInWorker.js';

const runner = createLatestRunner();
let last = Promise.resolve();

/** The latest background nozzle run, settled either way (for tests). */
export const lastNozzleRun = () => last;
export const cancelNozzleRun = () => runner.cancel();

const hasNozzle = (nodes) => Object.values(nodes).some((n) => n?.type === 'anchor' && n.nozzle);
const movementsOf = (nodes) => Object.fromEntries(Object.entries(nodes).filter(([, n]) => n?.imposedMovement_in).map(([id, n]) => [id, n.imposedMovement_in]));

export function startNozzleChecks({ basis, model, verticalAxis, weightDefaults, current, onDone, ...inputs }) {
  if (basis !== 'FRAME_PCD' || !model || !hasNozzle(inputs.nodes)) return runNozzleChecks(inputs);
  const task = { model, options: { verticalAxis, weightDefaults, params: inputs.params, movements_in: movementsOf(inputs.nodes) } };
  last = runner.start('pcd-nozzle-frame-loads', task).then((frame) => {
    if (current()) onDone(runNozzleChecks({ ...inputs, frame }));
  }, (error) => {
    if (isCancelled(error) || !current()) return;
    onDone(runNozzleChecks({ ...inputs, frame: { status: 'UNDEFINED', anchors: {}, message: `the frame run failed (${error.message}).` } }));
  });
  return runNozzleChecks({ ...inputs, frame: { pending: true } });
}
