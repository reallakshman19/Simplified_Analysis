import { readFiniteNumber } from '../readFiniteNumber.js';

export const LENGTH_TO_IN = Object.freeze({
  in: 1,
  inch: 1,
  inches: 1,
  ft: 12,
  foot: 12,
  feet: 12,
  mm: 1 / 25.4,
  m: 1000 / 25.4,
});

export const PLANE_AXES = Object.freeze({
  XY: ['X', 'Y'],
  XZ: ['X', 'Z'],
  YZ: ['Y', 'Z'],
});

const PSI_PER_MPA = 145.037737733757;
const EPS = 1e-6;

/** Normalize a raw length unit token and return its multiplier into inches (or null if unknown). */
export function resolveLengthUnitToIn(unit) {
  if (unit === undefined || unit === null || String(unit).trim() === '') return { unit: 'in', scaleToIn: 1 };
  const token = String(unit).trim().toLowerCase();
  const scaleToIn = LENGTH_TO_IN[token] ?? null;
  return scaleToIn ? { unit: token, scaleToIn } : { unit: token, scaleToIn: null };
}

/** Resolve a 3D endpoint `[x, y, z]` from inline coordinates, object coords, node maps, or node arrays. */
export function resolveEndpoint3D(nodes, ref) {
  if (Array.isArray(ref)) {
    return [Number(ref[0]) || 0, Number(ref[1]) || 0, Number(ref[2]) || 0];
  }
  if (ref && typeof ref === 'object') {
    if (Array.isArray(ref.pos)) {
      return [Number(ref.pos[0]) || 0, Number(ref.pos[1]) || 0, Number(ref.pos[2]) || 0];
    }
    return [Number(ref.x) || 0, Number(ref.y) || 0, Number(ref.z) || 0];
  }
  if (typeof ref === 'string' && nodes) {
    const node = Array.isArray(nodes)
      ? nodes.find((item) => item?.id === ref)
      : nodes[ref];
    if (node) return resolveEndpoint3D(null, node);
  }
  return [0, 0, 0];
}

/**
 * Extract 3D segment deltas, coordinate spans, and inch-normalized vectors from raw Simplified 2D input.
 */
export function extractSegmentVectors(input = {}, options = {}) {
  const unitInfo = resolveLengthUnitToIn(options.unit ?? input.unit);
  const scaleToIn = unitInfo.scaleToIn ?? 1;
  const nodes = input.nodes;
  const rawSegments = Array.isArray(input.segments) ? input.segments : [];

  const vectors = rawSegments.map((segment, index) => {
    const startRef = segment?.start ?? segment?.startNode ?? segment?.startNodeId;
    const endRef = segment?.end ?? segment?.endNode ?? segment?.endNodeId;
    const a = resolveEndpoint3D(nodes, startRef);
    const b = resolveEndpoint3D(nodes, endRef);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const chord = Math.hypot(dx, dy, dz);
    const trueLen = readFiniteNumber(segment?.trueLength);
    const length = chord > 1e-9 ? chord : (trueLen !== null && trueLen > 0 ? trueLen : 0);
    return {
      index,
      segmentId: segment?.id || `S${index + 1}`,
      start: a,
      end: b,
      dx,
      dy,
      dz,
      length,
      dx_in: dx * scaleToIn,
      dy_in: dy * scaleToIn,
      dz_in: dz * scaleToIn,
      length_in: length * scaleToIn,
      length_ft: (length * scaleToIn) / 12,
      rawSegment: segment,
    };
  });

  const nonZero = vectors.filter((v) => v.length > 1e-9);
  const spanX = nonZero.reduce((m, v) => Math.max(m, Math.abs(v.dx)), 0);
  const spanY = nonZero.reduce((m, v) => Math.max(m, Math.abs(v.dy)), 0);
  const spanZ = nonZero.reduce((m, v) => Math.max(m, Math.abs(v.dz)), 0);

  return {
    unit: unitInfo.unit,
    unitSupported: unitInfo.scaleToIn !== null,
    scaleToIn,
    vectors,
    nonZero,
    spans: { x: spanX, y: spanY, z: spanZ },
    hasX: spanX > EPS,
    hasY: spanY > EPS,
    hasZ: spanZ > EPS,
  };
}

/** Check whether all directional legs in a plane lie along a single collinear axis. */
export function areDirectionsCollinearInPlane(directions = []) {
  if (directions.length < 2) return false;
  const first = directions[0];
  const refU = first.du_in ?? first.du ?? 0;
  const refV = first.dv_in ?? first.dv ?? 0;
  const refLen = Math.hypot(refU, refV);
  if (refLen <= EPS) return true;
  return directions.every((dir) => {
    const u = dir.du_in ?? dir.du ?? 0;
    const v = dir.dv_in ?? dir.dv ?? 0;
    const len = Math.hypot(u, v);
    if (len <= EPS) return true;
    return Math.abs(refU * v - refV * u) <= EPS * refLen * len;
  });
}

/** Merge immediately consecutive legs lying along the same plane axis with matching sign. */
export function mergeConsecutiveMacroLegs(directions = []) {
  const merged = [];
  for (const dir of directions) {
    const prev = merged[merged.length - 1];
    if (
      prev
      && !prev.isDiagonal
      && !dir.isDiagonal
      && prev.axis === dir.axis
      && prev.sign === dir.sign
    ) {
      prev.du += dir.du;
      prev.dv += dir.dv;
      prev.dx += dir.dx;
      prev.dy += dir.dy;
      prev.dz += dir.dz;
      prev.length += dir.length;
      prev.length_in = (prev.length_in || 0) + (dir.length_in || 0);
      prev.du_in = (prev.du_in || 0) + (dir.du_in || 0);
      prev.dv_in = (prev.dv_in || 0) + (dir.dv_in || 0);
      prev.segmentIds.push(dir.segmentId);
    } else {
      merged.push({
        ...dir,
        segmentIds: [dir.segmentId],
      });
    }
  }
  return merged;
}

/**
 * Normalize engineering parameters across imperial (`E`, `od`, `t`, `alpha`, `deltaT`, `Sa`)
 * and metric / SPL2 aliases (`OD_mm`, `t_mm`, `alpha_mm_per_m_C`, `deltaT_C`, `E_MPa`, `E_msi`, `e_100ft`, `Sa_MPa`).
 */
export function resolveSimplified2DParams(params = {}, input = {}) {
  const unitInfo = resolveLengthUnitToIn(params.unit ?? input.unit);
  const od_in = readFiniteNumber(params.od_in ?? params.od ?? params.OD ?? params.D)
    ?? (readFiniteNumber(params.OD_mm) !== null ? readFiniteNumber(params.OD_mm) / 25.4 : null);
  const t_in = readFiniteNumber(params.t_in ?? params.t ?? params.wt_in ?? params.wt ?? params.wallThickness)
    ?? (readFiniteNumber(params.t_mm ?? params.wt_mm) !== null ? readFiniteNumber(params.t_mm ?? params.wt_mm) / 25.4 : null);

  let E_psi = readFiniteNumber(params.E_psi ?? params.E);
  if (E_psi === null && readFiniteNumber(params.E_msi) !== null) E_psi = readFiniteNumber(params.E_msi) * 1e6;
  if (E_psi === null && readFiniteNumber(params.E_ksi) !== null) E_psi = readFiniteNumber(params.E_ksi) * 1e3;
  if (E_psi === null && readFiniteNumber(params.E_MPa) !== null) E_psi = readFiniteNumber(params.E_MPa) * PSI_PER_MPA;

  let Sa_psi = readFiniteNumber(params.Sa_psi ?? params.Sa ?? params.SA ?? params.allowableStressPsi);
  if (Sa_psi === null && readFiniteNumber(params.Sa_MPa) !== null) Sa_psi = readFiniteNumber(params.Sa_MPa) * PSI_PER_MPA;

  const alphaF = readFiniteNumber(params.alpha_in_in_F ?? params.alpha);
  const alphaMmMC = readFiniteNumber(params.alpha_mm_per_m_C);
  const deltaTF_direct = readFiniteNumber(params.deltaT_F ?? params.deltaT);
  const deltaTC_direct = readFiniteNumber(params.deltaT_C);
  const e_100ft_direct = readFiniteNumber(params.e_100ft);

  let strain = null;
  let deltaT_F = deltaTF_direct;
  let alpha_per_F = alphaF;

  if (alphaMmMC !== null) {
    const dTC = deltaTC_direct ?? (deltaTF_direct !== null ? deltaTF_direct / 1.8 : null);
    if (dTC !== null) {
      strain = (alphaMmMC / 1000) * dTC;
      if (deltaT_F === null) deltaT_F = dTC * 1.8;
      if (alpha_per_F === null) alpha_per_F = (alphaMmMC / 1000) / 1.8;
    }
  }
  if (strain === null && alphaF !== null) {
    const dTF = deltaTF_direct ?? (deltaTC_direct !== null ? deltaTC_direct * 1.8 : null);
    if (dTF !== null) {
      strain = alphaF * dTF;
      deltaT_F = dTF;
    }
  }
  if (strain === null && e_100ft_direct !== null) {
    strain = e_100ft_direct / 1200;
  }

  const e_100ft = e_100ft_direct ?? (strain !== null ? strain * 1200 : null);
  const hasValidWall = od_in !== null && t_in !== null && od_in > 0 && t_in > 0 && 2 * t_in < od_in;
  const innerDia_in = hasValidWall ? od_in - 2 * t_in : null;
  const I_in4 = hasValidWall ? (Math.PI / 64) * (Math.pow(od_in, 4) - Math.pow(innerDia_in, 4)) : null;
  const Z_in3 = hasValidWall ? I_in4 / (od_in / 2) : null;

  const diagnostics = [];
  if (unitInfo.scaleToIn === null) {
    diagnostics.push({ severity: 'ERROR', code: 'SIMPLIFIED_2D_UNSUPPORTED_UNIT', message: `Unsupported geometry length unit "${unitInfo.unit}". Use in, ft, mm, or m.` });
  }
  if (E_psi === null || E_psi <= 0 || od_in === null || od_in <= 0 || (!params.allowMissingAllowable && (Sa_psi === null || Sa_psi <= 0))) {
    diagnostics.push({ severity: 'ERROR', code: 'SIMPLIFIED_2D_INVALID_PARAMS', message: 'Positive E (psi), pipe OD (in), and allowable stress Sa (psi) are required.' });
  }
  if (t_in !== null && (t_in <= 0 || (od_in !== null && 2 * t_in >= od_in))) {
    diagnostics.push({ severity: 'ERROR', code: 'SIMPLIFIED_2D_INVALID_WALL', message: 'Pipe wall thickness t must be positive and less than half the outside diameter.' });
  }
  if (strain === null) {
    diagnostics.push({ severity: 'ERROR', code: 'SIMPLIFIED_2D_INVALID_THERMAL_INPUT', message: 'Thermal expansion input (alpha & deltaT or e_100ft) is required.' });
  } else if (strain < 0) {
    diagnostics.push({ severity: 'ERROR', code: 'SIMPLIFIED_2D_CONTRACTION_UNSUPPORTED', message: 'Negative thermal strain (contraction) is outside simplified expansion screening.' });
  }

  return {
    unit: unitInfo.unit,
    scaleToIn: unitInfo.scaleToIn ?? 1,
    od_in,
    t_in,
    innerDia_in,
    I_in4,
    Z_in3,
    E_psi,
    E_msi: E_psi !== null ? E_psi / 1e6 : null,
    Sa_psi: Sa_psi > 0 ? Sa_psi : null,
    alpha_per_F,
    deltaT_F,
    strain,
    e_100ft,
    diagnostics,
  };
}

/** Map directional components into local `(uAxis, vAxis)` coordinates in inches for a planar route. */
export function projectDirectionsToInches(directions = [], plane = 'XY', scaleToIn = 1) {
  const [uAxis, vAxis] = PLANE_AXES[plane] || PLANE_AXES.XY;
  return directions.map((dir) => {
    const du = dir.du !== undefined ? dir.du : (uAxis === 'X' ? dir.dx : uAxis === 'Y' ? dir.dy : dir.dz) || 0;
    const dv = dir.dv !== undefined ? dir.dv : (vAxis === 'X' ? dir.dx : vAxis === 'Y' ? dir.dy : dir.dz) || 0;
    const du_in = (dir.du_in !== undefined ? dir.du_in : du * scaleToIn);
    const dv_in = (dir.dv_in !== undefined ? dir.dv_in : dv * scaleToIn);
    const length_in = dir.length_in !== undefined ? dir.length_in : (Number(dir.length) || 0) * scaleToIn;
    return {
      ...dir,
      uAxis,
      vAxis,
      du_in,
      dv_in,
      absU_in: Math.abs(du_in),
      absV_in: Math.abs(dv_in),
      length_in,
      length_ft: length_in / 12,
    };
  });
}

/** Standard Simplified 2D screening status threshold from stress ratio `Scalc / Sa`. */
export function evaluateScreeningStatus(ratio) {
  if (ratio === null) return 'SCREENING_ONLY';
  if (!Number.isFinite(ratio) || ratio < 0) return 'NOT_QUALIFIED';
  if (ratio > 1.0) return 'FAIL';
  if (ratio > 0.85) return 'MARGINAL';
  return 'PASS';
}

/** Build a fail-closed INVALID / NOT_QUALIFIED screening output payload. */
export function buildScreeningFailure({
  geometryType,
  status = 'NOT_QUALIFIED',
  warnings = [],
  assumptions = [],
  diagnostics = [],
  formulaIds = [],
  formulaTrace = [],
  stats = { Lreq: 0, Scalc: 0, ratio: 0, genLeg: 0, absLeg: 0, dx: 0 },
}) {
  return {
    status,
    geometryType,
    stats,
    warnings,
    assumptions,
    diagnostics,
    formulaIds,
    formulaTrace,
  };
}
