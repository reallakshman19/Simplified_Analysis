/**
 * Flange check settings (step S8a of docs/PLAN_3D_ONE_TAB_2026-12-10.md), saved with the project:
 * which solver gives the flange forces, the default gasket, the moment factor F_M, and per flange
 * a gasket type, a typed G (mm) or a typed rating (psig). Results: flanges/flangeCheck.js.
 */
import { DEFAULT_GASKET, GASKET_TYPES } from '../flanges/gasketSeating.js';

export const FLANGE_BASES = Object.freeze([
  { id: 'LOAD_CASES_PCD', label: 'Load cases (PCD): SUS, OPE, OCC', note: 'Each case of Load cases (PCD): rests lift off, friction, elbow arcs. The worst case governs.' },
  { id: 'FLEX_PCD', label: 'Flexibility (PCD): SUS, OPE, OCC', note: 'Each case of Flexibility (PCD): force method, rests hold both ways. The worst case governs.' },
  { id: 'FRAME_PCD', label: 'Frame (PCD): weight + heat', note: 'One Frame (PCD) solve of weight + heat + anchor movement, sharp corners.' },
]);
export const DEFAULT_FLANGE_CHECK = Object.freeze({ basis: 'LOAD_CASES_PCD', gasket: DEFAULT_GASKET, F_M: 1, perFlange: Object.freeze({}) });

const positive = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

function normalizePer(raw = {}) {
  const out = {};
  for (const [id, p] of Object.entries(raw || {})) {
    const one = {};
    if (GASKET_TYPES.includes(p?.gasket)) one.gasket = p.gasket;
    if (positive(p?.G_mm)) one.G_mm = positive(p.G_mm);
    if (positive(p?.rating_psi)) one.rating_psi = positive(p.rating_psi);
    if (Object.keys(one).length) out[id] = one;
  }
  return out;
}

/** Settings from a saved file or an edit; anything unreadable falls back to the default. */
export function normalizeFlangeCheck(raw, notes = []) {
  if (!raw) return { ...DEFAULT_FLANGE_CHECK, perFlange: {} };
  const basis = FLANGE_BASES.some((b) => b.id === raw.basis) ? raw.basis : DEFAULT_FLANGE_CHECK.basis;
  if (raw.basis && basis !== raw.basis) notes.push(`The flange check basis "${raw.basis}" is not known; ${basis} is used.`);
  return {
    basis,
    gasket: GASKET_TYPES.includes(raw.gasket) ? raw.gasket : DEFAULT_GASKET,
    F_M: positive(raw.F_M) ?? 1,
    perFlange: normalizePer(raw.perFlange),
  };
}

/** One edit: {basis | gasket | F_M}, or {segmentId, gasket | G_mm | rating_psi} (null clears it). */
export function applyFlangeEdit(current, patch = {}) {
  const base = normalizeFlangeCheck(current);
  if (!patch.segmentId) return normalizeFlangeCheck({ ...base, ...patch });
  const { segmentId, ...change } = patch;
  const one = { ...base.perFlange[segmentId], ...change };
  for (const k of Object.keys(change)) if (change[k] === null || change[k] === '') delete one[k];
  return normalizeFlangeCheck({ ...base, perFlange: { ...base.perFlange, [segmentId]: one } });
}
