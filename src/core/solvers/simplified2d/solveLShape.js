import { classifySimplified2DGeometry } from './classify2DGeometry.js';
import {
  buildScreeningFailure,
  evaluateScreeningStatus,
  projectDirectionsToInches,
  resolveSimplified2DParams,
} from './simplified2dHelpers.js';

/**
 * Axis-grouped L-shape guided cantilever screening across `(u, v)` plane directions.
 */
export function solveLShape({
  geometryType = 'L_SHAPE',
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

  const legs = projectDirectionsToInches(classification.directions || [], classification.plane || 'XY', resolved.scaleToIn);
  const Lu_in = legs.reduce((sum, leg) => sum + leg.absU_in, 0);
  const Lv_in = legs.reduce((sum, leg) => sum + leg.absV_in, 0);
  const netU_in = Math.abs(legs.reduce((sum, leg) => sum + leg.du_in, 0));
  const netV_in = Math.abs(legs.reduce((sum, leg) => sum + leg.dv_in, 0));

  if (Lu_in <= 0 || Lv_in <= 0) {
    return buildScreeningFailure({
      geometryType,
      status: 'NOT_QUALIFIED',
      warnings: [...warnings, 'L-shape screening requires non-zero legs along both orthogonal plane axes.'],
      assumptions,
      diagnostics: [{ severity: 'ERROR', code: 'SIMPLIFIED_2D_NO_FLEXIBILITY_LEG', message: 'Orthogonal absorbing leg length is zero.' }],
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

  const deltaU_in = netU_in * strain;
  const deltaV_in = netV_in * strain;

  const Sb_absorbV = (3 * E * od * deltaU_in) / (Lv_in * Lv_in);
  const Sb_absorbU = (3 * E * od * deltaV_in) / (Lu_in * Lu_in);
  const S_node = Math.hypot(Sb_absorbV, Sb_absorbU);

  const Lreq_v = Sa > 0 ? (deltaU_in > 0 ? Math.sqrt((3 * E * od * deltaU_in) / Sa) : 0) : null;
  const Lreq_u = Sa > 0 ? (deltaV_in > 0 ? Math.sqrt((3 * E * od * deltaV_in) / Sa) : 0) : null;
  const Lreq = Sa > 0 ? Math.max(Lreq_v, Lreq_u) : null;

  const genLeg = Math.max(netU_in, netV_in);
  const absLeg = Math.min(Lu_in, Lv_in);
  const dx = genLeg * strain;
  const Scalc = S_node;
  const ratio = Sa > 0 && Number.isFinite(Scalc) ? Scalc / Sa : null;
  const status = evaluateScreeningStatus(ratio);

  const uAxis = classification.uAxis || 'X';
  const vAxis = classification.vAxis || 'Y';
  const signedU = legs.reduce((sum,leg)=>sum+leg.du_in,0)*strain;
  const signedV = legs.reduce((sum,leg)=>sum+leg.dv_in,0)*strain;
  const I = resolved.I_in4;
  const axisReactions = I === null ? null : {
    [uAxis]: { delta:signedU, force:3*E*I*signedU/Lv_in**3, bendingLegIn:Lv_in, stress:Sb_absorbV },
    [vAxis]: { delta:signedV, force:3*E*I*signedV/Lu_in**3, bendingLegIn:Lu_in, stress:Sb_absorbU },
  };

  return {
    status,
    geometryType,
    plane: classification.plane || 'XY',
    stats: {
      Lreq,
      Lreq_u,
      Lreq_v,
      axisReactions,
      Scalc,
      S_node,
      Sb_absorbU,
      Sb_absorbV,
      ratio,
      genLeg,
      absLeg,
      dx,
      deltaU_in,
      deltaV_in,
      Lu_in,
      Lv_in,
      unit: 'in/psi',
    },
    warnings,
    assumptions: [
      ...assumptions,
      `Axis-grouped L-shape screening checks thermal expansion along ${uAxis} (${Lu_in.toFixed(2)} in) absorbed by ${vAxis} (${Lv_in.toFixed(2)} in) and vice versa, combined via corner SRSS.`,
      'This is a simplified screening check; verify elbow SIFs and nozzle loads before final design.',
    ],
    diagnostics: [],
    formulaIds: ['THERMAL_EXPANSION_ALPHA_L_DT', 'GUIDED_CANTILEVER_M_FL_OVER_2', 'SIMPLIFIED_2D_REQUIRED_LEG'],
    formulaTrace: [
      {
        id: 'THERMAL_EXPANSION_ALPHA_L_DT',
        name: 'Biaxial thermal expansions',
        expression: `delta_${uAxis} = L_${uAxis} × strain; delta_${vAxis} = L_${vAxis} × strain`,
        substitution: `delta_${uAxis} = ${Lu_in.toFixed(3)} × ${strain.toExponential(4)} = ${deltaU_in.toFixed(4)} in`,
        values: { Lu_in, Lv_in, netU_in, netV_in, strain, deltaU_in, deltaV_in },
        units: 'in',
        result: Math.max(deltaU_in, deltaV_in),
      },
      {
        id: 'GUIDED_CANTILEVER_M_FL_OVER_2',
        name: 'Orthogonal guided-cantilever leg stresses',
        expression: `Sb_${vAxis} = 3·E·OD·delta_${uAxis} / L_${vAxis}²; Sb_${uAxis} = 3·E·OD·delta_${vAxis} / L_${uAxis}²`,
        substitution: `max axis Sb = ${Math.max(Sb_absorbV, Sb_absorbU).toFixed(2)} psi; SRSS S_node = ${S_node.toFixed(2)} psi`,
        values: { E, od, Sb_absorbV, Sb_absorbU, S_node },
        units: 'psi',
        result: S_node,
      },
      {
        id: 'SIMPLIFIED_2D_REQUIRED_LEG',
        name: 'Required perpendicular absorbing leg',
        expression: 'Lreq = max(sqrt(3·E·OD·delta_u / Sa), sqrt(3·E·OD·delta_v / Sa))',
        substitution: `Lreq = ${Lreq?.toFixed(2) ?? 'unavailable'} in (ratio = ${ratio?.toFixed(4) ?? 'unavailable'})`,
        values: { Lreq_u, Lreq_v, Lreq, Sa, ratio },
        units: 'in',
        result: Lreq,
      },
    ],
  };
}

/** Backward-compatible export alias preserved for direct module callers. */
export const solveByGeneratingAndAbsorbingLegs = solveLShape;
