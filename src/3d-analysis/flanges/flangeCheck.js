/**
 * The flange check at every FLANGE of a 3D Calc model (step S8a of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md). Pure: the PCD screen, rating resolver and catalog come in.
 *
 * Koves-style screen in the ASME VIII-1 UG-44(b) form, as PCD's flangeScreen:
 *   16 M + 4 F G <= pi G^3 [(P_R - P_D) + F_M P_R], ratio = left / right (in, lbf, psi).
 * M = the bending moment only (torsion and shear are left out), F = |axial force|; each is the
 * largest along the flange member in that case, so the pair is on the safe side.
 * P-T check: the design pressure P_D against the rating P_R at the operating temperature.
 */
import { npsOfOd } from '../solvers/pcdArcs.js';
import { catalogGasketG, DEFAULT_GASKET, GASKET_LABELS } from './gasketSeating.js';
import { flangeRating } from './flangeRating.js';

const N_PER_LBF = 4.4482216152605;
const NMM_PER_INLBF = N_PER_LBF * 25.4;
const MM_PER_IN = 25.4;

export const isFlange = (s) => String(s?.type || '').toUpperCase() === 'FLANGE';

function caseResult(screen, { caseId, forces, G_mm, P_D, P_R, F_M }) {
  const r = screen({ F_r: forces.axial_N / N_PER_LBF, M_l: forces.bending_Nmm / NMM_PER_INLBF, M_c: 0, G: G_mm > 0 ? G_mm / MM_PER_IN : null, P_D, P_R, F_M });
  return { caseId, F_N: forces.axial_N, M_Nm: forces.bending_Nmm / 1000, torsion_Nm: forces.torsion_Nmm / 1000, ratio: r.ratio, load_inlbf: r.equivalentLoad, capacity_inlbf: r.allowableCapacity, equivalent_psi: r.totalEquivalentPsi };
}

/**
 * @param {object} model 3D Calc model contract (mm)
 * @param {object} o sections {caseId: {segmentId: {axial_N, bending_Nmm, torsion_Nmm}}}; pressure_psi;
 *   temperature_F; settings (model/flangeCheck.js); defaultClass; catalog; screen; resolveRating
 */
const PSI_PER_BAR = 14.503773773020923;
export function checkFlanges(model, { sections = {}, pressure_psi = 0, temperature_F = null, settings = {}, defaultClass = 150, catalog, screen, resolveRating }) {
  const F_M = settings.F_M > 0 ? settings.F_M : 1;
  const rows = [];
  for (const seg of (model.segments || []).filter(isFlange)) {
    const per = settings.perFlange?.[seg.id] || {};
    const nps = npsOfOd(seg.pipe?.od_mm), lineClass = Number(seg.lineClass?.ratingClass);
    const ratingClass = lineClass > 0 ? lineClass : defaultClass;
    const gasket = per.gasket || settings.gasket || DEFAULT_GASKET;
    const g = per.G_mm > 0 ? { G_mm: per.G_mm, source: 'typed for this flange' } : catalogGasketG(catalog, { nps, ratingClass, type: gasket });
    // WT-01 S-13: a flange is rated at its own line's design pressure and temperature when the
    // segment carries them; the run-wide case values are the fallback.
    const op = seg.operating || {}, ownP = Number.isFinite(op.designPressure_barg) && op.designPressure_barg >= 0, ownT = Number.isFinite(op.designTemperature_C);
    const P_D = ownP ? op.designPressure_barg * PSI_PER_BAR : pressure_psi, T_F = ownT ? (op.designTemperature_C * 9) / 5 + 32 : temperature_F;
    const rating = flangeRating(resolveRating, { ratingClass, material: seg.pipe?.material, temperature_F: T_F, typed_psi: per.rating_psi });
    const cases = Object.entries(sections).filter(([, s]) => s?.[seg.id])
      .map(([caseId, s]) => caseResult(screen, { caseId, forces: s[seg.id], G_mm: g.G_mm, P_D, P_R: rating.ratingPsi, F_M }));
    const missing = [];
    if (!(g.G_mm > 0)) missing.push(`G: ${g.missing}`);
    if (!(rating.ratingPsi > 0)) missing.push(`rating: ${rating.note}`);
    const unavailable = Object.keys(sections).filter((id) => !sections[id]?.[seg.id]);
    if (unavailable.length) missing.push(`forces unavailable in ${unavailable.join(', ')}`);
    else if (!cases.length) missing.push('forces: no solved case');
    const governing = cases.reduce((a, c) => (Number.isFinite(c.ratio) && (!a || c.ratio > a.ratio) ? c : a), null);
    const ptRatio = rating.ratingPsi > 0 ? P_D / rating.ratingPsi : null;
    const exceeds = (governing?.ratio ?? 0) > 1 || (ptRatio ?? 0) > 1;
    rows.push({
      segmentId: seg.id, nps, ratingClass, classAssumed: !(lineClass > 0), gasket, gasketLabel: GASKET_LABELS[gasket],
      G_mm: g.G_mm ?? null, G_typed: per.G_mm > 0, gasketSource: g.source ?? null, gasketRule: g.rule ?? null,
      rating_psi: rating.ratingPsi, rating_typed: per.rating_psi > 0, ratingSource: rating.source ?? rating.ratingSource,
      pressure_psi: P_D, pressureSource: ownP ? 'segment design pressure' : 'load-case pressure', temperature_F: T_F, temperatureSource: ownT ? 'segment design temperature' : 'load-case operating temperature', ptRatio, cases, governing, missing, status: exceeds ? 'EXCEEDS' : missing.length ? 'NEEDS_INPUT' : 'WITHIN',
    });
  }
  const worst = rows.reduce((a, r) => (Number.isFinite(r.governing?.ratio) && (!a || r.governing.ratio > a.governing.ratio) ? r : a), null);
  const status = !rows.length ? 'NONE' : rows.some((r) => r.status === 'EXCEEDS') ? 'EXCEEDS' : rows.some((r) => r.status === 'NEEDS_INPUT') ? 'PARTIAL' : 'WITHIN';
  return { status, rows, maxRatio: worst?.governing.ratio ?? null, worst: worst?.segmentId ?? null, F_M, pressure_psi, temperature_F };
}
