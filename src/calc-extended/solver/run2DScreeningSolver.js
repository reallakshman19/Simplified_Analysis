import pipeProps from '../db/pipe_properties.json' with { type: 'json' };
import expansionCoeffs from '../db/expansion_coefficients.json' with { type: 'json' };
import modulusData from '../db/modulus_elasticity.json' with { type: 'json' };
import { readFiniteNumber } from '../../core/solvers/readFiniteNumber.js';
import { solveSimplified2D } from '../../core/solvers/simplified2d/solveSimplified2D.js';
import { classifySimplified2DGeometry } from '../../core/solvers/simplified2d/classify2DGeometry.js';
import { PLANE_AXES, mergeConsecutiveMacroLegs, projectDirectionsToInches } from '../../core/solvers/simplified2d/simplified2dHelpers.js';
import { buildManual2DProfile } from './buildManual2DProfile.js';

function interpolateDB(rows, temp, key) {
  if (!Array.isArray(rows) || rows.length === 0) return NaN;
  const sorted = [...rows].sort((a, b) => a.temp_F - b.temp_F);
  if (temp <= sorted[0].temp_F) return sorted[0][key];
  if (temp >= sorted[sorted.length - 1].temp_F) return sorted[sorted.length - 1][key];
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (temp >= a.temp_F && temp <= b.temp_F) {
      if (b.temp_F === a.temp_F) return a[key];
      const frac = (temp - a.temp_F) / (b.temp_F - a.temp_F);
      return a[key] + frac * (b[key] - a[key]);
    }
  }
  return sorted[0][key];
}

function buildNotQualified2DResult({ code, message, methodology, methodologyLabel, maxStress = 20000 }) {
  const blockedAxis = {
    netDiff: null,
    bendingLeg: null,
    delta: null,
    force: null,
    stress: null,
    maxStress,
    status: 'NOT_QUALIFIED',
  };
  return {
    axes: { X: { ...blockedAxis }, Y: { ...blockedAxis }, Z: { ...blockedAxis } },
    mist: { status: 'NOT_APPLICABLE', isQualified: false, interactionRatio: null, K: null, diagnostic: null },
    flange: {
      methodId: 'KOVES_FLANGE_SCREENING',
      formulaIds: [],
      applicable: false,
      isQualified: false,
      basis: null,
      ratingPsi: null,
      gasketG_in: null,
      equivalentLoad: null,
      allowableCapacity: null,
      diagnostic: null,
      status: 'NOT_APPLICABLE',
    },
    simplified2D: null,
    warnings: [],
    diagnostics: [{ severity: 'ERROR', code, message }],
    formulaTrace: [],
    assumptions: [
      '2D Solver uses Simplified 2D planar screening (L-Shape, Z-Shape, Kellogg Elastic-Center U-Loop, Offset, Multi-Leg).',
      'Calculation blocked until valid pipe properties, material data, temperatures, and planar geometry are supplied.',
    ],
    methodology,
    methodId: 'SIMPLIFIED_2D_MULTI_LEG',
    formulaIds: [],
    unitSystem: { coordinate: 'ft', force: 'lbf', stress: 'psi', moment: 'in-lbf', length: 'in' },
    status: 'NOT_QUALIFIED',
    meta: {
      schemaVersion: 'extended-calc-v1',
      methodMode: 'SIMPLIFIED_2D',
      solverEngine: 'solveSimplified2D',
      methodology,
      methodologyUsed: methodologyLabel,
    },
  };
}

function buildOrderedRouteSegments(nodes = [], segments = [], anchors = {}) {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map(nodes.map((n) => [n.id, []]));
  for (const seg of segments) {
    if (!adj.has(seg.startNodeId) || !adj.has(seg.endNodeId)) continue;
    adj.get(seg.startNodeId).push({ neighborId: seg.endNodeId, seg });
    adj.get(seg.endNodeId).push({ neighborId: seg.startNodeId, seg });
  }

  const startId = anchors?.anchor1 && nodeMap.has(anchors.anchor1)
    ? anchors.anchor1
    : nodes[0]?.id;
  const endId = anchors?.anchor2 && nodeMap.has(anchors.anchor2)
    ? anchors.anchor2
    : nodes[nodes.length - 1]?.id;

  const ordered = [];
  const visitedNodes = new Set();
  let cur = startId;
  let guard = 0;
  while (cur && guard < segments.length + 5) {
    guard += 1;
    visitedNodes.add(cur);
    if (cur === endId && ordered.length > 0) break;
    const nextEdge = (adj.get(cur) || []).find(({ neighborId }) => !visitedNodes.has(neighborId));
    if (!nextEdge) break;
    const a = nodeMap.get(cur);
    const b = nodeMap.get(nextEdge.neighborId);
    ordered.push({
      id: nextEdge.seg.id || `s${ordered.length + 1}`,
      start: [a.x, a.y, a.z ?? 0],
      end: [b.x, b.y, b.z ?? 0],
    });
    cur = nextEdge.neighborId;
  }

  const fallbackSegments = ordered.length === segments.length
    ? ordered
    : segments.map((seg, idx) => {
        const a = nodeMap.get(seg.startNodeId);
        const b = nodeMap.get(seg.endNodeId);
        return {
          id: seg.id || `s${idx + 1}`,
          start: [a?.x ?? 0, a?.y ?? 0, a?.z ?? 0],
          end: [b?.x ?? 0, b?.y ?? 0, b?.z ?? 0],
        };
      });

  return fallbackSegments;
}

const METHOD_DISPLAY_NAME = Object.freeze({
  SIMPLIFIED_2D_L_SHAPE: 'Simplified 2D L-Shape',
  SIMPLIFIED_2D_Z_SHAPE: 'Simplified 2D Z-Shape',
  SIMPLIFIED_2D_LOOP_OR_MULTI_LEG: 'Simplified 2D U-Loop (Kellogg)',
  SIMPLIFIED_2D_OFFSET: 'Simplified 2D Offset',
  SIMPLIFIED_2D_MULTI_LEG: 'Simplified 2D Multi-Leg',
});

function formatMethodologyUsed(methodology, s2dMethodId, fallbackReason = false) {
  const baseName = fallbackReason && s2dMethodId === 'SIMPLIFIED_2D_LOOP_OR_MULTI_LEG'
    ? 'Simplified 2D Multi-Leg Fallback'
    : (METHOD_DISPLAY_NAME[s2dMethodId] || 'Simplified 2D Screening');
  return methodology === '2D_BUNDLE'
    ? `Simp. 2D Bundle Equations — ${baseName} (+ Friction)`
    : `Fluor — ${baseName}`;
}

/**
 * Unified 2D Solver screening engine backed directly by `solveSimplified2D`
 * (L-Shape corner SRSS, Z-Shape cubic flexural sharing + corner SRSS,
 * SPL2 Kellogg Elastic-Center U-Loop, Offset, and Multi-Leg).
 */
export function run2DScreeningSolver({
  shape = null,
  geometry = null,
  nodes: rawNodes,
  segments: rawSegments,
  anchors: rawAnchors,
  plane: rawPlane = 'XY',
  inputs = {},
  constraints = {},
  methodology = 'FLUOR',
} = {}) {
  const maxStressRaw = readFiniteNumber(constraints?.maxStress === undefined ? 20000 : constraints.maxStress);
  const maxStress = maxStressRaw !== null && maxStressRaw > 0 ? maxStressRaw : 20000;
  const methodologyLabel = methodology === '2D_BUNDLE'
    ? 'Simp. 2D Bundle Equations — Simplified 2D Screening'
    : 'Fluor — Simplified 2D Screening';

  const {
    material,
    pipeSize,
    schedule,
    tInstall,
    tOperate,
    corrosionAllowance = 0,
    millTolerance = 0,
    frictionFactor = 0,
  } = inputs ?? {};

  const expansion = expansionCoeffs.find((m) => m.material === material);
  const modulus = modulusData.find((m) => m.material === material);
  if (!expansion || !modulus) {
    return buildNotQualified2DResult({
      code: 'EXT_MATERIAL_UNSUPPORTED',
      message: `Material "${material ?? '—'}" is not supported in expansion_coefficients.json / modulus_elasticity.json.`,
      methodology,
      methodologyLabel,
      maxStress,
    });
  }

  const pipe = pipeProps.find((p) => p.nominal_size === Number(pipeSize) && String(p.schedule) === String(schedule));
  if (!pipe) {
    return buildNotQualified2DResult({
      code: 'EXT_PIPE_SECTION_UNSUPPORTED',
      message: `NPS ${pipeSize ?? '—'}, schedule ${schedule ?? '—'} is unsupported.`,
      methodology,
      methodologyLabel,
      maxStress,
    });
  }

  const expTemps = expansion.data.map((r) => r.temp_F);
  const modTemps = modulus.data.map((r) => r.temp_F);
  const minTemp = Math.max(Math.min(...expTemps), Math.min(...modTemps));
  const maxTemp = Math.min(Math.max(...expTemps), Math.max(...modTemps));
  const temp = readFiniteNumber(tOperate);
  const installTemp = readFiniteNumber(tInstall === undefined ? 70 : tInstall);

  if (temp === null || temp < minTemp || temp > maxTemp) {
    return buildNotQualified2DResult({
      code: 'EXT_OPERATING_TEMPERATURE_OUT_OF_RANGE',
      message: `Enter an operating temperature between ${minTemp} °F and ${maxTemp} °F for ${material}.`,
      methodology,
      methodologyLabel,
      maxStress,
    });
  }
  if (installTemp === null || installTemp < minTemp || installTemp > maxTemp) {
    return buildNotQualified2DResult({
      code: 'EXT_INSTALL_TEMPERATURE_OUT_OF_RANGE',
      message: `Enter an installation temperature between ${minTemp} °F and ${maxTemp} °F for ${material}.`,
      methodology,
      methodologyLabel,
      maxStress,
    });
  }

  const allowance = readFiniteNumber(corrosionAllowance);
  const tolerance = readFiniteNumber(millTolerance);
  if (allowance === null || allowance < 0 || tolerance === null || tolerance < 0 || tolerance >= 100) {
    return buildNotQualified2DResult({
      code: 'EXT_WALL_ADJUSTMENTS_INVALID',
      message: 'Enter a non-negative corrosion allowance and a mill tolerance below 100%.',
      methodology,
      methodologyLabel,
      maxStress,
    });
  }

  const effectiveWall = pipe.t * (1 - tolerance / 100) - allowance;
  const innerDia = pipe.OD - 2 * effectiveWall;
  if (!(effectiveWall > 0) || !(innerDia > 0)) {
    return buildNotQualified2DResult({
      code: 'EXT_EFFECTIVE_WALL_INVALID',
      message: 'Effective wall thickness must be positive after corrosion allowance and mill tolerance.',
      methodology,
      methodologyLabel,
      maxStress,
    });
  }

  const friction = readFiniteNumber(frictionFactor === undefined ? 0 : frictionFactor);
  if (friction === null || friction < 0) {
    return buildNotQualified2DResult({
      code: 'EXT_FRICTION_FACTOR_INVALID',
      message: 'Enter a non-negative guide friction factor.',
      methodology,
      methodologyLabel,
      maxStress,
    });
  }
  const forceMultiplier = methodology === '2D_BUNDLE' ? 1 + friction : 1;

  const OD = pipe.OD;
  const I_eff = (Math.PI / 64) * (Math.pow(OD, 4) - Math.pow(innerDia, 4));
  const eOperate = interpolateDB(expansion.data, temp, 'expansion_in_per_100ft') / 100;
  const eInstall = interpolateDB(expansion.data, installTemp, 'expansion_in_per_100ft') / 100;
  const e = eOperate - eInstall;
  const e_100ft = e * 100;
  const E = interpolateDB(modulus.data, temp, 'modulus_ksi') * 1e6;

  let nodes = rawNodes;
  let segments = rawSegments;
  let anchors = rawAnchors;
  let geometryTypeHint;
  let loopDims = {};

  if (shape) {
    const profile = buildManual2DProfile(shape, geometry);
    nodes = profile.nodes;
    segments = profile.segments;
    anchors = profile.anchors;
    if (shape === 'L-Shape') geometryTypeHint = 'L_SHAPE';
    else if (shape === 'Z-Shape') geometryTypeHint = 'Z_SHAPE';
    else if (shape === 'U-Loop') {
      geometryTypeHint = 'LOOP_OR_MULTI_LEG';
      loopDims = { S_ft: geometry.L, G_ft: geometry.L, H_ft: geometry.H, W_ft: geometry.W };
    }
  }

  const orderedSegments = buildOrderedRouteSegments(nodes, segments, anchors);
  const classification = classifySimplified2DGeometry({ segments: orderedSegments, unit: 'ft' });
  const plane = classification.plane || rawPlane || 'XY';
  const [uAxis, vAxis] = PLANE_AXES[plane] || PLANE_AXES.XY;
  const wAxis = ['X', 'Y', 'Z'].find((ax) => ax !== uAxis && ax !== vAxis);

  const legsIn = projectDirectionsToInches(classification.directions || [], plane, 12);
  const macroLegs = mergeConsecutiveMacroLegs(legsIn);
  const signedNetU_in = legsIn.reduce((sum, l) => sum + l.du_in, 0);
  const signedNetV_in = legsIn.reduce((sum, l) => sum + l.dv_in, 0);
  const signedNetU_ft = signedNetU_in / 12;
  const signedNetV_ft = signedNetV_in / 12;

  const s2dParams = {
    unit: 'ft',
    od_in: OD,
    t_in: effectiveWall,
    E_psi: E,
    Sa_psi: maxStress,
    e_100ft: Math.abs(e_100ft) > 0 ? Math.abs(e_100ft) : 0,
    ...loopDims,
  };

  let s2d;
  if (Math.abs(e) < 1e-12) {
    if (['EMPTY', 'SINGLE_LEG', 'STRAIGHT_RUN', 'NON_PLANAR_3D'].includes(classification.geometryType) || !classification.isPlanar) {
      s2d = solveSimplified2D({ segments: orderedSegments, unit: 'ft', geometryType: geometryTypeHint }, { ...s2dParams, e_100ft: 0 });
    } else {
      const zeroMethodMap = {
        L_SHAPE: 'SIMPLIFIED_2D_L_SHAPE',
        Z_SHAPE: 'SIMPLIFIED_2D_Z_SHAPE',
        LOOP_OR_MULTI_LEG: 'SIMPLIFIED_2D_LOOP_OR_MULTI_LEG',
        OFFSET: 'SIMPLIFIED_2D_OFFSET',
        MULTI_LEG: 'SIMPLIFIED_2D_MULTI_LEG',
      };
      s2d = {
        moduleId: 'simplified-2d',
        methodId: zeroMethodMap[geometryTypeHint || classification.geometryType] || 'SIMPLIFIED_2D_MULTI_LEG',
        formulaIds: ['THERMAL_EXPANSION_ALPHA_L_DT'],
        status: 'PASS',
        engineeringLevel: 'SCREENING',
        results: {
          classification,
          stats: { Lreq: 0, Scalc: 0, ratio: 0, genLeg: Math.abs(signedNetU_in), absLeg: Math.abs(signedNetV_in), dx: 0, unit: 'in/psi' },
        },
        warnings: ['Zero differential thermal expansion (tOperate = tInstall); zero thermal expansion stress.'],
        assumptions: [`Differential thermal strain e(${temp} °F) - e(${installTemp} °F) = 0.`],
        diagnostics: [],
        formulaTrace: [],
      };
    }
  } else {
    s2d = solveSimplified2D({ segments: orderedSegments, unit: 'ft', geometryType: geometryTypeHint }, s2dParams);
  }

  if (s2d.status === 'NOT_QUALIFIED' || s2d.diagnostics?.some((d) => d.severity === 'ERROR')) {
    const firstErr = s2d.diagnostics?.[0] || { code: 'SIMPLIFIED_2D_NOT_QUALIFIED', message: '2D geometry could not be qualified.' };
    return buildNotQualified2DResult({
      code: firstErr.code,
      message: firstErr.message,
      methodology,
      methodologyLabel: formatMethodologyUsed(methodology, s2d.methodId),
      maxStress,
    });
  }

  const stats = s2d.results?.stats || {};
  const strain = e / 12;
  const strainSign = e < 0 ? -1 : 1;
  const forceSign = (delta) => (delta < 0 ? -1 : delta > 0 ? 1 : strainSign);
  const deltaU_in = signedNetU_in * strain;
  const deltaV_in = signedNetV_in * strain;

  const totalAbsU_in = macroLegs.filter((l) => l.axis === uAxis).reduce((s, l) => s + l.length_in, 0);
  const totalAbsV_in = macroLegs.filter((l) => l.axis === vAxis).reduce((s, l) => s + l.length_in, 0);

  let uRow;
  let vRow;
  if (Math.abs(e) < 1e-12) {
    uRow = { netDiff: signedNetU_ft, bendingLeg: totalAbsV_in / 12, delta: 0, force: 0, stress: 0, maxStress, status: 'PASS' };
    vRow = { netDiff: signedNetV_ft, bendingLeg: totalAbsU_in / 12, delta: 0, force: 0, stress: 0, maxStress, status: 'PASS' };
  } else if (s2d.methodId === 'SIMPLIFIED_2D_LOOP_OR_MULTI_LEG' && Number.isFinite(stats.Ix)) {
    const fxVal = strainSign * (stats.Fx || 0) * forceMultiplier;
    const fzVal = strainSign * (stats.Fz ?? stats.Fy ?? 0) * forceMultiplier;
    const sMax = stats.max_stress ?? stats.Scalc ?? 0;
    const uIsLoopAxis = Math.abs(signedNetU_in) >= Math.abs(signedNetV_in);
    const loopRow = {
      netDiff: uIsLoopAxis ? signedNetU_ft : signedNetV_ft,
      bendingLeg: (stats.H_ft ?? 0) * 2,
      delta: strainSign * (stats.delta_Lx || 0),
      force: fxVal,
      stress: sMax,
      maxStress,
      status: sMax <= maxStress ? 'PASS' : 'FAIL',
    };
    const guideRow = {
      netDiff: uIsLoopAxis ? signedNetV_ft : signedNetU_ft,
      bendingLeg: 0,
      delta: uIsLoopAxis ? deltaV_in : deltaU_in,
      force: fzVal,
      stress: 0,
      maxStress,
      status: 'PASS',
    };
    uRow = uIsLoopAxis ? loopRow : guideRow;
    vRow = uIsLoopAxis ? guideRow : loopRow;
  } else if (s2d.methodId === 'SIMPLIFIED_2D_Z_SHAPE') {
    const axialIsU = Math.abs(Math.abs(signedNetU_in) - (stats.genLeg ?? -1)) < 1e-3;
    const axialDelta = strainSign * (stats.deltaA_in ?? Math.abs(axialIsU ? deltaU_in : deltaV_in));
    const transDelta = strainSign * (stats.deltaB_in ?? Math.abs(axialIsU ? deltaV_in : deltaU_in));
    const Lb = stats.Lb_in || 1;
    const La1 = stats.La1_in || 1;
    const La2 = stats.La2_in || 1;
    const axialForce = forceSign(axialDelta) * ((3 * E * I_eff * Math.abs(axialDelta)) / Math.pow(Lb, 3)) * forceMultiplier;
    const transForce = forceSign(transDelta) * (3 * E * I_eff * ((stats.deltaB1_in / Math.pow(La1, 3)) + (stats.deltaB2_in / Math.pow(La2, 3)))) * forceMultiplier;
    const axialStress = stats.Scalc ?? 0;
    const transStress = Math.max(stats.Sb_leg1 ?? 0, stats.Sb_leg2 ?? 0);
    const axialRow = {
      netDiff: axialIsU ? signedNetU_ft : signedNetV_ft,
      bendingLeg: Lb / 12,
      delta: axialDelta,
      force: axialForce,
      stress: axialStress,
      maxStress,
      status: axialStress <= maxStress ? 'PASS' : 'FAIL',
    };
    const transRow = {
      netDiff: axialIsU ? signedNetV_ft : signedNetU_ft,
      bendingLeg: (La1 + La2) / 12,
      delta: transDelta,
      force: transForce,
      stress: transStress,
      maxStress,
      status: transStress <= maxStress ? 'PASS' : 'FAIL',
    };
    uRow = axialIsU ? axialRow : transRow;
    vRow = axialIsU ? transRow : axialRow;
  } else if (s2d.methodId === 'SIMPLIFIED_2D_L_SHAPE') {
    const Lv = stats.Lv_in || totalAbsV_in || 1;
    const Lu = stats.Lu_in || totalAbsU_in || 1;
    const sU = (3 * E * OD * Math.abs(deltaU_in)) / Math.pow(Lv, 2);
    const sV = (3 * E * OD * Math.abs(deltaV_in)) / Math.pow(Lu, 2);
    uRow = {
      netDiff: signedNetU_ft,
      bendingLeg: Lv / 12,
      delta: deltaU_in,
      force: forceSign(deltaU_in) * ((3 * E * I_eff * Math.abs(deltaU_in)) / Math.pow(Lv, 3)) * forceMultiplier,
      stress: sU,
      maxStress,
      status: sU <= maxStress ? 'PASS' : 'FAIL',
    };
    vRow = {
      netDiff: signedNetV_ft,
      bendingLeg: Lu / 12,
      delta: deltaV_in,
      force: forceSign(deltaV_in) * ((3 * E * I_eff * Math.abs(deltaV_in)) / Math.pow(Lu, 3)) * forceMultiplier,
      stress: sV,
      maxStress,
      status: sV <= maxStress ? 'PASS' : 'FAIL',
    };
  } else {
    const legV = totalAbsV_in || 1;
    const legU = totalAbsU_in || 1;
    const sMax = stats.Scalc ?? 0;
    const sU = Math.min(sMax, (3 * E * OD * Math.abs(deltaU_in)) / Math.pow(legV, 2) || sMax);
    const sV = Math.min(sMax, (3 * E * OD * Math.abs(deltaV_in)) / Math.pow(legU, 2) || sMax);
    uRow = {
      netDiff: signedNetU_ft,
      bendingLeg: legV / 12,
      delta: deltaU_in,
      force: forceSign(deltaU_in) * ((3 * E * I_eff * Math.abs(deltaU_in)) / Math.pow(legV, 3)) * forceMultiplier,
      stress: sU,
      maxStress,
      status: sU <= maxStress ? 'PASS' : 'FAIL',
    };
    vRow = {
      netDiff: signedNetV_ft,
      bendingLeg: legU / 12,
      delta: deltaV_in,
      force: forceSign(deltaV_in) * ((3 * E * I_eff * Math.abs(deltaV_in)) / Math.pow(legU, 3)) * forceMultiplier,
      stress: sV,
      maxStress,
      status: sV <= maxStress ? 'PASS' : 'FAIL',
    };
  }

  const axes = {
    [uAxis]: uRow,
    [vAxis]: vRow,
    [wAxis]: { netDiff: 0, bendingLeg: 0, delta: 0, force: 0, stress: 0, maxStress, status: 'PASS' },
  };

  const governingStress = Number.isFinite(stats.Scalc) ? stats.Scalc : Math.max(Math.abs(uRow.stress), Math.abs(vRow.stress));
  const isOverstressed = governingStress > maxStress || s2d.status === 'FAIL' || Object.values(axes).some((a) => a.status === 'FAIL');
  const status = isOverstressed ? 'FAILED' : 'SCREENING_ONLY';
  const fallbackUsed = s2d.methodId === 'SIMPLIFIED_2D_LOOP_OR_MULTI_LEG' && !Number.isFinite(stats.Ix);
  const methodologyUsed = formatMethodologyUsed(methodology, s2d.methodId, fallbackUsed);

  const scaledSimplified2D = {
    ...s2d,
    results: {
      ...s2d.results,
      stats: {
        ...stats,
        ...(Number.isFinite(stats.Fx) ? { Fx: stats.Fx * forceMultiplier } : {}),
        ...(Number.isFinite(stats.Fy) ? { Fy: stats.Fy * forceMultiplier } : {}),
        ...(Number.isFinite(stats.Fz) ? { Fz: stats.Fz * forceMultiplier } : {}),
        forceMultiplier,
      },
    },
  };

  const warnings = [...(s2d.warnings || [])];
  if (e < 0) {
    warnings.push(`Thermal contraction service (tOperate=${temp} °F < tInstall=${installTemp} °F): flexural stress evaluated using contraction magnitude.`);
  }

  return {
    axes,
    simplified2D: scaledSimplified2D,
    mist: { status: 'NOT_APPLICABLE', isQualified: false, interactionRatio: null, K: null, diagnostic: null },
    flange: {
      methodId: 'KOVES_FLANGE_SCREENING',
      formulaIds: [],
      applicable: false,
      isQualified: false,
      basis: null,
      ratingPsi: null,
      gasketG_in: null,
      equivalentLoad: null,
      allowableCapacity: null,
      diagnostic: null,
      status: 'NOT_APPLICABLE',
    },
    warnings,
    diagnostics: [...(s2d.diagnostics || [])],
    formulaTrace: [
      {
        id: 'THERMAL_EXPANSION_DIFF',
        name: 'Differential Thermal Expansion Strain',
        expression: 'e = e(tOperate) - e(tInstall)',
        values: {
          tOperate_F: temp,
          tInstall_F: installTemp,
          eOperate_in_100ft: eOperate * 100,
          eInstall_in_100ft: eInstall * 100,
          eDiff_in_100ft: e_100ft,
          OD,
          t_eff: effectiveWall,
          I_eff,
          E,
          forceMultiplier,
        },
      },
      ...(s2d.formulaTrace || []),
    ],
    assumptions: [
      ...(s2d.assumptions || []),
      `Thermal expansion differential e = e(${temp} °F) - e(${installTemp} °F) = ${e_100ft.toFixed(4)} in/100ft.`,
      ...(methodology === '2D_BUNDLE'
        ? [`2D Bundle guide friction multiplier (1 + mu = ${forceMultiplier.toFixed(3)}) scales reaction forces only; flexural bending stress reflects displacement demand.`]
        : []),
    ],
    methodology,
    methodId: s2d.methodId,
    formulaIds: s2d.formulaIds || [],
    unitSystem: { coordinate: 'ft', force: 'lbf', stress: 'psi', moment: 'in-lbf', length: 'in' },
    engineeringDataSource: {
      pipeSection: { table: 'pipe_properties.json', resolvedNps: pipe.nominal_size, resolvedSchedule: pipe.schedule },
      thermalExpansion: { table: 'expansion_coefficients.json', resolvedMaterial: expansion.material },
      elasticModulus: { table: 'modulus_elasticity.json', resolvedMaterial: modulus.material },
    },
    status,
    meta: {
      schemaVersion: 'extended-calc-v1',
      methodMode: 'SIMPLIFIED_2D',
      solverEngine: 'solveSimplified2D',
      methodology,
      methodologyUsed,
      unitSystem: { coordinate: 'ft' },
      tInstall: installTemp,
      tOperate: temp,
      eOperate,
      eInstall,
      e,
      E,
      I_eff,
      OD,
      pipeSize,
      pipeSchedule: schedule,
      forceMultiplier,
    },
  };
}
