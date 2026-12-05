import { classifySimplified2DGeometry } from './classify2DGeometry.js';
import { solveLShape } from './solveLShape.js';
import { solveZShape } from './solveZShape.js';
import { solveLoop } from './solveLoop.js';
import { solveOffset } from './solveOffset.js';
import { solveMultiLeg } from './solveMultiLeg.js';
import { resolveSimplified2DParams } from './simplified2dHelpers.js';
import { createSolverResultContract, ENGINEERING_LEVEL } from '../certification/solverResultContract.js';

const UNIT_SYSTEM_SIMPLIFIED_2D = Object.freeze({
  length: 'in',
  force: 'lbf',
  stress: 'psi',
  moment: 'in-lbf',
});

// Map geometry type to method ID for solver-result-contract-v1
function getMethodIdFromGeometryType(geometryType) {
  const mapping = {
    L_SHAPE: 'SIMPLIFIED_2D_L_SHAPE',
    Z_SHAPE: 'SIMPLIFIED_2D_Z_SHAPE',
    LOOP_OR_MULTI_LEG: 'SIMPLIFIED_2D_LOOP_OR_MULTI_LEG',
    OFFSET: 'SIMPLIFIED_2D_OFFSET',
    MULTI_LEG: 'SIMPLIFIED_2D_MULTI_LEG',
    SINGLE_LEG: 'SIMPLIFIED_2D_SINGLE_LEG',
    STRAIGHT_RUN: 'SIMPLIFIED_2D_STRAIGHT_RUN',
    NON_PLANAR_3D: 'SIMPLIFIED_2D_NON_PLANAR',
    EMPTY: 'SIMPLIFIED_2D_EMPTY',
  };
  return mapping[geometryType] || 'SIMPLIFIED_2D_EMPTY';
}

export function solveSimplified2D(input = {}, params = {}) {
  const classification = input.classification || classifySimplified2DGeometry(input);
  const resolvedParams = resolveSimplified2DParams(params, input);
  const baseWarnings = [...new Set([...(input.warnings || []), ...(classification.warnings || [])])];
  const baseDiagnostics = [...(input.diagnostics || []), ...(classification.diagnostics || [])];
  const geometryType = classification.geometryType;
  const methodId = getMethodIdFromGeometryType(geometryType);

  let result;
  if (geometryType === 'NON_PLANAR_3D') {
    result = {
      status: 'NOT_QUALIFIED',
      geometryType,
      plane: null,
      stats: { Lreq: 0, Scalc: 0, ratio: 0, genLeg: 0, absLeg: 0, dx: 0 },
      warnings: baseWarnings,
      assumptions: ['Simplified 2D screening requires planar geometry; 3D non-planar routes are rejected.'],
      diagnostics: baseDiagnostics,
      formulaIds: [],
      formulaTrace: [],
    };
  } else {
    const context = {
      geometryType,
      classification,
      segments: input.segments || [],
      nodes: input.nodes || {},
      unit: input.unit,
      params,
      resolvedParams,
      warnings: baseWarnings,
      assumptions: [],
    };
    if (geometryType === 'L_SHAPE') result = solveLShape(context);
    else if (geometryType === 'Z_SHAPE') result = solveZShape(context);
    else if (geometryType === 'LOOP_OR_MULTI_LEG') result = solveLoop(context);
    else if (geometryType === 'OFFSET') result = solveOffset(context);
    else result = solveMultiLeg(context);
  }

  const rawDiagnostics = [...baseDiagnostics, ...(result.diagnostics || [])];
  const seenDiag = new Set();
  const allDiagnostics = rawDiagnostics.filter((diag) => {
    const key = `${diag?.code || ''}:${diag?.message || ''}`;
    if (seenDiag.has(key)) return false;
    seenDiag.add(key);
    return true;
  });
  const allWarnings = [...new Set([...baseWarnings, ...(result.warnings || [])])];
  const formulaIds = result.formulaIds || [];
  const formulaTrace = result.formulaTrace || [];
  const legacyResult = {
    ...result,
    classification,
    diagnostics: allDiagnostics,
    summary: {
      geometryType,
      plane: classification.plane ?? result.plane ?? null,
      status: result.status,
      ratio: result.stats?.ratio ?? null,
    },
  };

  return createSolverResultContract({
    moduleId: 'simplified-2d',
    methodId,
    formulaIds,
    unitSystem: UNIT_SYSTEM_SIMPLIFIED_2D,
    engineeringLevel: ENGINEERING_LEVEL.BENCHMARKED_SCREENING,
    status: result.status || 'UNKNOWN',
    input: { unit: input.unit || classification.unit || params.unit || 'in', segmentCount: (input.segments || []).length, plane: classification.plane || null },
    results: legacyResult,
    diagnostics: allDiagnostics,
    warnings: allWarnings,
    formulaTrace,
    meta: { geometryType, plane: classification.plane || null, isPlanar: classification.isPlanar },
  });
}
