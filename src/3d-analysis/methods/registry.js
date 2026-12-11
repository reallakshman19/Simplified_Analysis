/**
 * 3D Calc method registry (step S1 of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
 *
 * One list of every method 3D Calc offers, with its group and how it runs, so a new method
 * is added in one place. The method lists themselves stay where they
 * are (calcMethods.js, supportLoadMethods.js); this file only adds the group and run mode.
 *
 * - group: 'Empirical' (hand rules), 'Solver' (stiffness solve) or 'Advanced' (kept as a
 *   cross-check; never dropped).
 * - runMode: 'instant' (runs with every edit, on the main thread) or 'background' (runs in the
 *   3D Calc worker after every edit; a newer edit cancels it; see run/runInWorker.js).
 */
import { CALC_METHODS, DEFAULT_CALC_METHOD } from '../../core/solvers/gc3d/calcMethods.js';
import { SUPPORT_LOAD_METHODS, DEFAULT_SUPPORT_LOAD_METHOD } from '../solvers/supportLoadMethods.js';

export const METHOD_GROUPS = Object.freeze(['Empirical', 'Solver', 'Advanced']);

const EXTRA = Object.freeze({
  calc: { PER_LEG: 'Empirical', LUMPED_GUIDED_CANTILEVER: 'Empirical', LUMPED_2D_BUNDLE: 'Empirical', CODE_PCD: 'Solver' },
  // Step S3: Frame (PCD) is the frame solver; Simplified's own frame stays as a cross-check.
  supportLoad: { EQUAL_SHARE: 'Empirical', THREE_MOMENT: 'Empirical', FRAME_PCD: 'Solver', LOAD_CASES_PCD: 'Solver', FLEX_PCD: 'Solver', FRAME: 'Advanced' },
});

const entry = (kind) => (method) => Object.freeze({
  ...method, kind, group: EXTRA[kind][method.id] ?? 'Advanced', runMode: method.background ? 'background' : 'instant',
});

export const METHOD_REGISTRY = Object.freeze([
  ...CALC_METHODS.map(entry('calc')),
  ...SUPPORT_LOAD_METHODS.map(entry('supportLoad')),
]);

export const DEFAULT_METHOD = Object.freeze({ calc: DEFAULT_CALC_METHOD, supportLoad: DEFAULT_SUPPORT_LOAD_METHOD });
const KIND_WORDS = { calc: 'calculation method', supportLoad: 'support-load method' };

export const methodsOf = (kind) => METHOD_REGISTRY.filter((m) => m.kind === kind);
export const findMethod = (kind, id) => METHOD_REGISTRY.find((m) => m.kind === kind && m.id === id) ?? null;

/**
 * The method to use for a saved id. An id this version does not have opens on the default,
 * with a plain note, instead of refusing the file.
 */
export function resolveMethod(kind, id) {
  if (!KIND_WORDS[kind]) throw new RangeError(`Unknown method kind "${kind}".`);
  if (findMethod(kind, id)) return { id, note: null };
  const fallback = findMethod(kind, DEFAULT_METHOD[kind]);
  return {
    id: fallback.id,
    note: `This file uses the ${KIND_WORDS[kind]} "${id}", which this version does not have; it opened on ${fallback.label}.`,
  };
}
