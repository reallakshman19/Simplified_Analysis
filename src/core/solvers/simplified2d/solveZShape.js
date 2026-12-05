import { classifySimplified2DGeometry } from './classify2DGeometry.js';
import { solveMultiLeg } from './solveMultiLeg.js';
import {
  buildScreeningFailure,
  evaluateScreeningStatus,
  mergeConsecutiveMacroLegs,
  projectDirectionsToInches,
  resolveSimplified2DParams,
} from './simplified2dHelpers.js';

/**
 * Z-shape guided cantilever solution with series flexural leg sharing:
 * - Parallel axial end legs `(La1, La2)` combine to generate expansion `delta_a = |sum da| * strain`
 *   absorbed by the transverse leg `Lb`.
 * - Transverse expansion `delta_b = Lb * strain` is shared across `La1` and `La2` under common
 *   shear `F_b` (`delta_bi = delta_b * La_i^3 / (La1^3 + La2^3)`).
 */
export function solveZShape({
  geometryType = 'Z_SHAPE',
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

  if (macroLegs.length !== 3 || macroLegs[0].axis !== macroLegs[2].axis || macroLegs[0].sign !== macroLegs[2].sign || macroLegs[1].axis === macroLegs[0].axis) {
    return solveMultiLeg({
      geometryType,
      classification,
      segments,
      nodes,
      params,
      resolvedParams: resolved,
      assumptions: [...assumptions, 'Non-standard Z-bend fell back to generalized multi-leg flexural sharing.'],
      warnings,
    });
  }

  const legA1 = macroLegs[0];
  const legTrans = macroLegs[1];
  const legA2 = macroLegs[2];

  const La1 = legA1.length_in;
  const La2 = legA2.length_in;
  const Lb = legTrans.length_in;

  if (La1 <= 0 || La2 <= 0 || Lb <= 0) {
    return buildScreeningFailure({
      geometryType,
      status: 'NOT_QUALIFIED',
      warnings: [...warnings, 'Z-shape screening requires positive end and offset leg lengths.'],
      assumptions,
      diagnostics: [{ severity: 'ERROR', code: 'SIMPLIFIED_2D_NO_FLEXIBILITY_LEG', message: 'Zero-length Z-shape leg detected.' }],
    });
  }

  const netA1 = legA1.axis === legA1.uAxis ? legA1.du_in : legA1.dv_in;
  const netA2 = legA2.axis === legA2.uAxis ? legA2.du_in : legA2.dv_in;
  const axialSpan_in = Math.abs(netA1 + netA2);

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

  // Axial demand absorbed by transverse middle leg Lb
  const deltaA_in = axialSpan_in * strain;
  const Sb_offset = (3 * E * od * deltaA_in) / (Lb * Lb);
  const Lreq_offset = Sa > 0 ? (deltaA_in > 0 ? Math.sqrt((3 * E * od * deltaA_in) / Sa) : 0) : null;

  // Transverse expansion deltaB shared across La1 & La2 under common shear F_b
  const deltaB_in = Lb * strain;
  const cubeSum = Math.pow(La1, 3) + Math.pow(La2, 3);
  const deltaB1_in = deltaB_in * (Math.pow(La1, 3) / cubeSum);
  const deltaB2_in = deltaB_in * (Math.pow(La2, 3) / cubeSum);
  const Sb_leg1 = (3 * E * od * deltaB1_in) / (La1 * La1);
  const Sb_leg2 = (3 * E * od * deltaB2_in) / (La2 * La2);

  const S_corner1 = Math.hypot(Sb_offset, Sb_leg1);
  const S_corner2 = Math.hypot(Sb_offset, Sb_leg2);
  const Scalc = Math.max(S_corner1, S_corner2);
  const Lreq = Lreq_offset;
  const ratio = Sa > 0 && Number.isFinite(Scalc) ? Scalc / Sa : null;
  const status = evaluateScreeningStatus(ratio);

  const axialAxis = legA1.axis;
  const transAxis = legTrans.axis;
  const signedA = (netA1 + netA2) * strain;
  const signedB = (transAxis === legTrans.uAxis ? legTrans.du_in : legTrans.dv_in) * strain;
  const I = resolved.I_in4;
  // One common shear in the two series-compliant end legs, not their sum.
  const axisReactions = I === null ? null : {
    [axialAxis]: { delta: signedA, force: 3*E*I*signedA/Lb**3, bendingLegIn: Lb, stress: Scalc },
    [transAxis]: { delta: signedB, force: 3*E*I*signedB/cubeSum, bendingLegIn: La1+La2, stress: Math.max(Sb_leg1,Sb_leg2) },
  };

  return {
    status,
    geometryType,
    plane: classification.plane || 'XY',
    stats: {
      Lreq,
      Scalc,
      ratio,
      genLeg: axialSpan_in,
      absLeg: Lb,
      dx: deltaA_in,
      La1_in: La1,
      La2_in: La2,
      Lb_in: Lb,
      deltaA_in,
      deltaB_in,
      deltaB1_in,
      deltaB2_in,
      axialAxis, transverseAxis: transAxis, axisReactions,
      Sb_offset,
      Sb_leg1,
      Sb_leg2,
      S_corner1,
      S_corner2,
      unit: 'in/psi',
    },
    warnings,
    assumptions: [
      ...assumptions,
      `Z-shape screening absorbs total ${axialAxis}-axis expansion (${axialSpan_in.toFixed(2)} in) with transverse ${transAxis}-leg (${Lb.toFixed(2)} in).`,
      `Transverse expansion is distributed across parallel legs La1=${La1.toFixed(2)} in and La2=${La2.toFixed(2)} in by cubic compliance (La1³ + La2³).`,
    ],
    diagnostics: [],
    formulaIds: ['THERMAL_EXPANSION_ALPHA_L_DT', 'SIMPLIFIED_2D_Z_SERIES_SHARING', 'SIMPLIFIED_2D_REQUIRED_LEG'],
    formulaTrace: [
      {
        id: 'THERMAL_EXPANSION_ALPHA_L_DT',
        name: 'Z-shape net axial & transverse thermal expansion',
        expression: `delta_${axialAxis} = |La1 + La2| × strain; delta_${transAxis} = Lb × strain`,
        substitution: `delta_${axialAxis} = ${deltaA_in.toFixed(4)} in, delta_${transAxis} = ${deltaB_in.toFixed(4)} in`,
        values: { La1, La2, Lb, axialSpan_in, deltaA_in, deltaB_in },
        units: 'in',
        result: deltaA_in,
      },
      {
        id: 'SIMPLIFIED_2D_Z_SERIES_SHARING',
        name: 'Z-shape series flexural sharing & corner stress',
        expression: 'Sb_offset = 3·E·OD·delta_a / Lb²; delta_bi = delta_b · La_i³/(La1³+La2³); Sb_ai = 3·E·OD·delta_bi / La_i²',
        substitution: `Sb_offset = ${Sb_offset.toFixed(2)} psi, Sb_a1 = ${Sb_leg1.toFixed(2)} psi, Sb_a2 = ${Sb_leg2.toFixed(2)} psi, Smax = ${Scalc.toFixed(2)} psi`,
        values: { Sb_offset, deltaB1_in, deltaB2_in, Sb_leg1, Sb_leg2, S_corner1, S_corner2, Scalc },
        units: 'psi',
        result: Scalc,
      },
      {
        id: 'SIMPLIFIED_2D_REQUIRED_LEG',
        name: 'Required Z-bend offset leg length',
        expression: 'Lreq_offset = sqrt((3·E·OD·delta_a) / Sa)',
        substitution: `Lreq_offset = ${Lreq_offset?.toFixed(2) ?? 'unavailable'} in`,
        values: { E, od, deltaA_in, Sa, Lreq_offset },
        units: 'in',
        result: Lreq_offset,
      },
    ],
  };
}
