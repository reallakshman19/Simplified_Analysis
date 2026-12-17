/**
 * The flange check for a 3D Calc run (step S8a of docs/PLAN_3D_ONE_TAB_2026-12-10.md). It runs in
 * the worker ('pcd-flange-check'): flangeChecks shows as running first, then gets the result, but
 * only if no newer run started. A new run cancels the older one. No flange, no run.
 */
import { createLatestRunner, isCancelled } from '../run/runInWorker.js';
import { movementsOf, pressureMPaOf } from './supportLoadOptions.js';

const runner = createLatestRunner();
let last = Promise.resolve();

/** The latest background flange run, settled either way (for tests). */
export const lastFlangeRun = () => last;
export const cancelFlangeRun = () => runner.cancel();

export const flangeIdsOf = (model) => (model?.segments ?? []).filter((s) => String(s.type).toUpperCase() === 'FLANGE').map((s) => s.id);
export const flangeScreenOptionsOf = ({ flangeCheck, weightDefaults, params = {} }) => ({
  settings: flangeCheck, defaultClass: Number(weightDefaults?.ratingClass) || 150, temperature_F: params.designTemp_F,
});

export function startFlangeChecks({ state, set, current, model, shared }) {
  if (!flangeIdsOf(model).length) {
    set({ flangeChecks: null });
    return;
  }
  const { flangeCheck, weightDefaults, verticalAxis, params = {}, nodes, loadCases } = state;
  set({ flangeChecks: { pending: true, status: null, basis: flangeCheck?.basis, rows: [] } });
  if (shared || !current()) return;
  const member = loadCases?.useMemberProcess === true && (flangeCheck?.basis || 'LOAD_CASES_PCD') === 'LOAD_CASES_PCD';
  const options = {
    ...flangeScreenOptionsOf(state), weightDefaults, pressure_MPa: pressureMPaOf(loadCases),
    // WT-01 S-13: with imported member inputs on, the load-case flange forces use each member's
    // own temperature and pressure, the same as Load cases (PCD) support loads.
    ...(member ? { useMemberProcess: true } : {}),
    verticalAxis, params: { E_psi: params.E_psi, alpha_in_in_F: params.alpha_in_in_F, deltaT_F: params.deltaT_F, ...(member ? { installTemp_F: params.installTemp_F } : {}) },
    movements_in: movementsOf(nodes), occasional: loadCases?.occasional ?? null, elbows: loadCases?.elbows ?? 'ARCS',
    includeFriction: loadCases?.includeFriction,
  };
  last = runner.start('pcd-flange-check', { model, options }).then((result) => {
    if (current()) set({ flangeChecks: result });
  }, (error) => {
    if (isCancelled(error) || !current()) return;
    set({ flangeChecks: { status: 'UNDEFINED', rows: [], message: `the flange run failed (${error.message}).` } });
  });
}
