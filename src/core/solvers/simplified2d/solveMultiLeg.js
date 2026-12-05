import { classifySimplified2DGeometry } from './classify2DGeometry.js';
import {
  buildScreeningFailure,
  evaluateScreeningStatus,
  mergeConsecutiveMacroLegs,
  projectDirectionsToInches,
  resolveSimplified2DParams,
} from './simplified2dHelpers.js';

/**
 * Generalized planar multi-leg guided cantilever solver using inverse-cubic flexural sharing
 * (`delta_i = Delta * L_i^3 / sum(L_k^3)`, `Sb_i = 3 * E * OD * delta_i / L_i^2`).
 * Explicitly rejects zero-flexibility straight runs (`SINGLE_LEG`, `STRAIGHT_RUN`, `EMPTY`).
 */
export function solveMultiLeg({
  geometryType = 'MULTI_LEG',
  classification: rawClassification,
  segments = [],
  nodes = {},
  unit,
  params = {},
  resolvedParams: preResolvedParams,
  assumptions = [],
  warnings = [],
} = {}) {
  const effectiveUnit = unit ?? rawClassification?.unit ?? params.unit;
  const classification = rawClassification || classifySimplified2DGeometry({ segments, nodes, unit: effectiveUnit });
  const resolved = preResolvedParams || resolveSimplified2DParams(params, { segments, nodes, unit: effectiveUnit });

  if (['EMPTY', 'SINGLE_LEG', 'STRAIGHT_RUN'].includes(classification.geometryType)) {
    return buildScreeningFailure({
      geometryType: classification.geometryType,
      status: 'NOT_QUALIFIED',
      warnings: [
        ...warnings,
        'Collinear or single-leg run has no perpendicular flexibility leg; simplified cantilever screening is not qualified.',
      ],
      assumptions,
      diagnostics: [
        {
          severity: 'ERROR',
          code: classification.geometryType === 'EMPTY' ? 'SIMPLIFIED_2D_EMPTY' : 'SIMPLIFIED_2D_NO_FLEXIBILITY_LEG',
          message: 'At least two non-collinear legs in the active plane are required.',
        },
      ],
    });
  }

  if (resolved.diagnostics.length > 0) {
    return buildScreeningFailure({
      geometryType,
      status: 'NOT_QUALIFIED',
      warnings: [...warnings, ...resolved.diagnostics.map((d) => d.message)],
      assumptions,
      diagnostics: resolved.diagnostics,
    });
  }

  const legsIn = projectDirectionsToInches(classification.directions || [], classification.plane || 'XY', resolved.scaleToIn);
  const macroLegs = mergeConsecutiveMacroLegs(legsIn);

  const uLegs = macroLegs.filter((leg) => leg.absU_in >= leg.absV_in && leg.length_in > 0);
  const vLegs = macroLegs.filter((leg) => leg.absV_in > leg.absU_in && leg.length_in > 0);

  // Include orthogonal projection contributions when skewed legs exist
  const absorbV_lengths = vLegs.length > 0 ? vLegs.map((l) => l.absV_in) : macroLegs.map((l) => l.absV_in).filter((x) => x > 1e-6);
  const absorbU_lengths = uLegs.length > 0 ? uLegs.map((l) => l.absU_in) : macroLegs.map((l) => l.absU_in).filter((x) => x > 1e-6);

  if (!absorbU_lengths.length || !absorbV_lengths.length) {
    return buildScreeningFailure({
      geometryType,
      status: 'NOT_QUALIFIED',
      warnings: [...warnings, 'No perpendicular absorbing legs found in multi-leg route.'],
      assumptions,
      diagnostics: [{ severity: 'ERROR', code: 'SIMPLIFIED_2D_NO_FLEXIBILITY_LEG', message: 'Missing perpendicular absorbing leg.' }],
    });
  }

  const E = resolved.E_psi;
  const od = resolved.od_in;
  const Sa = resolved.Sa_psi;
  const strain = resolved.strain;

  if (strain === 0) {
    return buildScreeningFailure({
      geometryType,
      status: 'NOT_QUALIFIED',
      warnings: [...warnings, 'Thermal strain is zero (deltaT = 0); simplified expansion screening requires non-zero thermal expansion.'],
      assumptions,
      diagnostics: [{ severity: 'ERROR', code: 'SIMPLIFIED_2D_ZERO_THERMAL_STRAIN', message: 'Thermal strain is zero (deltaT = 0).' }],
    });
  }

  const netU_in = Math.abs(legsIn.reduce((sum, leg) => sum + leg.du_in, 0));
  const netV_in = Math.abs(legsIn.reduce((sum, leg) => sum + leg.dv_in, 0));
  const deltaU_in = netU_in * strain;
  const deltaV_in = netV_in * strain;

  const sumCubeV = absorbV_lengths.reduce((sum, len) => sum + Math.pow(len, 3), 0);
  const sumCubeU = absorbU_lengths.reduce((sum, len) => sum + Math.pow(len, 3), 0);

  const stressesAbsorbingU = absorbV_lengths.map((L) => {
    const share = sumCubeV > 0 ? Math.pow(L, 3) / sumCubeV : 0;
    const disp = deltaU_in * share;
    const stress = L > 0 ? (3 * E * od * disp) / (L * L) : 0;
    return { legLength_in: L, displacementShare_in: disp, stress_psi: stress };
  });
  const stressesAbsorbingV = absorbU_lengths.map((L) => {
    const share = sumCubeU > 0 ? Math.pow(L, 3) / sumCubeU : 0;
    const disp = deltaV_in * share;
    const stress = L > 0 ? (3 * E * od * disp) / (L * L) : 0;
    return { legLength_in: L, displacementShare_in: disp, stress_psi: stress };
  });

  const maxSb_v = Math.max(...stressesAbsorbingU.map((s) => s.stress_psi));
  const maxSb_u = Math.max(...stressesAbsorbingV.map((s) => s.stress_psi));
  const Scalc = Math.hypot(maxSb_v, maxSb_u);

  const Lreq_v = Sa > 0 ? (deltaU_in > 0 ? Math.sqrt((3 * E * od * deltaU_in) / Sa) : 0) : null;
  const Lreq_u = Sa > 0 ? (deltaV_in > 0 ? Math.sqrt((3 * E * od * deltaV_in) / Sa) : 0) : null;
  const effectiveV = Math.cbrt(sumCubeV);
  const effectiveU = Math.cbrt(sumCubeU);
  const Lreq = Sa > 0 ? Math.max(Lreq_v, Lreq_u) : null;
  const genLeg = Math.max(netU_in, netV_in);
  const absLeg = netU_in >= netV_in ? effectiveV : effectiveU;
  const dx = Math.max(deltaU_in, deltaV_in);
  const ratio = Sa > 0 && Number.isFinite(Scalc) ? Scalc / Sa : null;
  const status = evaluateScreeningStatus(ratio);

  return {
    status,
    geometryType,
    plane: classification.plane || 'XY',
    stats: {
      Lreq,
      Scalc,
      ratio,
      genLeg,
      absLeg,
      dx,
      netU_in,
      netV_in,
      deltaU_in,
      deltaV_in,
      effectiveAbsorbingU_in: effectiveU,
      effectiveAbsorbingV_in: effectiveV,
      maxSb_u,
      maxSb_v,
      stressesAbsorbingU,
      stressesAbsorbingV,
      unit: 'in/psi',
    },
    warnings,
    assumptions: [
      ...assumptions,
      'Multi-leg screening distributes net orthogonal expansion across parallel absorbing legs in proportion to L^3 compliance.',
    ],
    diagnostics: [],
    formulaIds: ['THERMAL_EXPANSION_ALPHA_L_DT', 'SIMPLIFIED_2D_MULTI_LEG_SHARING'],
    formulaTrace: [
      {
        id: 'THERMAL_EXPANSION_ALPHA_L_DT',
        name: 'Multi-leg net orthogonal displacements',
        expression: 'delta_u = |sum du| × strain; delta_v = |sum dv| × strain',
        substitution: `delta_u = ${deltaU_in.toFixed(4)} in, delta_v = ${deltaV_in.toFixed(4)} in`,
        values: { netU_in, netV_in, deltaU_in, deltaV_in },
        units: 'in',
        result: dx,
      },
      {
        id: 'SIMPLIFIED_2D_MULTI_LEG_SHARING',
        name: 'Cubic compliance leg sharing & combined stress',
        expression: 'Sb_i = 3·E·OD·delta · L_i / sum(L_k³); Scalc = sqrt(max(Sb_u)² + max(Sb_v)²)',
        substitution: `max Sb_u=${maxSb_u.toFixed(2)} psi (${absorbU_lengths.length} legs), max Sb_v=${maxSb_v.toFixed(2)} psi (${absorbV_lengths.length} legs), Scalc=${Scalc.toFixed(2)} psi`,
        values: { maxSb_u, maxSb_v, sumCubeU, sumCubeV, Scalc },
        units: 'psi',
        result: Scalc,
      },
    ],
  };
}
