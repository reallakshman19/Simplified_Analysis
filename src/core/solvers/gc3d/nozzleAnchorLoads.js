/**
 * Loads on a vessel nozzle (an anchor) in global axes, from each calculation basis (split out of
 * nozzleCheck.js in step S3b of docs/PLAN_3D_ONE_TAB_2026-12-10.md):
 *   - per leg and lumped route: magnitudes from the chosen calc method (heat only; screening);
 *   - frame: PCD's frame, operating case (weight + heat + imposed anchor movement), signed.
 * The check uses magnitudes: F_lbf along each axis, M_inlbf about each axis.
 */
export const AXES = ['X', 'Y', 'Z'];
export const third = (a, b) => AXES.find((x) => x !== a && x !== b);
export const num = (v) => (v === '' || v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const zero = () => ({ X: 0, Y: 0, Z: 0 });

/** Main axis of a segment: its `axis`, or the largest coordinate difference of its end nodes. */
export function segmentAxis(seg, nodes) {
  if (AXES.includes(seg?.axis)) return seg.axis;
  const a = nodes?.[seg?.startNode]?.pos;
  const b = nodes?.[seg?.endNode]?.pos;
  if (!a || !b) return null;
  const d = [0, 1, 2].map((i) => Math.abs(b[i] - a[i]));
  return AXES[d.indexOf(Math.max(...d))];
}

export const segmentsAt = (segments, id) => segments.filter((s) => s.startNode === id || s.endNode === id);
const otherEnd = (seg, id) => (seg.startNode === id ? seg.endNode : seg.startNode);

/**
 * Per leg: the leg at the anchor (axis A) gives the shear along each perpendicular axis P and
 * the moment about the third axis; the legs meeting its far end give the axial force along A
 * (the largest of their forces along A).
 */
export function perLegAnchorLoads(nodeId, { nodes = {}, segments = [], legResults = [] }) {
  const byId = new Map(legResults.map((l) => [l.legId, l]));
  const F = zero();
  const M = zero();
  const legIds = [];
  for (const seg of segmentsAt(segments, nodeId)) {
    const A = segmentAxis(seg, nodes);
    const leg = byId.get(seg.id);
    if (!A || !leg) continue;
    legIds.push(seg.id);
    for (const [P, c] of Object.entries(leg.components || {})) {
      F[P] += Math.abs(c.F_lbf);
      M[third(A, P)] += Math.abs(c.M_inlbf);
    }
    // Walk to the far end of this straight leg.
    let node = otherEnd(seg, nodeId);
    let prev = seg;
    for (let guard = 0; guard < segments.length; guard += 1) {
      const next = segmentsAt(segments, node).find((s) => s !== prev && leg.straightLegId && byId.get(s.id)?.straightLegId === leg.straightLegId);
      if (!next) break;
      prev = next;
      node = otherEnd(next, node);
    }
    const axial = segmentsAt(segments, node).filter((s) => s !== prev).map((s) => Math.abs(byId.get(s.id)?.components?.[A]?.F_lbf ?? 0));
    F[A] += Math.max(0, ...axial);
  }
  return { F_lbf: F, M_inlbf: M, legIds, basis: 'PER_LEG' };
}

/**
 * Lumped route: the force along each axis is the route force for that axis; for each axis P
 * across the anchor's pipe (axis A) the moment about the third axis is M = S·Z, the guided
 * cantilever moment behind the axis stress.
 */
export function lumpedAnchorLoads(nodeId, { nodes = {}, segments = [], lumped }) {
  const F = zero();
  const M = zero();
  const seg = segmentsAt(segments, nodeId)[0];
  const A = seg ? segmentAxis(seg, nodes) : null;
  const I = num(lumped?.meta?.I_eff);
  const OD = num(lumped?.meta?.OD);
  const Z = I && OD ? (2 * I) / OD : null;
  for (const P of AXES) {
    const axis = lumped?.axes?.[P];
    if (Number.isFinite(axis?.force)) F[P] = Math.abs(axis.force);
    if (A && P !== A && Z && Number.isFinite(axis?.stress)) M[third(A, P)] += Math.abs(axis.stress) * Z;
  }
  return { F_lbf: F, M_inlbf: M, legIds: seg ? [seg.id] : [], basis: 'LUMPED_ROUTE' };
}

/** Global loads → nozzle local loads (magnitudes). */
export function toNozzleLocal(loads, nozzle) {
  const { radialAxis: r, vesselAxis: l, circAxis: c } = nozzle;
  return {
    F_r: loads.F_lbf[r], V_L: loads.F_lbf[l], V_C: loads.F_lbf[c],
    M_L: loads.M_inlbf[c], M_C: loads.M_inlbf[l], M_T: loads.M_inlbf[r],
  };
}

/**
 * Frame: the operating-case load the pipe puts on the anchor, from solveNozzleFrameLoads
 * (src/3d-analysis/solvers/nozzleFrameLoads.js). The check uses magnitudes; the signed loads,
 * and the heat case alone, are kept for the panel and the report.
 */
export function frameAnchorLoads(nodeId, frame) {
  const anchor = frame?.anchors?.[nodeId];
  if (!anchor) return null;
  const abs = (v) => Object.fromEntries(AXES.map((a) => [a, Math.abs(v[a])]));
  const { operating, heat, hot } = anchor;
  return {
    F_lbf: abs(operating.F_lbf), M_inlbf: abs(operating.M_inlbf), legIds: [], basis: frame.basis ?? 'FRAME_PCD_OPERATING',
    signed: { F_lbf: operating.F_lbf, M_inlbf: operating.M_inlbf, F_N: operating.F_N, M_Nm: operating.M_Nm },
    heatOnly: { F_lbf: heat.F_lbf, M_inlbf: heat.M_inlbf },
    ...(hot ? { hot: { F_lbf: hot.F_lbf, M_inlbf: hot.M_inlbf } } : {}), // S5a: heat part x Em/Ea, shown only
  };
}
