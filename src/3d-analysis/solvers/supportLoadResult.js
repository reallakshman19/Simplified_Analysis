import { GRAVITY_M_S2, round } from './segmentMass.js';

/**
 * Common result shape for every 3D Calc support-load method (same fields as the
 * equal-share method, so the report and panels read any method).
 */
export function finishSupportLoads({ methodId, upstreamMethod = null, verticalAxis = 'Z', assumptions, formulas, segmentLoads, supportMap, routes = [], diagnostics, physicalGravityLedger=null }) {
  const supportReactions = [...supportMap.values()].map(({ incomplete, routeIds, ...support }) => ({
    ...support,
    routeIds,
    knownReaction_N: round(support.knownReaction_N, 3),
    knownReaction_kgf: support.knownReaction_N==null?null:round(support.knownReaction_N / GRAVITY_M_S2, 6),
    reaction_N: incomplete ? null : round(support.knownReaction_N, 3),
    reaction_kgf: incomplete ? null : round(support.knownReaction_N / GRAVITY_M_S2, 6),
  }));
  const drawnKnownWeight_N = segmentLoads.reduce((sum, row) => sum + row.knownWeight_N, 0);
  const verifiedPhysical=physicalGravityLedger?.basis==='CHECKED_PHYSICAL_SOURCE_MEMBER_MASSES'&&Number.isFinite(physicalGravityLedger.totalWeight_N);
  const knownSegmentWeight_N = verifiedPhysical?physicalGravityLedger.totalWeight_N:drawnKnownWeight_N;
  const knownReaction_N=supportReactions.length&&supportReactions.every(r=>r.knownReaction_N===null)
    ?null:supportReactions.reduce((sum,row)=>sum+(row.knownReaction_N??0),0);
  const unresolvedSegmentCount = segmentLoads.filter((row) => row.totalWeight_N === null).length;
  const unallocated = segmentLoads.filter((row) => !row.supportNodeIds.length);
  const unallocatedKnownWeight_N = unallocated.reduce((sum, row) => sum + row.knownWeight_N, 0);
  const totalSegmentWeight_N = unresolvedSegmentCount&&!verifiedPhysical ? null : knownSegmentWeight_N;
  const totalReaction_N = supportReactions.some((row) => row.reaction_N === null) ? null : knownReaction_N;
  const imbalance_N = totalSegmentWeight_N === null || totalReaction_N === null ? null : totalSegmentWeight_N - totalReaction_N;
  if (imbalance_N !== null && Math.abs(imbalance_N) > 0.01) {
    diagnostics.push({
      severity: 'warn',
      code: 'SUPPORT_LOAD_REACTION_IMBALANCE',
      message: 'Total support reaction does not match total calculated segment weight.',
      data: { totalSegmentWeight_N: round(totalSegmentWeight_N, 3), totalReaction_N: round(totalReaction_N, 3), imbalance_N: round(imbalance_N, 3) },
    });
  }
  return {
    schemaVersion: '3d-simplified-support-loads-v1',
    methodId,
    upstreamMethod,
    verticalAxis,
    assumptions,
    formulas,
    summary: {
      segments: segmentLoads.length,
      supports: supportReactions.length,
      routes: routes.length,
      totalSegmentWeight_N: round(totalSegmentWeight_N, 3),
      totalReaction_N: round(totalReaction_N, 3),
      imbalance_N: round(imbalance_N, 3),
      knownSegmentWeight_N: round(knownSegmentWeight_N, 3),
      knownReaction_N: round(knownReaction_N, 3),
      unallocatedKnownWeight_N: round(unallocatedKnownWeight_N, 3),
      unallocatedSegmentCount: unallocated.length,
      unresolvedSegmentCount,
      ...(verifiedPhysical?{physicalGravityBasis:physicalGravityLedger.basis,drawnKnownWeight_N:round(drawnKnownWeight_N,3),segmentRowsBasis:physicalGravityLedger.drawnRowsDiffer?'DRAWN_ROUTE_ROWS_PHYSICAL_LEDGER_SEPARATE':'PHYSICAL_SOURCE_BODY_ROWS',knownPhysicalGravityImbalance_N:Number.isFinite(knownReaction_N)?round(knownSegmentWeight_N-knownReaction_N,3):null}:{}),
    },
    routes,
    segmentLoads,
    supportReactions,
    diagnostics,
  };
}
