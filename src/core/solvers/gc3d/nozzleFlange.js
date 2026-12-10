/**
 * Flange screen at a vessel nozzle (step S9a of docs/PLAN_3D_ONE_TAB_2026-12-10.md): the Koves
 * screen the former Pipe Solver › 3D Solver ran at its vessel nozzle, now on any 3D Calc method.
 *   16 M + 4 F G <= pi G^3 [(P_R - P_D) + F_M P_R], M = hypot(M_L, M_C), F = |F_r| (in, lbf, psi).
 * Same pieces as the flange check at FLANGE parts (S8a): PCD flangeScreen, the Group 1.1 rating
 * through PCD resolveFlangePressureBasis, and App 2 gasket G (gasket_dimensions.json, S8b-1).
 *
 * Loads (`loads`):
 *   METHOD  the nozzle loads of the chosen method (default);
 *   TYPED   typed nozzle loads F_r, M_L, M_C (the 3D Solver's "vendor nozzle loads");
 *   ARM     Advanced: the 3D Solver's bridge, M_L = V_C x arm, M_C = V_L x arm, F_r as solved.
 */
import { flangeScreen, resolveFlangePressureBasis } from '../../pcd/pcdApi.js';
import { flangeRating } from '../../../3d-analysis/flanges/flangeRating.js';
import { lookupGasketG, DEFAULT_GASKET, GASKET_TYPES } from '../../../calc-extended/db/gasketTable.js';

export const NOZZLE_FLANGE_LOADS = Object.freeze(['METHOD', 'TYPED', 'ARM']);
export const NOZZLE_FLANGE_LOAD_LABELS = Object.freeze({
  METHOD: 'The nozzle check loads (method or typed)',
  TYPED: 'Typed loads (F_r, M_L, M_C)',
  ARM: 'Advanced: shear x moment arm (old 3D Solver)',
});
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const pos = (v) => (num(v) !== null && num(v) > 0 ? num(v) : null);

/** The flange data of a nozzle, completed with defaults; null when the nozzle has none. */
export function nozzleFlangeOf(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const loads = NOZZLE_FLANGE_LOADS.includes(raw.loads) ? raw.loads : 'METHOD';
  return {
    ratingClass: pos(raw.ratingClass) ?? 150,
    gasket: GASKET_TYPES.includes(raw.gasket) ? raw.gasket : DEFAULT_GASKET,
    G_in: pos(raw.G_in), rating_psi: pos(raw.rating_psi), designPress_psi: num(raw.designPress_psi),
    F_M: pos(raw.F_M) ?? 1, nps: pos(raw.nps), loads,
    typed: { F_r: num(raw.typed?.F_r), M_L: num(raw.typed?.M_L), M_C: num(raw.typed?.M_C) },
    momentArm_in: pos(raw.momentArm_in),
  };
}

/** The F_r, M_L, M_C the screen uses, or {missing}. `local` is the nozzle's local loads. */
export function flangeLoads(flange, local) {
  if (flange.loads === 'TYPED') {
    const t = flange.typed;
    return [t.F_r, t.M_L, t.M_C].every((v) => v !== null) ? { F_r: t.F_r, M_L: t.M_L, M_C: t.M_C } : { missing: 'typed loads: F_r, M_L and M_C are all needed' };
  }
  if (!local || ![local.F_r, local.V_L, local.V_C, local.M_L, local.M_C].every(Number.isFinite)) return { missing: 'loads: the method gave no nozzle load' };
  if (flange.loads === 'ARM') {
    if (flange.momentArm_in === null) return { missing: 'moment arm: type it for the shear x arm loads' };
    return { F_r: local.F_r, M_L: local.V_C * flange.momentArm_in, M_C: local.V_L * flange.momentArm_in };
  }
  return { F_r: local.F_r, M_L: local.M_L, M_C: local.M_C };
}

/**
 * Screen one nozzle flange. `seg` is the pipe at the nozzle (NPS and material), `temperature_F`
 * the design temperature, `pressure_psi` the load-case pressure when the flange has none typed.
 */
export function screenNozzleFlange(flange, { local, seg, temperature_F, pressure_psi = null }) {
  const missing = [];
  const nps = flange.nps ?? num(seg?.nps ?? seg?.pipe?.nps);
  const row = flange.G_in ? null : lookupGasketG(nps, flange.ratingClass, flange.gasket);
  const G_in = flange.G_in ?? row?.G_in ?? null;
  if (G_in === null) missing.push(`G: no ${flange.gasket} row for NPS ${nps ?? '?'} class ${flange.ratingClass}; type G`);
  const rating = flangeRating(resolveFlangePressureBasis, { ratingClass: flange.ratingClass, material: seg?.material ?? '', temperature_F, typed_psi: flange.rating_psi });
  if (!(rating.ratingPsi > 0)) missing.push(`rating: ${rating.note}`);
  const P_D = flange.designPress_psi ?? (pressure_psi > 0 ? pressure_psi : null);
  if (P_D === null) missing.push('design pressure: type it or set a load-case pressure');
  const loads = flangeLoads(flange, local);
  if (loads.missing) missing.push(loads.missing);
  const r = loads.missing ? null : flangeScreen({ F_r: loads.F_r, M_l: loads.M_L, M_c: loads.M_C, G: G_in, P_D: P_D ?? NaN, P_R: rating.ratingPsi, F_M: flange.F_M });
  const ptRatio = rating.ratingPsi > 0 && P_D !== null ? P_D / rating.ratingPsi : null;
  const ratio = r?.ratio ?? null;
  const exceeds = (ratio ?? 0) > 1 || (ptRatio ?? 0) > 1;
  return {
    status: exceeds ? 'EXCEEDS' : missing.length ? 'NEEDS_INPUT' : 'WITHIN',
    loads: flange.loads, F_r: loads.F_r ?? null, M_L: loads.M_L ?? null, M_C: loads.M_C ?? null,
    nps, ratingClass: flange.ratingClass, gasket: flange.gasket, G_in, G_typed: flange.G_in !== null,
    gasketSource: flange.G_in !== null ? 'typed' : row?.note ?? null,
    rating_psi: rating.ratingPsi ?? null, rating_typed: flange.rating_psi !== null, ratingSource: rating.source ?? rating.ratingSource ?? null,
    pressure_psi: P_D, ptRatio, F_M: flange.F_M, ratio,
    equivalentLoad: r?.equivalentLoad ?? null, allowableCapacity: r?.allowableCapacity ?? null, totalEquivalentPsi: r?.totalEquivalentPsi ?? null,
    missing,
  };
}
