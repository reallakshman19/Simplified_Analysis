/**
 * Background support-load runs for 3D Calc (Frame (PCD), step S3 of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md). The store first publishes the "running" rows; the
 * worker's result is published only if no newer run started. A new run cancels the older one.
 */
import { primeSupportLoadCache } from '../solvers/supportLoadCache.js';
import { backgroundTaskOf, isBackgroundSupportLoadMethod, SUPPORT_LOAD_METHODS } from '../solvers/supportLoadMethods.js';
import { pendingSupportLoads } from '../solvers/pendingSupportLoads.js';
import { createLatestRunner, isCancelled } from '../run/runInWorker.js';

const runner = createLatestRunner();
let last = Promise.resolve();

/** The latest background run, settled either way (for tests). */
export const lastBackgroundRun = () => last;
export const cancelBackgroundSupportLoads = () => runner.cancel();

export function startBackgroundSupportLoads({ get, set, revision, model, options, shown, publish }) {
  if (!isBackgroundSupportLoadMethod(options.method) || !shown.pending) return;
  const current = () => get().analysisRevision === revision;
  const finish = (loads, run) => {
    primeSupportLoadCache(model, options, loads);
    publish(loads);
    set({ backgroundRun: { revision, ...run } });
  };
  set({ backgroundRun: { revision, status: 'running' } });
  last = runner.start(backgroundTaskOf(options.method), { model, options }).then((loads) => {
    if (current()) finish(loads, { status: 'done' });
  }, (error) => {
    if (isCancelled(error) || !current()) return;
    const label = SUPPORT_LOAD_METHODS.find((m) => m.id === options.method)?.label ?? options.method;
    const failed = pendingSupportLoads(model, { methodId: shown.methodId, label, verticalAxis: options.verticalAxis, error: error.message });
    finish(failed, { status: 'failed', message: error.message });
  });
}
