/**
 * B31.3 code stress as a Stress method (owner request 2026-12-11): when the Stress method is
 * "B31.3 code stress (Load cases, PCD)", the PCD load-case solve runs whatever the support-load
 * method is, and its code results land in `codeStress`.
 * - If the support-load method is Load cases (PCD) with the same inputs, that run is shared: one
 *   cached result, one worker solve (runAnalysis passes its result in through fromSupportLoads).
 * - Otherwise this module runs the same worker task itself; a newer edit cancels an older run.
 */
import { solveSupportLoadsCached, primeSupportLoadCache } from '../solvers/supportLoadCache.js';
import { backgroundTaskOf } from '../solvers/supportLoadMethods.js';
import { supportLoadOptionsOf } from './supportLoadOptions.js';
import { isCodeStressMethod } from '../../core/solvers/gc3d/calcMethods.js';
import { createLatestRunner, isCancelled } from '../run/runInWorker.js';

const METHOD = 'LOAD_CASES_PCD';
const runner = createLatestRunner();
let last = Promise.resolve();

/** The latest own run, settled either way (for tests). */
export const lastCodeStressRun = () => last;
export const cancelCodeStressRun = () => runner.cancel();

/**
 * Worst ratio per canvas segment over SUS, EXP and OCC (null where a ratio is missing). An elbow-arc
 * row ("elbow <node>") counts for every segment that meets at that corner node.
 */
export function ratioBySegment(code = [], segments = []) {
  const out = {};
  const put = (id, ratio) => {
    const prev = out[id];
    if (!Number.isFinite(ratio)) { if (prev === undefined) out[id] = null; return; }
    out[id] = Number.isFinite(prev) ? Math.max(prev, ratio) : ratio;
  };
  for (const category of code || []) {
    for (const row of category.rows || []) {
      const corner = /^elbow (.+)$/u.exec(row.segmentId)?.[1];
      if (corner === undefined) { put(row.segmentId, row.ratio); continue; }
      for (const s of segments) if (s.startNode === corner || s.endNode === corner) put(s.id, row.ratio);
    }
  }
  return out;
}

/** What the Stress card shows, from a load-case support-load result. */
export function codeStressOf(loads, segments = []) {
  if (!loads) return null;
  if (loads.pending) return { status: 'running', code: null, ratios: {} };
  const failed = loads.diagnostics?.find((d) => d.code === 'SUPPORT_LOAD_BACKGROUND_FAILED');
  if (failed || loads.failed) return { status: 'failed', message: failed?.message ?? 'The load-case solve failed.', code: null, ratios: {} };
  const code = loads.loadCases?.code ?? null;
  // A model the load cases cannot build (no pipe size, no E) gives a message and no code rows.
  return { status: 'done', code, ...(loads.loadCases?.windCoverage?{windCoverage:loads.loadCases.windCoverage}:{}), cases: (loads.loadCases?.cases ?? []).map(({id,label,status,nodeDisplacements})=>({id,label,status,nodeDisplacements})), ratios: ratioBySegment(code, segments), message: code?.length ? null : (loads.loadCases?.message ?? null) };
}

/**
 * Start (or share) the load-case solve for the code-stress Stress method.
 * Returns true when the support-load run is the same solve, so runAnalysis forwards its result.
 */
export function startCodeStress({ get, set, revision, model, onDone = () => {} }) {
  const state = get();
  if (!model || !isCodeStressMethod(state.calcMethod)) {
    runner.cancel();
    if (state.codeStress) set({ codeStress: null });
    return false;
  }
  const options = supportLoadOptionsOf({ ...state, supportLoadMethod: METHOD });
  const shared = state.supportLoadMethod === METHOD;
  const shown = solveSupportLoadsCached(model, options);
  set({ codeStress: codeStressOf(shown, state.segments) });
  if (shared || !shown.pending) { runner.cancel(); return shared; }
  const current = () => get().analysisRevision === revision;
  last = runner.start(backgroundTaskOf(METHOD), { model, options }).then((loads) => {
    if (!current()) return;
    primeSupportLoadCache(model, options, loads);
    set({ codeStress: codeStressOf(loads, get().segments) });
    onDone();
  }, (error) => {
    if (isCancelled(error) || !current()) return;
    set({ codeStress: { status: 'failed', message: error.message, code: null, ratios: {} } });
    onDone();
  });
  return false;
}
