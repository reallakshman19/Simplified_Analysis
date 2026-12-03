import {
  PLANE_AXES,
  areDirectionsCollinearInPlane,
  extractSegmentVectors,
  mergeConsecutiveMacroLegs,
} from './simplified2dHelpers.js';

const EPS = 1e-6;
const signOf = (value) => (value >= 0 ? '+' : '-');

function hasULoopReturn(macroLegs = []) {
  for (let i = 0; i <= macroLegs.length - 3; i += 1) {
    const leg1 = macroLegs[i];
    const leg2 = macroLegs[i + 1];
    const leg3 = macroLegs[i + 2];
    if (leg1.isDiagonal || leg2.isDiagonal || leg3.isDiagonal) continue;
    if (leg1.axis === leg3.axis && leg2.axis !== leg1.axis && leg1.sign !== leg3.sign) {
      return true;
    }
  }
  return false;
}

/**
 * Inspect 3D segment coordinates `[x, y, z]`, enforce planar 2D qualification (Gap 6),
 * detect active plane (`XY` | `XZ` | `YZ`), and classify Simplified 2D route topology.
 */
export function classifySimplified2DGeometry(input = {}) {
  const segments = input.segments || [];
  const extracted = extractSegmentVectors(input);
  const warnings = [];
  const diagnostics = [];

  if (!extracted.unitSupported) {
    diagnostics.push({
      severity: 'ERROR',
      code: 'SIMPLIFIED_2D_UNSUPPORTED_UNIT',
      message: `Unsupported geometry length unit "${extracted.unit}". Use in, ft, mm, or m.`,
    });
  }

  if (!segments.length || extracted.nonZero.length === 0) {
    return {
      geometryType: 'EMPTY',
      plane: null,
      isPlanar: false,
      activeAxes: [],
      confidence: 0,
      warnings: ['No 2D segments available for simplified screening.'],
      diagnostics,
      directions: [],
      macroLegs: [],
      xCount: 0,
      yCount: 0,
      zCount: 0,
      segmentCount: 0,
    };
  }

  const activeAxes = ['X', 'Y', 'Z'].filter((axis) => extracted[`has${axis}`]);

  // Gap 6: Reject true 3D non-planar geometries instead of silently dropping Z movement.
  if (extracted.hasX && extracted.hasY && extracted.hasZ) {
    const message = 'Route spans X, Y, and Z axes (non-planar 3D); project to a 2D plane or use GC3D analysis.';
    diagnostics.push({
      severity: 'ERROR',
      code: 'SIMPLIFIED_2D_NON_PLANAR',
      message,
      data: { spans: extracted.spans },
    });
    warnings.push(message);
    const directions3D = extracted.nonZero.map((v) => {
      const components = [
        { axis: 'X', mag: Math.abs(v.dx), val: v.dx },
        { axis: 'Y', mag: Math.abs(v.dy), val: v.dy },
        { axis: 'Z', mag: Math.abs(v.dz), val: v.dz },
      ].sort((a, b) => b.mag - a.mag);
      const dominant = components[0];
      return {
        segmentId: v.segmentId,
        axis: dominant.axis,
        sign: signOf(dominant.val),
        length: v.length,
        length_in: v.length_in,
        dx: v.dx,
        dy: v.dy,
        dz: v.dz,
        dx_in: v.dx_in,
        dy_in: v.dy_in,
        dz_in: v.dz_in,
      };
    });
    return {
      geometryType: 'NON_PLANAR_3D',
      plane: null,
      isPlanar: false,
      activeAxes,
      confidence: 0,
      warnings,
      diagnostics,
      directions: directions3D,
      macroLegs: [],
      unit: extracted.unit,
      spans: extracted.spans,
      xCount: directions3D.filter((d) => d.axis === 'X').length,
      yCount: directions3D.filter((d) => d.axis === 'Y').length,
      zCount: directions3D.filter((d) => d.axis === 'Z').length,
      segmentCount: directions3D.length,
    };
  }

  // Determine planar basis strictly from nonzero axes without aliasing Z -> X.
  const plane = extracted.hasZ
    ? (extracted.hasY ? 'YZ' : 'XZ')
    : 'XY';
  const [uAxis, vAxis] = PLANE_AXES[plane];

  if (activeAxes.length === 0) {
    warnings.push('Segments are missing 3D coordinates; using trueLength along plane U-axis.');
  }

  const directions = extracted.nonZero.map((v) => {
    const du = uAxis === 'X' ? v.dx : vAxis === 'X' ? v.dx : v.dy;
    const dv = vAxis === 'Z' ? v.dz : v.dy;
    const du_in = uAxis === 'X' ? v.dx_in : vAxis === 'X' ? v.dx_in : v.dy_in;
    const dv_in = vAxis === 'Z' ? v.dz_in : v.dy_in;
    const absU = Math.abs(du);
    const absV = Math.abs(dv);
    const hasBothPlaneComponents = absU > EPS && absV > EPS;
    const angleFromAxisRad = hasBothPlaneComponents ? Math.atan2(Math.min(absU, absV), Math.max(absU, absV)) : 0;
    const isDiagonal = (angleFromAxisRad * 180) / Math.PI > 5;
    const axis = (absU <= EPS && absV <= EPS) ? uAxis : (absU >= absV ? uAxis : vAxis);

    return {
      segmentId: v.segmentId,
      axis,
      planeAxis: isDiagonal ? 'DIAGONAL' : (axis === uAxis ? 'U' : 'V'),
      sign: signOf(absU >= absV ? du : dv),
      isDiagonal,
      angleDeg: (Math.atan2(absV, absU) * 180) / Math.PI,
      length: v.length,
      length_in: v.length_in,
      length_ft: v.length_ft,
      du,
      dv,
      du_in,
      dv_in,
      dx: v.dx,
      dy: v.dy,
      dz: v.dz,
      dx_in: v.dx_in,
      dy_in: v.dy_in,
      dz_in: v.dz_in,
    };
  });

  const macroLegs = mergeConsecutiveMacroLegs(directions);
  const macroAxes = new Set(macroLegs.map((leg) => leg.axis));
  const xCount = directions.filter((d) => d.axis === 'X').length;
  const yCount = directions.filter((d) => d.axis === 'Y').length;
  const zCount = directions.filter((d) => d.axis === 'Z').length;
  const hasDiagonal = macroLegs.some((leg) => leg.isDiagonal);

  let geometryType = 'MULTI_LEG';
  let confidence = 0.65;

  if (directions.length === 1) {
    geometryType = 'SINGLE_LEG';
    confidence = 0.4;
    warnings.push('Single leg cannot absorb thermal expansion by itself.');
  } else if ((!hasDiagonal && macroAxes.size === 1) || areDirectionsCollinearInPlane(directions)) {
    geometryType = 'STRAIGHT_RUN';
    confidence = 0.5;
    warnings.push('All legs are collinear; simplified absorbing leg is not evident.');
  } else if (hasDiagonal && macroLegs.length <= 3) {
    geometryType = 'OFFSET';
    confidence = 0.82;
  } else if (macroLegs.length === 2 && macroAxes.size === 2) {
    geometryType = 'L_SHAPE';
    confidence = 0.9;
  } else if (macroLegs.length === 3 && macroAxes.size === 2) {
    const first = macroLegs[0];
    const third = macroLegs[2];
    if (first.axis === third.axis && first.sign === third.sign) {
      geometryType = 'Z_SHAPE';
      confidence = 0.85;
    } else if (hasULoopReturn(macroLegs)) {
      geometryType = 'LOOP_OR_MULTI_LEG';
      confidence = 0.8;
    } else {
      geometryType = 'OFFSET';
      confidence = 0.82;
    }
  } else if (macroLegs.length >= 4 && hasULoopReturn(macroLegs)) {
    geometryType = 'LOOP_OR_MULTI_LEG';
    confidence = 0.78;
  } else if (macroLegs.length >= 4 && (macroAxes.size === 2 || hasDiagonal)) {
    geometryType = 'MULTI_LEG';
    confidence = 0.72;
  }

  return {
    geometryType,
    plane,
    isPlanar: true,
    uAxis,
    vAxis,
    activeAxes,
    confidence,
    warnings,
    diagnostics,
    directions,
    macroLegs,
    unit: extracted.unit,
    spans: extracted.spans,
    xCount,
    yCount,
    zCount,
    segmentCount: directions.length,
    macroLegCount: macroLegs.length,
  };
}
