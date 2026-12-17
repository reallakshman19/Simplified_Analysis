import { createSolverResultContract, ENGINEERING_LEVEL } from '../certification/solverResultContract.js';
import { classifySolverTopology, SOLVER_TOPOLOGY_TYPE } from '../routing/classifySolverTopology.js';
import { resolveOletBRLEN, resolveTeeC2E } from '../../component-data/resolveComponentDimensions.js';
import { readFiniteNumber } from '../readFiniteNumber.js';
import {
  allowableStress,
  combineStressAtNode,
  gcBasic,
  gcWithFlexibility,
  resolveEffectivePipeSection,
  stressCheck,
  thermalDisplacement,
} from '../gc3d/GC3DCalcEngine.js';
import { getSIFData, unreinforcedTeeSIF } from '../gc3d/GC3DSIFEngine.js';
import { groupStraightLegs } from '../gc3d/straightLegs.js';
import { DEFAULT_EXPANSION_RULE, legDisplacements, segmentStrainOf, axisGrowth } from '../gc3d/expansionRules.js';

export const BRANCH_SCREENING_SCHEMA_VERSION = 'branch-screening-v1';

const UNIT_SYSTEM_BRANCH = Object.freeze({
  length: 'in',
  force: 'lbf',
  stress: 'psi',
  moment: 'in-lbf',
  temperature: 'F',
});

function hasThermalParams(params) {
  if (!params || typeof params !== 'object') return false;
  return ['deltaT_F', 'E_psi', 'alpha_in_in_F', 'Sc_psi', 'Sh_psi', 'f'].some(
    (key) => params[key] !== undefined && params[key] !== null
  );
}

function deriveSegmentAxis(seg, nodes = {}) {
  if (['X', 'Y', 'Z'].includes(seg?.axis)) return seg.axis;
  const p1 = nodes[seg?.startNode || seg?.startNodeId]?.pos;
  const p2 = nodes[seg?.endNode || seg?.endNodeId]?.pos;
  if (!Array.isArray(p1) || !Array.isArray(p2)) return null;
  const dx = Math.abs(Number(p2[0]) - Number(p1[0])) || 0;
  const dy = Math.abs(Number(p2[1]) - Number(p1[1])) || 0;
  const dz = Math.abs(Number(p2[2]) - Number(p1[2])) || 0;
  if (dy > dx && dy >= dz) return 'Y';
  if (dz > dx && dz > dy) return 'Z';
  return 'X';
}

function readDirectBRLEN(record) {
  if (!record || typeof record !== 'object') return null;
  const inches = readFiniteNumber(record.BRLEN_in ?? record.brlen_in ?? record.branchC2E_in ?? record.c2e_in);
  if (inches !== null && inches > 0) return inches;
  const mm = readFiniteNumber(record.BRLEN_mm ?? record.brlen_mm ?? record.branchC2E_mm ?? record.c2e_mm);
  if (mm !== null && mm > 0) return mm / 25.4;
  return null;
}

function resolveBranchComponentData(branchDetail, payload) {
  const fittingData = payload.fittingData || {};
  const directData = fittingData[branchDetail.branchSegmentId] || fittingData[branchDetail.branchNodeId];
  const directBrlen = readDirectBRLEN(directData);
  if (directBrlen !== null) {
    return { source: 'fittingData', brlen_in: directBrlen, status: 'USER_DEFINED', componentData: null };
  }

  const segments = payload.segments || [];
  const headerSegmentId = branchDetail.mainSegmentIds?.[0];
  const branchSegmentId = branchDetail.branchSegmentId;
  const headerSegment = segments.find((s) => s.id === headerSegmentId);
  const branchSegment = segments.find((s) => s.id === branchSegmentId);

  // 3D Calc keeps the Sketcher's segment properties (WT-01 R02: UXML tee stubs and olets carry brlen_mm) in rawProperties.
  const branchSegBrlen = readDirectBRLEN(branchSegment) ?? readDirectBRLEN(branchSegment?.properties) ?? readDirectBRLEN(branchSegment?.rawProperties);
  if (branchSegBrlen !== null) {
    return { source: branchSegment?.propertySource || 'segment-properties', brlen_in: branchSegBrlen, status: 'USER_DEFINED', componentData: null };
  }

  if (!headerSegment || !branchSegment) return null;

  const headerDn = readFiniteNumber(headerSegment.dn_mm ?? headerSegment.dn ?? headerSegment.properties?.dn ?? headerSegment.properties?.bore);
  const branchDn = readFiniteNumber(branchSegment.dn_mm ?? branchSegment.dn ?? branchSegment.properties?.dn ?? branchSegment.properties?.bore);
  const headerNps = readFiniteNumber(headerSegment.nps ?? headerSegment.properties?.nps);
  const branchNps = readFiniteNumber(branchSegment.nps ?? branchSegment.properties?.nps);

  const hasHeaderDim = headerDn !== null || headerNps !== null;
  const hasBranchDim = branchDn !== null || branchNps !== null;
  if (!hasHeaderDim || !hasBranchDim) return null;

  const schedule = String(headerSegment.schedule || headerSegment.properties?.schedule || '40').trim() || '40';
  const branchType = String(branchDetail.branchType || '').toLowerCase();

  let componentData = null;
  if (branchType === 'tee') {
    componentData = resolveTeeC2E({
      ...(headerNps !== null && { nps: headerNps }),
      ...(branchNps !== null && { branchNps }),
      ...(headerDn !== null && { dn: headerDn }),
      ...(branchDn !== null && { branchDn }),
      schedule,
    });
  } else {
    componentData = resolveOletBRLEN({
      ...(headerNps !== null && { nps: headerNps }),
      ...(branchNps !== null && { branchNps }),
      ...(headerDn !== null && { dn: headerDn }),
      ...(branchDn !== null && { branchDn }),
      rating: readFiniteNumber(headerSegment.ratingClass ?? headerSegment.properties?.ratingClass) ?? 300,
      schedule,
    });
  }

  if (!componentData) return null;
  const brlen_in = readDirectBRLEN(componentData.value);
  return {
    source: componentData.source || null,
    status: componentData.status || null,
    brlen_in,
    componentData,
  };
}

/**
 * Execute topology-aware branch screening.
 * - Mode 1 (topology/BRLEN gate only, no thermal `params`): preserves V12 `BRANCH_TOPOLOGY_SCREENING_V1` checks.
 * - Mode 2 (when thermal/material `params` are supplied): computes header/branch expansion,
 *   deducts `BRLEN` / Tee C2E (`L_eff = L_branch - L_rigid`), applies B31.3 unreinforced tee SIF
 *   with Gap 10 effective wall thickness, combines nodal SRSS stresses, and checks against `SA`.
 */
export function solveBranchScreening(payload = {}) {
  const topology = classifySolverTopology(payload);

  if (topology.topologyType !== SOLVER_TOPOLOGY_TYPE.BRANCH_ROUTE) {
    return createSolverResultContract({
      moduleId: 'branch-screening',
      methodId: 'BRANCH_TOPOLOGY_SCREENING_V1',
      formulaIds: ['BRANCH_TOPOLOGY_CLASSIFICATION'],
      unitSystem: UNIT_SYSTEM_BRANCH,
      engineeringLevel: ENGINEERING_LEVEL.SCREENING,
      status: 'NOT_QUALIFIED',
      results: {
        topologyType: topology.topologyType,
        legResults: [],
        nodeResults: [],
        criticalNode: null,
        maxRatio: null,
        overallResult: 'NOT_QUALIFIED',
      },
      diagnostics: [
        ...topology.diagnostics,
        { severity: 'error', code: 'NOT_BRANCH_TOPOLOGY', message: `Topology type ${topology.topologyType} is not a branch route.` },
      ],
    });
  }

  const branchResolutions = topology.branchDetails.map((branchDetail) => {
    const resolved = resolveBranchComponentData(branchDetail, payload);
    const effectiveHasBRLEN = Boolean(resolved && Number.isFinite(resolved.brlen_in) && resolved.brlen_in > 0);
    return {
      branchDetail,
      effectiveHasBRLEN,
      brlen_in: effectiveHasBRLEN ? resolved.brlen_in : 0,
      componentDataStatus: resolved?.status || null,
      componentDataSource: resolved?.source || null,
      diagnostics: effectiveHasBRLEN
        ? []
        : [{ severity: 'warn', code: 'BRLEN_REQUIRED', message: `BRLEN/fitting C2E missing for branch connection ${branchDetail.branchNodeId}.` }],
    };
  });

  const branchChecks = branchResolutions.map((item) => ({
    branchNodeId: item.branchDetail.branchNodeId,
    branchType: item.branchDetail.branchType,
    mainSegmentIds: item.branchDetail.mainSegmentIds,
    branchSegmentId: item.branchDetail.branchSegmentId,
    hasBRLEN: item.effectiveHasBRLEN,
    brlen_in: item.effectiveHasBRLEN ? item.brlen_in : null,
    status: item.effectiveHasBRLEN ? 'BRANCH_SCREENING_ONLY' : 'NOT_QUALIFIED_FOR_BRANCH_STRESS',
    componentDataStatus: item.componentDataStatus,
    componentDataSource: item.componentDataSource,
    diagnostics: item.diagnostics,
  }));

  const brlenMissing = branchChecks.some((c) => !c.hasBRLEN);
  const baseWarnings = brlenMissing ? ['BRLEN/fitting C2E data missing for one or more branch connections.'] : [];

  // Mode 1: Preserve V12 topology/BRLEN gate behavior when no thermal parameters are supplied.
  if (!hasThermalParams(payload.params)) {
    return createSolverResultContract({
      moduleId: 'branch-screening',
      methodId: 'BRANCH_TOPOLOGY_SCREENING_V1',
      formulaIds: ['BRANCH_TOPOLOGY_CLASSIFICATION', 'TEE_MAIN_BRANCH_VECTOR_COLINEARITY', 'BRLEN_REQUIRED_GATE'],
      unitSystem: UNIT_SYSTEM_BRANCH,
      engineeringLevel: ENGINEERING_LEVEL.SCREENING,
      status: 'BRANCH_SCREENING_ONLY',
      results: {
        schemaVersion: BRANCH_SCREENING_SCHEMA_VERSION,
        topologyType: topology.topologyType,
        branchDetails: topology.branchDetails,
        branchChecks,
        legResults: [],
        nodeResults: [],
        criticalNode: null,
        maxRatio: null,
        overallResult: 'BRANCH_SCREENING_ONLY',
        qualification: 'SCREENING_ONLY',
      },
      diagnostics: branchChecks.flatMap((c) => c.diagnostics),
      warnings: baseWarnings,
      formulaTrace: [
        {
          id: 'BRANCH_TOPOLOGY_CLASSIFICATION',
          name: 'Branch topology & BRLEN gate',
          expression: 'Classify tee/olet junctions cleanly and check fitting BRLEN/C2E presence',
          values: {
            branchCount: branchChecks.length,
            hasAllBRLEN: !brlenMissing,
          },
        },
      ],
    });
  }

  // Mode 2: Full branch flexibility & stress screening.
  const nodes = Array.isArray(payload.nodes)
    ? payload.nodes.reduce((acc, n) => { acc[n.id] = n; return acc; }, {})
    : (payload.nodes || {});
  const rawSegments = Array.isArray(payload.segments) ? payload.segments : [];
  const params = payload.params || {};
  const fittingData = payload.fittingData || {};
  const includeSIF = payload.includeSIF !== false;
  const formulaTrace = [];
  const diagnostics = [];
  const warnings = [...baseWarnings];

  const blockBranch = (extraDiagnostics = []) => {
    const mergedDiagnostics = [...diagnostics, ...extraDiagnostics];
    return createSolverResultContract({
      moduleId: 'branch-screening',
      methodId: 'BRANCH_TOPOLOGY_SCREENING_V1',
      formulaIds: ['BRANCH_TOPOLOGY_CLASSIFICATION', 'TEE_MAIN_BRANCH_VECTOR_COLINEARITY', 'BRLEN_REQUIRED_GATE'],
      unitSystem: UNIT_SYSTEM_BRANCH,
      engineeringLevel: ENGINEERING_LEVEL.SCREENING,
      status: 'NOT_QUALIFIED',
      results: {
        schemaVersion: BRANCH_SCREENING_SCHEMA_VERSION,
        topologyType: topology.topologyType,
        branchDetails: topology.branchDetails,
        branchChecks,
        legResults: [],
        nodeResults: [],
        criticalNode: null,
        maxRatio: null,
        overallResult: 'NOT_QUALIFIED',
        qualification: 'NOT_QUALIFIED',
      },
      diagnostics: mergedDiagnostics,
      warnings,
      formulaTrace,
    });
  };

  const E = readFiniteNumber(params.E_psi);
  const alpha = readFiniteNumber(params.alpha_in_in_F);
  const deltaT = readFiniteNumber(params.deltaT_F);
  const fFactor = readFiniteNumber(params.f);
  const Sc = readFiniteNumber(params.Sc_psi);
  const Sh = readFiniteNumber(params.Sh_psi);

  if ([E, alpha, deltaT, fFactor, Sc, Sh].includes(null) || E <= 0 || fFactor <= 0 || Sc <= 0 || Sh <= 0) {
    diagnostics.push({
      severity: 'ERROR',
      code: 'GC3D_INVALID_MATERIAL_OR_THERMAL_INPUT',
      message: 'Branch stress screening requires finite thermal inputs and positive E, f, Sc, and Sh.',
    });
    return blockBranch();
  }
  if (alpha < 0 || deltaT < 0) {
    diagnostics.push({
      severity: 'ERROR',
      code: 'GC3D_CONTRACTION_UNSUPPORTED',
      message: 'Branch screening supports nonnegative thermal expansion inputs only.',
    });
    return blockBranch();
  }

  const SA = allowableStress(fFactor, Sc, Sh);
  if (!Number.isFinite(SA) || SA <= 0) {
    diagnostics.push({
      severity: 'ERROR',
      code: 'GC3D_INVALID_STRESS_RANGE',
      message: 'Calculated allowable expansion stress range SA must be positive and finite.',
    });
    return blockBranch();
  }

  const segments = rawSegments.map((seg) => ({
    ...seg,
    startNode: seg.startNode || seg.startNodeId,
    endNode: seg.endNode || seg.endNodeId,
    axis: deriveSegmentAxis(seg, nodes),
  }));

  const sectionErrors = [];
  const pipeSections = segments.map((seg) => {
    const resolved = resolveEffectivePipeSection(seg, params);
    if (!resolved.ok) {
      sectionErrors.push({ severity: 'ERROR', code: resolved.code, message: resolved.message, data: resolved.data });
      return null;
    }
    if (!['X', 'Y', 'Z'].includes(seg.axis)) {
      sectionErrors.push({
        severity: 'ERROR',
        code: 'GC3D_INVALID_SEGMENT_GEOMETRY',
        message: `Segment ${seg.id} must resolve along X, Y, or Z axis.`,
        data: { segmentId: seg.id },
      });
      return null;
    }
    return resolved;
  });

  if (sectionErrors.length > 0) {
    diagnostics.push(...sectionErrors);
    warnings.push(...sectionErrors.map((e) => e.message));
    return blockBranch();
  }

  // Each element bends over its whole straight leg, not over its own length.
  const straightLegs = groupStraightLegs(nodes, segments, (_seg, index) => pipeSections[index].lengthIn);
  formulaTrace.push({
    id: 'GC_STRAIGHT_LEG_BENDING_LENGTH',
    name: 'Bending length: straight leg between direction changes',
    expression: 'L = sum of element lengths along one straight run (ends at a corner, tee, line end or anchor)',
    values: { legs: [...new Map([...straightLegs.values()].map((leg) => [leg.legId, leg])).values()].map(({ legId, legLength_in, segmentIds }) => ({ legId, legLength_in, segmentIds })) },
  });

  // Resolve Tee/Olet rigid length deductions and unreinforced tee SIFs from header effective wall
  const segIndexById = new Map(segments.map((s, idx) => [s.id, idx]));
  const branchInfoBySegId = new Map();
  const branchSifBySegId = new Map();
  const junctionNodeIds = new Set(branchResolutions.map((b) => b.branchDetail.branchNodeId));

  for (const item of branchResolutions) {
    const { branchNodeId, mainSegmentIds, branchSegmentId } = item.branchDetail;
    const headerIdx = segIndexById.get(mainSegmentIds?.[0]);
    const branchIdx = segIndexById.get(branchSegmentId);
    const headerSec = headerIdx !== undefined ? pipeSections[headerIdx] : pipeSections[branchIdx];

    const branchLeg = straightLegs.get(branchSegmentId);
    const L_eff_in = branchLeg.legLength_in - item.brlen_in;
    if (!(L_eff_in > 0)) {
      diagnostics.push({
        severity: 'ERROR',
        code: 'BRANCH_EFFECTIVE_LENGTH_INVALID',
        message: `Branch leg from segment ${branchSegmentId} (${branchLeg.legLength_in.toFixed(2)} in) must exceed rigid fitting offset (${item.brlen_in.toFixed(2)} in).`,
        data: { branchNodeId, branchSegmentId, L_in: branchLeg.legLength_in, L_rigid_in: item.brlen_in },
      });
      return blockBranch();
    }

    const teeSif = includeSIF
      ? unreinforcedTeeSIF(headerSec.effectiveWallIn, headerSec.r2)
      : { h: 0, k: 1.0, i_i: 1.0, i_o: 1.0 };

    for (const legSegmentId of branchLeg.segmentIds) branchInfoBySegId.set(legSegmentId, { L_rigid_in: item.brlen_in, L_eff_in, branchNodeId });

    for (const segId of [...(mainSegmentIds || []), branchSegmentId]) {
      if (!segId) continue;
      const existing = branchSifBySegId.get(segId);
      if (!existing || teeSif.i_i > existing.i_i) {
        branchSifBySegId.set(segId, teeSif);
      }
    }

    formulaTrace.push({
      id: 'UNREINFORCED_TEE_SIF_B31_3',
      name: `Branch junction ${branchNodeId} unreinforced tee SIF & BRLEN deduction`,
      expression: 'h_tee = 4.4·t_eff_header / r2_header; i = max(0.9 / h_tee^(2/3), 1.0); L_eff = L_branch - L_rigid',
      substitution: `t_eff=${headerSec.effectiveWallIn.toFixed(3)} in, h_tee=${teeSif.h.toFixed(3)}, i_i=${teeSif.i_i.toFixed(3)}, L_eff=${L_eff_in.toFixed(2)} in`,
      values: {
        branchNodeId,
        branchSegmentId,
        t_eff_header_in: headerSec.effectiveWallIn,
        r2_header_in: headerSec.r2,
        h_tee: teeSif.h,
        i_i: teeSif.i_i,
        L_branch_in: branchLeg.legLength_in,
        L_rigid_in: item.brlen_in,
        L_eff_in,
      },
    });
  }

  // Axis run thermal expansions over full pipe run lengths
  const totalRuns = { X: 0, Y: 0, Z: 0 };
  segments.forEach((seg, index) => {
    totalRuns[seg.axis] += pipeSections[index].lengthIn;
  });
  // WT-01 S-09 option C: each line's own thermal strain, when the store sends it.
  const strainOf = segmentStrainOf(params, segments, alpha, deltaT);
  const ownGrowth = strainOf ? axisGrowth(segments, (_s, i) => pipeSections[i].lengthIn, strainOf) : null;
  const deltas = {
    X: (ownGrowth ? ownGrowth.X : thermalDisplacement(alpha, totalRuns.X, deltaT)),
    Y: (ownGrowth ? ownGrowth.Y : thermalDisplacement(alpha, totalRuns.Y, deltaT)),
    Z: (ownGrowth ? ownGrowth.Z : thermalDisplacement(alpha, totalRuns.Z, deltaT)),
  };

  formulaTrace.push({
    id: 'THERMAL_EXPANSION_ALPHA_L_DT',
    name: 'Branch system thermal expansion by run axis',
    expression: 'delta_axis = alpha × L_total_axis × deltaT',
    values: { alpha, deltaT, totalRuns, deltas, ...(ownGrowth ? { temperatureBasis: 'PER_LINE', perLineGrowth_in: ownGrowth } : {}) },
  });
  const nonBlockingDiagnostics = [];

  // Expansion rule: total run per axis (original) or net between anchors, side by side.
  const expansionRule = params?.expansionRule || DEFAULT_EXPANSION_RULE;
  const legIdsSeen = new Map([...straightLegs.values()].map((leg) => [leg.legId, leg]));
  const legInertia = (legId) => {
    const longest = legIdsSeen.get(legId).segmentIds.map((id) => segments.findIndex((s) => s.id === id))
      .reduce((a, b) => (pipeSections[b].lengthIn > pipeSections[a].lengthIn ? b : a));
    return pipeSections[longest].I;
  };
  const netRule = expansionRule === 'TOTAL_RUN' ? null : legDisplacements({
    nodes, segments, legs: straightLegs, rule: expansionRule, alpha, deltaT, strainOf,
    lengthOf: (_seg, index) => pipeSections[index].lengthIn,
    bendingLengthOf: (legId) => branchInfoBySegId.get(legId)?.L_eff_in ?? legIdsSeen.get(legId).legLength_in,
    inertiaOf: legInertia,
  });
  if (netRule) {
    formulaTrace.push(netRule.trace);
    diagnostics.push(...netRule.diagnostics.filter((d) => d.severity === 'ERROR'));
    warnings.push(...netRule.diagnostics.filter((d) => d.severity !== 'ERROR').map((d) => d.message));
    if (netRule.blocked) return blockBranch();
    nonBlockingDiagnostics.push(...netRule.diagnostics.filter((d) => d.severity !== 'ERROR'));
  }

  const legResults = [];
  segments.forEach((seg, index) => {
    const sec = pipeSections[index];
    const branchMeta = branchInfoBySegId.get(seg.id);
    const straightLeg = straightLegs.get(seg.id);
    const L_flex_in = branchMeta ? branchMeta.L_eff_in : straightLeg.legLength_in;
    const rawFit = fittingData[seg.id] || { k: 1.0, i_i: 1.0, R_e: 0 };
    const compType = String(seg.compType || '').toUpperCase();
    const junctionSif = branchSifBySegId.get(seg.id);

    let fit = rawFit;
    if (includeSIF) {
      if ((sec.corrosionAllowance > 0 || sec.millTolerance > 0) && ['ELBOW', 'BEND'].includes(compType)) {
        fit = getSIFData(compType, sec.odIn, sec.effectiveWallIn, true, seg.bendType === 'SR' ? 'SR' : 'LR');
      } else if (junctionSif && Number.isFinite(Number(rawFit.i_i ?? 1.0))) {
        fit = {
          k: Number.parseFloat(rawFit.k || 1.0),
          i_i: Math.max(Number.parseFloat(rawFit.i_i || 1.0), junctionSif.i_i),
          R_e: Number.parseFloat(rawFit.R_e || 0),
        };
      }
    }

    const k = includeSIF ? Number.parseFloat(fit.k || 1.0) : 1.0;
    const i_i = includeSIF ? Number.parseFloat(fit.i_i || 1.0) : 1.0;
    const R_e = Number.parseFloat(fit.R_e || 0);

    const perpAxes = ['X', 'Y', 'Z'].filter((axis) => axis !== seg.axis);
    const Sb_components = [];
    let totalF = 0;
    let totalM = 0;

    perpAxes.forEach((axis) => {
      const displacement = netRule ? netRule.displacementOf(seg.id)[axis] : deltas[axis];
      if (displacement <= 0) return;
      const res = (k > 1.0 && R_e > 0)
        ? gcWithFlexibility(E, sec.I, sec.Z, sec.odIn, displacement, L_flex_in, k, R_e)
        : gcBasic(E, sec.I, sec.Z, sec.odIn, displacement, L_flex_in);
      Sb_components.push(i_i * res.Sb_psi);
      totalF += res.F_lbf;
      totalM += res.M_inlbf;
    });

    const Sb_combined = combineStressAtNode(Sb_components);
    if (![totalF, totalM, Sb_combined].every(Number.isFinite)) {
      diagnostics.push({
        severity: 'ERROR',
        code: 'GC3D_NONFINITE_LEG_RESULT',
        message: `Segment ${seg.id} produced non-finite force, moment, or stress.`,
        data: { segmentId: seg.id },
      });
      return;
    }

    legResults.push({
      legId: seg.id,
      axis: seg.axis,
      L_in: straightLeg.legLength_in,
      L_eff_in: L_flex_in,
      elementLength_in: sec.lengthIn,
      straightLegId: straightLeg.legId,
      F_lbf: totalF,
      M_inlbf: totalM,
      Sb_psi: Sb_combined,
      k,
      i_i,
      R_e,
      isBranch: Boolean(branchMeta),
    });
  });

  if (diagnostics.length > 0) return blockBranch();
  diagnostics.push(...nonBlockingDiagnostics);

  const nodeResults = [];
  let criticalNode = null;
  let maxRatio = 0;

  Object.keys(nodes).forEach((nodeId) => {
    const connectedLegs = legResults.filter((leg) => {
      const legSeg = segments.find((seg) => seg.id === leg.legId);
      return legSeg && (legSeg.startNode === nodeId || legSeg.endNode === nodeId);
    });
    const combined = combineStressAtNode(connectedLegs.map((leg) => leg.Sb_psi || 0));
    const { ratio, result } = stressCheck(combined, SA);
    if (ratio > maxRatio) {
      maxRatio = ratio;
      criticalNode = nodeId;
    }
    nodeResults.push({
      nodeId,
      SE_psi: combined,
      SA_psi: SA,
      ratio,
      result,
      isBranchJunction: junctionNodeIds.has(nodeId),
    });
  });

  formulaTrace.push({
    id: 'GUIDED_CANTILEVER_F_12EID_OVER_L3',
    name: 'Branch leg stiffness & nodal SRSS combination',
    expression: 'F = 12·E·I_eff·delta / L_eff³; Snode = sqrt(sum((i_i·Sb_leg)²)); compare with SA',
    values: { SA_psi: SA, criticalNode, maxRatio },
  });

  const brlenDiagnostics = branchChecks.flatMap((c) => c.diagnostics);
  const finalStatus = maxRatio > 1.0
    ? 'FAILED'
    : (brlenMissing ? 'BRANCH_SCREENING_ONLY' : 'SCREENING_ONLY');

  return createSolverResultContract({
    moduleId: 'branch-screening',
    methodId: 'BRANCH_TOPOLOGY_SCREENING_V1',
    formulaIds: [
      'BRANCH_TOPOLOGY_CLASSIFICATION',
      'TEE_MAIN_BRANCH_VECTOR_COLINEARITY',
      'BRLEN_REQUIRED_GATE',
      'UNREINFORCED_TEE_SIF_B31_3',
      'GUIDED_CANTILEVER_F_12EID_OVER_L3',
      'CANTILEVER_STRESS_M_OVER_Z',
    ],
    unitSystem: UNIT_SYSTEM_BRANCH,
    engineeringLevel: ENGINEERING_LEVEL.SCREENING,
    status: finalStatus,
    results: {
      schemaVersion: BRANCH_SCREENING_SCHEMA_VERSION,
      topologyType: topology.topologyType,
      branchDetails: topology.branchDetails,
      branchChecks,
      legResults,
      nodeResults,
      criticalNode,
      maxRatio,
      SA_psi: SA,
      overallResult: finalStatus,
      qualification: finalStatus,
    },
    diagnostics: [...diagnostics, ...brlenDiagnostics],
    warnings,
    formulaTrace,
  });
}
