import { classifySimplified2DGeometry } from './classify2DGeometry.js';
import { solveMultiLeg } from './solveMultiLeg.js';
import {
  areDirectionsCollinearInPlane,
  buildScreeningFailure,
  evaluateScreeningStatus,
  mergeConsecutiveMacroLegs,
  projectDirectionsToInches,
  resolveSimplified2DParams,
} from './simplified2dHelpers.js';

/**
 * Solve sloped/diagonal or orthogonal 3-leg pipe offsets:
 * - For diagonal offset legs `(du, dv)`, resolve the thermal displacement component
 *   perpendicular to the true sloped leg length `L_diag = sqrt(du² + dv²)`.
 * - For orthogonal offsets without parallel opposite end legs, share transverse demand across
 *   same-axis legs via cubic compliance `(L1³ + L2³)`.
 */
export function solveOffset({
  geometryType = 'OFFSET',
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
  if (legsIn.length < 2 || areDirectionsCollinearInPlane(legsIn)) {
    return buildScreeningFailure({
      geometryType,
      status: 'NOT_QUALIFIED',
      warnings: [...warnings, 'Collinear diagonal or single-leg run has no perpendicular flexibility leg; simplified offset screening is not qualified.'],
      assumptions,
      diagnostics: [{ severity: 'ERROR', code: 'SIMPLIFIED_2D_NO_FLEXIBILITY_LEG', message: 'At least two non-collinear legs in the active plane are required.' }],
    });
  }

  const macroLegs = mergeConsecutiveMacroLegs(legsIn);
  const diagonalLegs = macroLegs.filter((leg) => leg.isDiagonal);

  if (diagonalLegs.length === 0) {
    return solveMultiLeg({
      geometryType,
      classification,
      segments,
      nodes,
      params,
      resolvedParams: resolved,
      assumptions: [...assumptions, 'Orthogonal offset screened via multi-leg cubic flexural sharing.'],
      warnings,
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

  const signedNetU_in = legsIn.reduce((sum, leg) => sum + leg.du_in, 0);
  const signedNetV_in = legsIn.reduce((sum, leg) => sum + leg.dv_in, 0);
  const netU_in = Math.abs(signedNetU_in);
  const netV_in = Math.abs(signedNetV_in);
  const totalU_in = legsIn.reduce((sum, leg) => sum + leg.absU_in, 0);
  const totalV_in = legsIn.reduce((sum, leg) => sum + leg.absV_in, 0);

  const signedDeltaU_in = signedNetU_in * strain;
  const signedDeltaV_in = signedNetV_in * strain;
  const deltaU_in = netU_in * strain;
  const deltaV_in = netV_in * strain;

  let maxDiagStress = 0;
  let governingNormalDisp = 0;
  let governingDiagLen = 0;
  let LreqDiagMax = 0;

  const diagDetails = diagonalLegs.map((leg) => {
    const L = leg.length_in;
    const normalDisp = L > 0 ? Math.abs(signedDeltaU_in * leg.dv_in - signedDeltaV_in * leg.du_in) / L : 0;
    const Sb_diag = L > 0 ? (3 * E * od * normalDisp) / (L * L) : 0;
    const Lreq_diag = Sa > 0 ? (normalDisp > 0 ? Math.sqrt((3 * E * od * normalDisp) / Sa) : 0) : null;
    if (Sb_diag >= maxDiagStress) {
      maxDiagStress = Sb_diag;
      governingNormalDisp = normalDisp;
      governingDiagLen = L;
    }
    if (Lreq_diag > LreqDiagMax) LreqDiagMax = Lreq_diag;
    return {
      segmentId: leg.segmentId,
      length_in: L,
      angleDeg: leg.angleDeg,
      normalDisp_in: normalDisp,
      Sb_psi: Sb_diag,
    };
  });

  // Also check orthogonal U/V legs if present alongside the sloped offset
  const orthoU = macroLegs.filter((leg) => !leg.isDiagonal && leg.axis === leg.uAxis);
  const orthoV = macroLegs.filter((leg) => !leg.isDiagonal && leg.axis === leg.vAxis);
  const sumCubeU = orthoU.reduce((sum, l) => sum + Math.pow(l.length_in, 3), 0);
  const sumCubeV = orthoV.reduce((sum, l) => sum + Math.pow(l.length_in, 3), 0);
  const Sb_orthoU = sumCubeU > 0 ? Math.max(...orthoU.map((l) => (3 * E * od * deltaV_in * l.length_in) / sumCubeU)) : 0;
  const Sb_orthoV = sumCubeV > 0 ? Math.max(...orthoV.map((l) => (3 * E * od * deltaU_in * l.length_in) / sumCubeV)) : 0;

  const Scalc = Math.max(maxDiagStress, Math.hypot(maxDiagStress, Math.max(Sb_orthoU, Sb_orthoV)));
  const Lreq = Sa > 0 ? Math.max(LreqDiagMax, Sa > 0 && deltaU_in > 0 && totalV_in > 0 ? Math.sqrt((3 * E * od * deltaU_in) / Sa) : 0) : null;
  const genLeg = Math.max(totalU_in, totalV_in);
  const absLeg = governingDiagLen || Math.min(totalU_in, totalV_in);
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
      governingNormalDisp,
      maxDiagStress,
      Sb_orthoU,
      Sb_orthoV,
      diagDetails,
      unit: 'in/psi',
    },
    warnings,
    assumptions: [
      ...assumptions,
      'Sloped offset resolves net thermal displacement normal to inclined leg(s) over true diagonal segment length.',
    ],
    diagnostics: [],
    formulaIds: ['THERMAL_EXPANSION_ALPHA_L_DT', 'SIMPLIFIED_2D_OFFSET_PROJECTION'],
    formulaTrace: [
      {
        id: 'THERMAL_EXPANSION_ALPHA_L_DT',
        name: 'Offset net planar thermal displacement',
        expression: 'delta_u = |sum du| × strain; delta_v = |sum dv| × strain',
        substitution: `delta_u = ${deltaU_in.toFixed(4)} in, delta_v = ${deltaV_in.toFixed(4)} in`,
        values: { netU_in, netV_in, deltaU_in, deltaV_in },
        units: 'in',
        result: dx,
      },
      {
        id: 'SIMPLIFIED_2D_OFFSET_PROJECTION',
        name: 'Inclined leg normal displacement & bending stress',
        expression: 'delta_n = |delta_u·dv - delta_v·du| / L_diag; Sb_diag = 3·E·OD·delta_n / L_diag²',
        substitution: `delta_n = ${governingNormalDisp.toFixed(4)} in on L_diag = ${governingDiagLen.toFixed(2)} in -> Sb_diag = ${maxDiagStress.toFixed(2)} psi, Smax = ${Scalc.toFixed(2)} psi`,
        values: { governingNormalDisp, governingDiagLen, maxDiagStress, Sb_orthoU, Sb_orthoV, Scalc },
        units: 'psi',
        result: Scalc,
      },
    ],
  };
}
