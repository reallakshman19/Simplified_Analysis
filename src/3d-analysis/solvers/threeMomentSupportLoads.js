import { solveContinuousSpan, THREE_MOMENT_LIFTOFF_V1 } from '../../vendors/loadcalc-empirical-span/src/index.js';
import { buildSupportRoutes } from './supportRoutes.js';
import { segmentMass, segmentLoadRow, MASS_FORMULAS } from './segmentMass.js';
import { finishSupportLoads } from './supportLoadResult.js';

export const THREE_MOMENT_METHOD_ID = 'SL-E-THREE-MOMENT-CONTINUOUS-SPAN';

// Branches before the header they hang from; a cycle leaves those routes unsolved.
function solveOrder(routes, branches) {
  const waitsOn = new Map(routes.map((r) => [r.routeId, new Set()]));
  for (const b of branches) if (b.hostRouteId && b.hostRouteId !== b.branchRouteId) waitsOn.get(b.hostRouteId).add(b.branchRouteId);
  const order = [], done = new Set();
  let progress = true;
  while (progress) {
    progress = false;
    for (const r of routes) if (!done.has(r.routeId) && [...waitsOn.get(r.routeId)].every((id) => done.has(id))) { order.push(r); done.add(r.routeId); progress = true; }
  }
  return { order, blocked: routes.filter((r) => !done.has(r.routeId)) };
}

/**
 * Vertical support loads by LOADCALC's continuous-span method: per route, a
 * continuous beam over the vertical supports (Clapeyron three-moment, uniform EI,
 * pinned supports). A rest support that would pull down is released; an anchor
 * and a branch end held at its tee are two-way. A branch's end reaction is a
 * point load on its header at the tee.
 */
export function solveThreeMomentSupportLoads(model = {}, { verticalAxis = 'Z' } = {}) {
  const { routes, branches, diagnostics } = buildSupportRoutes(model, { verticalAxis });
  const vKey = verticalAxis.toLowerCase();
  const supportMap = new Map((model.supports || []).map((s) => [s.nodeId, { supportId: s.id, nodeId: s.nodeId, type: s.type, restraint: s.restraint, frictionFactor: s.frictionFactor, knownReaction_N: 0, incomplete: false, released: false, notVertical: s.restraint?.[verticalAxis.toLowerCase()] === false, assignedSegments: [], routeIds: [] }]));
  const vertical = (support) => support.restraint?.[vKey] !== false;
  const branchEndOf = new Set(branches.map((b) => `${b.branchRouteId}|${b.nodeId}`));
  const transfers = new Map(); // host routeId -> [{chainageMm, forceN, incomplete}]
  const segmentLoads = [], routeRows = [];
  const { order, blocked } = solveOrder(routes, branches);
  for (const r of blocked) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_BRANCH_LOOP', message: `Route ${r.routeId} is part of a branch loop; its weight is not allocated.`, data: { routeId: r.routeId } });

  for (const route of order) {
    const loads = [], supports = [], seen = new Set();
    let incomplete = false;
    for (const e of route.entries) {
      const mass = segmentMass(e.segment);
      incomplete ||= mass.incomplete;
      const forceN = mass.knownWeight_N;
      loads.push(e.endMm - e.startMm > 1e-6 ? { startMm: e.startMm, endMm: e.endMm, forceN } : { chainageMm: e.startMm, forceN });
      segmentLoads.push({ ...segmentLoadRow(e.segment, mass), routeId: route.routeId, startChainage_mm: e.startMm, endChainage_mm: e.endMm, supportNodeIds: [], reactionShare_N: null, knownReactionShare_N: null, formulaIds: [...MASS_FORMULAS.map((f) => f.id), THREE_MOMENT_METHOD_ID] });
      if (mass.incomplete) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_MASS_UNRESOLVED', message: `Segment ${e.segment.id} has unresolved mass terms. Review its dimensions, densities and component weight.`, data: { segmentId: e.segment.id, missingMassTerms: mass.missingMassTerms } });
    }
    for (const t of transfers.get(route.routeId) || []) { loads.push({ chainageMm: t.chainageMm, forceN: t.forceN }); incomplete ||= t.incomplete; }
    for (const [nodeId, chainageMm] of Object.entries(route.nodeChainage)) {
      const support = supportMap.get(nodeId);
      if (!support || seen.has(nodeId) || branchEndOf.has(`${route.routeId}|${nodeId}`) || support.routeIds.length) continue;
      seen.add(nodeId);
      if (vertical(support)) { support.routeIds.push(route.routeId); supports.push({ siteId: nodeId, chainageMm, twoWay: support.type === 'anchor' }); }
    }
    const held = branches.filter((b) => b.branchRouteId === route.routeId && b.hostRouteId && b.hostRouteId !== route.routeId);
    for (const b of held) supports.push({ siteId: `tee:${b.nodeId}`, chainageMm: b.branchChainageMm, twoWay: true });

    const solved = solveContinuousSpan({ supports, loads, method: THREE_MOMENT_LIFTOFF_V1 });
    for (const [siteId, reactionN] of Object.entries(solved.reactionsBySiteId)) {
      const branch = held.find((b) => `tee:${b.nodeId}` === siteId);
      if (branch) { transfers.set(branch.hostRouteId, [...(transfers.get(branch.hostRouteId) || []), { chainageMm: branch.hostChainageMm, forceN: reactionN, incomplete }]); continue; }
      const support = supportMap.get(siteId);
      support.knownReaction_N += reactionN;
      support.incomplete ||= incomplete;
      support.released ||= solved.releasedSiteIds.includes(siteId);
      support.assignedSegments.push(...route.entries.map((e) => e.segment.id));
    }
    const supportNodeIds = supports.filter((s) => !s.siteId.startsWith('tee:')).map((s) => s.siteId);
    for (const row of segmentLoads) if (row.routeId === route.routeId) row.supportNodeIds = supportNodeIds;
    if (solved.status === 'NO_SUPPORT') diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_SEGMENT_HAS_NO_SUPPORT_NODE', message: `Route ${route.routeId} has no vertical support. Its weight is unallocated.`, data: { routeId: route.routeId } });
    if (solved.status === 'SINGLE_SUPPORT_MOMENT_UNRESOLVED') diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_SINGLE_SUPPORT', message: `Route ${route.routeId} rests on one support only: it takes the whole weight, and the overturning moment (${Math.round(solved.unresolvedMomentNmm / 1000)} N·m) is not held by any support.`, data: { routeId: route.routeId, unresolvedMoment_Nmm: solved.unresolvedMomentNmm } });
    if (solved.status === 'LIFTOFF_NOT_CONVERGED') diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_LIFTOFF_NOT_CONVERGED', message: `Route ${route.routeId}: lift-off did not settle; check its supports.`, data: { routeId: route.routeId } });
    routeRows.push({ routeId: route.routeId, nodeIds: Object.keys(route.nodeChainage), supportNodeIds, status: solved.status, releasedSupportNodeIds: solved.releasedSiteIds.filter((id) => !id.startsWith('tee:')), branchEnds: held.map((b) => ({ nodeId: b.nodeId, hostRouteId: b.hostRouteId })), planLength_mm: route.entries.at(-1)?.endMm ?? 0, totalForce_N: solved.totalForceN });
  }

  return finishSupportLoads({
    methodId: THREE_MOMENT_METHOD_ID,
    upstreamMethod: `LOADCALC ${THREE_MOMENT_LIFTOFF_V1}`,
    verticalAxis,
    assumptions: [
      'Vertical support load only, from weight. A support free in the vertical axis (a side guide) takes none and is marked not vertical.',
      `Vertical axis is ${verticalAxis}; span length is the plan (horizontal) length, so a riser's weight lands where it meets the horizontal pipe.`,
      'Each route is a continuous beam with uniform EI over pinned vertical supports (Clapeyron three-moment equation).',
      'A rest support that would pull down is released (lift-off); anchors and branch ends held at their tee are two-way.',
      'At a tee the two most nearly straight pipes form the header; a branch end reaction is a point load on the header at the tee.',
      'No support settlement, spring stiffness, friction redistribution, thermal, seismic, wind or dynamic effect is included.',
    ],
    formulas: [...MASS_FORMULAS, { id: THREE_MOMENT_METHOD_ID, expression: 'M(i−1)·L(i) + 2·M(i)·(L(i)+L(i+1)) + M(i+1)·L(i+1) = −6·(A·a/L)(i) − 6·(A·b/L)(i+1); R from span statics' }],
    segmentLoads, supportMap, routes: routeRows, diagnostics,
  });
}
