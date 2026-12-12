/**
 * B31.3 code stress as a Stress method (owner request 2026-12-11): when the Stress method is
 * "B31.3 code stress (Load cases, PCD)", the PCD load-case solve runs whatever the support-load
 * method is, and its code results land in `codeStress`.
 * When both methods select the PCD load cases, runAnalysis publishes the stress projection along
 * with the support loads. This module starts a separate load-case job for other support methods.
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
  return { status: 'done', code, ...(loads.loadCases?.windCoverage?{windCoverage:loads.loadCases.windCoverage}:{}),
    ...(loads.loadCases?.ratioBasis ? { ratioBasis: loads.loadCases.ratioBasis } : {}),
    cases: (loads.loadCases?.cases ?? []).map(({id,label,status,nodeDisplacements})=>({id,label,status,nodeDisplacements})), ratios: ratioBySegment(code, segments), message: code?.length ? null : (loads.loadCases?.message ?? null) };
}

/**
 * Start the load-case solve when code stress uses a different basis from the support loads.
 */
export function startCodeStress({ state, set, current, model, onDone }) {
  if (!isCodeStressMethod(state.calcMethod)) return;
  const options = supportLoadOptionsOf({ ...state, supportLoadMethod: METHOD });
  const shown = solveSupportLoadsCached(model, options);
  set({ codeStress: codeStressOf(shown, state.segments) });
  if (!shown.pending || !current()) return;
  last = runner.start(backgroundTaskOf(METHOD), { model, options }).then((loads) => {
    if (!current()) return;
    primeSupportLoadCache(model, options, loads);
    set({ codeStress: codeStressOf(loads, state.segments) });
    onDone();
  }, (error) => {
    if (isCancelled(error) || !current()) return;
    set({ codeStress: { status: 'failed', message: error.message, code: null, ratios: {} } });
    onDone();
  });
}
