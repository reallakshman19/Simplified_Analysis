import { solveSupportLoads, DEFAULT_SUPPORT_LOAD_METHOD } from './supportLoadMethods.js';

/**
 * One support-load solve per model and method (step S1 of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
 *
 * The store, the model panel and the compare table each build the same model; before this,
 * each solved it again (the frame up to three times per edit). The key is the model's content
 * and the options, so equal models share one result whichever object holds them.
 * Results are shared: callers must not change them.
 */
const KEEP = 12;
const cache = new Map();
let solves = 0;

// Case settings and requested specialist projections are part of a load-case worker's inputs.
const keyOf = (model, { method = DEFAULT_SUPPORT_LOAD_METHOD, verticalAxis = 'Z', weightDefaults = null, cases, flange, equipment } = {}) =>
  JSON.stringify([method, verticalAxis, weightDefaults ?? null, model, cases ?? null, flange ?? null, equipment ?? null]);
const remember = (key, result) => {
  cache.delete(key);
  cache.set(key, result);
  if (cache.size > KEEP) cache.delete(cache.keys().next().value);
};

export function solveSupportLoadsCached(model = {}, options = {}) {
  const key = keyOf(model, options);
  if (cache.has(key)) {
    const hit = cache.get(key);
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const result = solveSupportLoads(model, options);
  solves += 1;
  remember(key, result);
  return result;
}

/** Store a background method's finished result (Frame (PCD)) in place of its "running" rows. */
export function primeSupportLoadCache(model, options, result) {
  remember(keyOf(model, options), result);
}

/** How many real solves ran (for tests). */
export const supportLoadSolveCount = () => solves;
export const clearSupportLoadCache = () => cache.clear();
