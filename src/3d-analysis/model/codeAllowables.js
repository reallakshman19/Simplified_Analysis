/**
 * B31.3 allowables for 3D Calc code stress (step S6b of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
 * The values are the project's own Sc, Sh and f (params, shared with per leg); this adds the
 * source line. No allowable table ships with the app (owner, 2026-12-10): until the source is
 * filled in, stresses are shown but no ratio is given.
 * - sustained (SUS): Sh
 * - displacement range (EXP): S_A = f (1.25 Sc + 0.25 Sh), B31.3 eq. (1a)
 * - occasional (OCC): 1.33 Sh, B31.3 302.3.6(a)
 */
export const CODE_EDITION = 'ASME B31.3-2022';
export const DEFAULT_SUSTAINED_SIF_MULTIPLIER = 0.75;
export const DEFAULT_CODE_BASIS = Object.freeze({ source: '', sustainedSifMultiplier: DEFAULT_SUSTAINED_SIF_MULTIPLIER });
const MPA_PER_PSI = 0.006894757293168;
const MM_PER_IN = 25.4;

export function normalizeSustainedSifMultiplier(value) {
  return value === 1 ? 1 : DEFAULT_SUSTAINED_SIF_MULTIPLIER;
}

export function normalizeCodeBasis(raw) {
  return {
    source: typeof raw?.source === 'string' ? raw.source : '',
    sustainedSifMultiplier: normalizeSustainedSifMultiplier(raw?.sustainedSifMultiplier),
  };
}

/** Allowables (MPa) and the project's sustained bending index setting. */
export function codeAllowables(params = {}, codeBasis = DEFAULT_CODE_BASIS) {
  const Sc = Number(params.Sc_psi) * MPA_PER_PSI, Sh = Number(params.Sh_psi) * MPA_PER_PSI, f = Number(params.f);
  const source = String(codeBasis?.source ?? '').trim();
  const values = [Sc, Sh, f].every((v) => Number.isFinite(v) && v > 0);
  return {
    edition: CODE_EDITION,
    source,
    sustainedSifMultiplier: normalizeSustainedSifMultiplier(codeBasis?.sustainedSifMultiplier),
    ready: values && source.length > 0,
    missing: [!values && 'Sc, Sh and f', !source && 'a source for the allowables'].filter(Boolean),
    sustained_MPa: values ? Sh : null,
    range_MPa: values ? f * (1.25 * Sc + 0.25 * Sh) : null,
    occasional_MPa: values ? 1.33 * Sh : null,
    corrosion_mm: Math.max(0, Number(params.corrosionAllowance_in) || 0) * MM_PER_IN,
  };
}
