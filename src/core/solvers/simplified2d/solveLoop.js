import { classifySimplified2DGeometry } from './classify2DGeometry.js';
import { solveMultiLeg } from './solveMultiLeg.js';
import { readFiniteNumber } from '../readFiniteNumber.js';
import {
  buildScreeningFailure,
  evaluateScreeningStatus,
  mergeConsecutiveMacroLegs,
  projectDirectionsToInches,
  resolveSimplified2DParams,
} from './simplified2dHelpers.js';

/**
 * Pure port of the Kellogg / SPL2 elastic-center U-loop spreadsheet algorithm
 * (`public/spl2-bundle/js/spl2/spl2_loop_algo.js`).
 * Units: `S_ft, G_ft, H_ft, W_ft` in feet; `od_in, t_in` in inches;
 * `E_psi, Sa_psi` in psi; `e_100ft` in inches per 100 ft.
 */
export function evaluateKelloggElasticCenterLoop({
  S_ft,
  G_ft,
  H_ft,
  W_ft,
  od_in,
  t_in,
  E_psi,
  e_100ft,
  Sa_psi,
}) {
  const R = od_in * 1.5;
  const r2 = (od_in - t_in) / 2;
  const h = r2 > 0 ? (t_in * R) / (r2 * r2) : 0;
  const kRaw = h === 0 ? 0 : 1.65 / h;
  const betaRaw = h === 0 ? 0 : 0.9 / Math.pow(h, 2 / 3);
  const k = h === 0 ? 1.0 : Math.max(kRaw, 1.0);
  const beta = h === 0 ? 1.0 : Math.max(betaRaw, 1.0);

  const R_ft = R / 12;
  const L = 2 * Math.PI * R_ft * k + 2 * H_ft + G_ft - 8 * R_ft;
  const Z_bar = L === 0 ? 0 : ((Math.PI * R_ft * k + W_ft + H_ft - 4 * R_ft) * H_ft) / L;

  const AA = ((2 * W_ft + H_ft - 6 * R_ft) * Math.pow(H_ft, 2)) / 2;
  const BB = Math.pow(H_ft - 2 * R_ft, 3) / 6;
  const CC =
    (((Math.pow(H_ft, 2) + 3 * Math.pow(R_ft, 2) - 2 * H_ft * R_ft) * Math.PI) / 4
      + H_ft * R_ft
      - 2 * Math.pow(R_ft, 2))
    * 4
    * R_ft
    * k;
  const Ix = AA + BB + CC - Math.pow(Z_bar, 2) * L;

  const delta_Lx = (e_100ft / 100) * S_ft;
  const innerD = od_in - 2 * t_in;
  const I = (Math.PI / 64) * (Math.pow(od_in, 4) - Math.pow(innerD, 4));
  const Z_sec = (Math.PI / 32) * (Math.pow(od_in, 4) - Math.pow(innerD, 4)) / od_in;

  const Fx = Ix === 0 ? 0 : (E_psi * I * delta_Lx) / (Ix * Math.pow(12, 3));
  const Fhot = Fx * 0.8;
  const Fz = G_ft === 0 ? 0 : (Fx * Z_bar) / G_ft;

  const Sa_corner = Z_sec === 0 ? 0 : ((H_ft - Z_bar) * 12 * Fx * beta) / Z_sec;
  const Sb_top = Z_sec === 0 ? 0 : (Z_bar * 12 * Fx * beta) / Z_sec;
  const max_stress = Math.max(Sa_corner, Sb_top);

  return {
    R,
    h,
    k,
    beta,
    L,
    Z_bar,
    AA,
    BB,
    CC,
    Ix,
    I,
    Z_sec,
    delta_Lx,
    Fx,
    Fhot,
    Fz,
    Sa: Sa_corner,
    Sb: Sb_top,
    max_stress,
    ratio: Sa_psi > 0 ? max_stress / Sa_psi : null,
    withinAllowable: Sa_psi > 0 ? max_stress <= Sa_psi : null,
  };
}

function extractLoopGeometryFt(macroLegs = [], params = {}, scaleToIn = 1) {
  const paramScaleToFt = scaleToIn / 12;
  const S_param = readFiniteNumber(params.S_ft) ?? (readFiniteNumber(params.S) !== null ? readFiniteNumber(params.S) * paramScaleToFt : null);
  const G_param = readFiniteNumber(params.G_ft) ?? (readFiniteNumber(params.G) !== null ? readFiniteNumber(params.G) * paramScaleToFt : null);
  const H_param = readFiniteNumber(params.H_ft) ?? (readFiniteNumber(params.H) !== null ? readFiniteNumber(params.H) * paramScaleToFt : null);
  const W_param = readFiniteNumber(params.W_ft) ?? (readFiniteNumber(params.W) !== null ? readFiniteNumber(params.W) * paramScaleToFt : null);

  if ([S_param, G_param, H_param, W_param].every((v) => v !== null && v > 0)) {
    return { ok: true, S_ft: S_param, G_ft: G_param, H_ft: H_param, W_ft: W_param, asymmetricHeight: false };
  }

  for (let i = 0; i <= macroLegs.length - 3; i += 1) {
    const leg1 = macroLegs[i];
    const bridge = macroLegs[i + 1];
    const leg2 = macroLegs[i + 2];
    if (leg1.isDiagonal || bridge.isDiagonal || leg2.isDiagonal) continue;
    if (leg1.axis !== leg2.axis || bridge.axis === leg1.axis || leg1.sign === leg2.sign) continue;

    const runAxis = bridge.axis;
    const hasLeadIn = macroLegs.slice(0, i).some((leg) => leg.axis === runAxis && !leg.isDiagonal);
    const hasLeadOut = macroLegs.slice(i + 3).some((leg) => leg.axis === runAxis && !leg.isDiagonal);
    const hasExplicitLoopParams = [S_param, G_param, H_param, W_param].some((v) => v !== null);
    if (!hasExplicitLoopParams && (!hasLeadIn || !hasLeadOut)) continue;

    const S_auto = Math.abs(
      macroLegs
        .filter((leg) => leg.axis === runAxis)
        .reduce((sum, leg) => sum + ((runAxis === leg.uAxis ? leg.du_in : leg.dv_in) / 12), 0)
    );
    const H1_ft = leg1.length_in / 12;
    const H2_ft = leg2.length_in / 12;
    const H_auto = Math.min(H1_ft, H2_ft);
    const W_auto = bridge.length_in / 12;

    const S_ft = S_param ?? S_auto;
    const G_ft = G_param ?? S_ft;
    const H_ft = H_param ?? H_auto;
    const W_ft = W_param ?? W_auto;

    if ([S_ft, G_ft, H_ft, W_ft].every((v) => v > 0)) {
      return {
        ok: true,
        S_ft,
        G_ft,
        H_ft,
        W_ft,
        asymmetricHeight: Math.abs(H1_ft - H2_ft) > 1e-4,
      };
    }
  }
  return { ok: false };
}

/**
 * Solve U-loop routes using the SPL2 Kellogg elastic-center loop method when wall thickness `t`
 * and valid U-loop dimensions `(S, G, H, W)` are available; otherwise fall back explicitly to
 * generalized multi-leg guided-cantilever flexural sharing.
 */
export function solveLoop({
  geometryType = 'LOOP_OR_MULTI_LEG',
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

  if (resolved.strain === 0) {
    return buildScreeningFailure({
      geometryType,
      status: 'NOT_QUALIFIED',
      warnings: [...warnings, 'Thermal strain is zero (deltaT = 0); simplified expansion screening requires non-zero thermal expansion.'],
      assumptions,
      diagnostics: [{ severity: 'ERROR', code: 'SIMPLIFIED_2D_ZERO_THERMAL_STRAIN', message: 'Thermal strain is zero (deltaT = 0).' }],
    });
  }

  const legsIn = projectDirectionsToInches(classification.directions || [], classification.plane || 'XY', resolved.scaleToIn);
  const macroLegs = mergeConsecutiveMacroLegs(legsIn);
  const loopGeom = extractLoopGeometryFt(macroLegs, params, resolved.scaleToIn);

  if (!loopGeom.ok || resolved.t_in === null) {
    const reason = resolved.t_in === null
      ? 'Wall thickness t was not provided; Kellogg elastic-center flexibility h and SIF beta require t. Screened via multi-leg guided-cantilever fallback.'
      : 'Geometry lacks a complete U-loop profile; screened via multi-leg guided-cantilever fallback.';
    return solveMultiLeg({
      geometryType,
      classification,
      segments,
      nodes,
      params,
      resolvedParams: resolved,
      assumptions: [...assumptions, reason],
      warnings: [...warnings, reason],
    });
  }

  const kellogg = evaluateKelloggElasticCenterLoop({
    S_ft: loopGeom.S_ft,
    G_ft: loopGeom.G_ft,
    H_ft: loopGeom.H_ft,
    W_ft: loopGeom.W_ft,
    od_in: resolved.od_in,
    t_in: resolved.t_in,
    E_psi: resolved.E_psi,
    e_100ft: resolved.e_100ft,
    Sa_psi: resolved.Sa_psi,
  });

  const twoR_ft = (2 * kellogg.R) / 12;
  if (
    !Number.isFinite(kellogg.Ix)
    || kellogg.Ix <= 0
    || kellogg.L <= 0
    || loopGeom.H_ft <= twoR_ft
    || loopGeom.W_ft <= twoR_ft
    || kellogg.Sa < 0
    || kellogg.Sb < 0
  ) {
    const reason = 'Kellogg loop geometry bounds (H > 2R, W > 2R, L > 0, Ix > 0, non-negative branch stresses) were not met; screened via multi-leg guided-cantilever fallback.';
    return solveMultiLeg({
      geometryType,
      classification,
      segments,
      nodes,
      params,
      resolvedParams: resolved,
      assumptions: [...assumptions, reason],
      warnings: [...warnings, reason],
    });
  }

  const Scalc = kellogg.max_stress;
  const ratio = resolved.Sa_psi > 0 ? Scalc / resolved.Sa_psi : null;
  const status = evaluateScreeningStatus(ratio);
  const Lreq = resolved.Sa_psi > 0 && kellogg.delta_Lx > 0
    ? Math.sqrt((3 * resolved.E_psi * resolved.od_in * kellogg.delta_Lx) / resolved.Sa_psi)
    : resolved.Sa_psi > 0 ? 0 : null;

  const extraWarnings = [...warnings];
  if (loopGeom.asymmetricHeight) {
    extraWarnings.push('Asymmetric U-loop legs detected; Kellogg loop check conservatively uses the shorter leg height H.');
  }

  return {
    status,
    geometryType,
    plane: classification.plane || 'XY',
    stats: {
      Lreq,
      Scalc,
      ratio,
      genLeg: loopGeom.S_ft * 12,
      absLeg: 2 * loopGeom.H_ft * 12,
      dx: kellogg.delta_Lx,
      ...kellogg,
      S_ft: loopGeom.S_ft,
      G_ft: loopGeom.G_ft,
      H_ft: loopGeom.H_ft,
      W_ft: loopGeom.W_ft,
      unit: 'ft/in/lbf/psi',
    },
    warnings: extraWarnings,
    assumptions: [
      ...assumptions,
      `Screened with SPL2 Kellogg Elastic-Center Loop method (R = 1.5·D, S=${loopGeom.S_ft.toFixed(2)} ft, G=${loopGeom.G_ft.toFixed(2)} ft, H=${loopGeom.H_ft.toFixed(2)} ft, W=${loopGeom.W_ft.toFixed(2)} ft).`,
    ],
    diagnostics: [],
    formulaIds: ['KELLOGG_LOOP_ELASTIC_CENTER', 'GUIDED_CANTILEVER_M_FL_OVER_2'],
    formulaTrace: [
      {
        id: 'KELLOGG_LOOP_ELASTIC_CENTER',
        name: 'Kellogg elbow flexibility & centroid',
        expression: 'h = t·R / ((D-t)/2)²; k = max(1.65/h, 1); beta = max(0.9/h^(2/3), 1); Ix = AA + BB + CC - Z_bar²·L',
        substitution: `h=${kellogg.h.toFixed(4)}, k=${kellogg.k.toFixed(3)}, beta=${kellogg.beta.toFixed(3)}, Z_bar=${kellogg.Z_bar.toFixed(3)} ft, Ix=${kellogg.Ix.toFixed(2)} ft³`,
        values: { h: kellogg.h, k: kellogg.k, beta: kellogg.beta, L: kellogg.L, Z_bar: kellogg.Z_bar, Ix: kellogg.Ix },
        units: 'ft³',
        result: kellogg.Ix,
      },
      {
        id: 'GUIDED_CANTILEVER_M_FL_OVER_2',
        name: 'Kellogg loop reactions & intensified stresses',
        expression: 'Fx = E·I·delta_s / (Ix·1728); Sa = ((H - Z_bar)·12·Fx·beta)/Z; Sb = (Z_bar·12·Fx·beta)/Z',
        substitution: `Fx=${kellogg.Fx.toFixed(1)} lbf, Fz=${kellogg.Fz.toFixed(1)} lbf, Sa=${kellogg.Sa.toFixed(1)} psi, Sb=${kellogg.Sb.toFixed(1)} psi, max=${Scalc.toFixed(1)} psi`,
        values: { delta_Lx: kellogg.delta_Lx, Fx: kellogg.Fx, Fz: kellogg.Fz, Sa: kellogg.Sa, Sb: kellogg.Sb, max_stress: Scalc },
        units: 'psi',
        result: Scalc,
      },
    ],
  };
}
