/**
 * Thermal strain (in/in) of each element. WT-01 S-09 option C: with the "each line's own
 * temperature" basis, params.segmentThermalStrain holds α(T_line)·(T_line − T_install) by
 * segment id; elements without one use the global α·ΔT. Returns null when no element has
 * its own value, so the global formulas stay exactly as before.
 */
export function segmentStrainOf(params, segments, alpha, deltaT) {
  const own = params?.segmentThermalStrain;
  if (!own || typeof own !== 'object') return null;
  const strains = segments.map((seg) => (Number.isFinite(own[seg.id]) ? own[seg.id] : alpha * deltaT));
  return strains.some((v, i) => Number.isFinite(own[segments[i].id])) ? (_seg, index) => strains[index] : null;
}

/** Σ L·strain per run axis (the per-line form of α·ΔT·L_total_axis). */
export function axisGrowth(segments, lengthOf, strainOf) {
  const out = { X: 0, Y: 0, Z: 0 };
  segments.forEach((seg, index) => { if (Object.hasOwn(out, seg.axis)) out[seg.axis] += lengthOf(seg, index) * strainOf(seg, index); });
  return out;
}

/**
 * Thermal displacement each straight leg must absorb, by axis, in guided-cantilever screening.
 * Two rules, side by side; the user picks one.
 *
 * TOTAL_RUN (the original rule): every leg absorbs, along each axis perpendicular to it,
 *   α·ΔT times the total pipe length along that axis in the whole network. Opposite runs
 *   add up and anchors part-way along do not split it, so it can overstate the movement.
 * ANCHOR_NET: for each path between two anchors, the free growth is α·ΔT times the net
 *   anchor-to-anchor distance along each axis (opposite runs cancel). The legs on that
 *   path that lie across the axis share it in proportion to their flexibility L³/I, as
 *   springs in series. A leg on several paths takes the largest share per axis. Legs on
 *   no anchor-to-anchor path (a free end) get no movement. With fewer than two anchors
 *   or without node positions it falls back to TOTAL_RUN, with a warning.
 */
export const EXPANSION_RULES = Object.freeze([
  Object.freeze({ id: 'ANCHOR_NET', label: 'Net between anchors', note: 'Growth between each pair of anchors (opposite runs cancel), shared by the legs across it in proportion to L³/I.' }),
  Object.freeze({ id: 'TOTAL_RUN', label: 'Total run per axis', note: 'Every leg takes α·ΔT times all pipe along each other axis. Original rule; conservative.' }),
]);
export const DEFAULT_EXPANSION_RULE = 'TOTAL_RUN'; // solver default; 3D Calc opens on ANCHOR_NET
const AXES = ['X', 'Y', 'Z'];
const AXIS_INDEX = { X: 0, Y: 1, Z: 2 };
const isAnchorNode = (node) => String(node?.type || '').toLowerCase() === 'anchor';

/**
 * Imposed movement of an anchor (nozzle growth, settlement), in, global axes. Stored on the
 * node as imposedMovement_in {x, y, z}; zero when absent or not an anchor.
 */
export function anchorMovement(node) {
  const m = isAnchorNode(node) ? node?.imposedMovement_in : null;
  const read = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return { X: read(m?.x), Y: read(m?.y), Z: read(m?.z) };
}

/** Per axis, the largest relative imposed movement between any two anchors (max − min), in. */
export function anchorMovementRange(nodes = {}) {
  const moves = Object.values(nodes).filter(isAnchorNode).map(anchorMovement);
  return Object.fromEntries(AXES.map((axis) => {
    const values = moves.map((m) => m[axis]);
    return [axis, values.length ? Math.max(...values) - Math.min(...values) : 0];
  }));
}
const anyMovement = (range) => AXES.some((axis) => range[axis] !== 0);

/**
 * @param {object} input
 * @param {Record<string, {type?: string, pos?: number[]}>} input.nodes
 * @param {Array<{id: string, startNode: string, endNode: string, axis: string}>} input.segments
 * @param {Map<string, {legId: string, segmentIds: string[]}>} input.legs straight leg of each element
 * @param {(segment: object, index: number) => number} input.lengthOf element length, in
 * @param {(legId: string) => number} input.bendingLengthOf leg bending length, in
 * @param {(legId: string) => number} input.inertiaOf leg moment of inertia, in⁴
 * @param {number} input.alpha in/in/°F
 * @param {number} input.deltaT °F
 * @param {string} [input.rule]
 * @returns {{ rule: string, requestedRule?: string, fellBack?: boolean, displacementOf: (segmentId: string) => {X: number, Y: number, Z: number}, trace: object, diagnostics: object[] }}
 */
export function legDisplacements({ nodes = {}, segments = [], legs, lengthOf, bendingLengthOf, inertiaOf, alpha, deltaT, strainOf = null, rule = DEFAULT_EXPANSION_RULE }) {
  const growth = (length) => alpha * length * deltaT;
  const totalRun = () => {
    const totalRuns = { X: 0, Y: 0, Z: 0 };
    segments.forEach((seg, index) => { if (Object.hasOwn(totalRuns, seg.axis)) totalRuns[seg.axis] += lengthOf(seg, index); });
    // Imposed anchor movement: the largest relative movement between anchors is added (conservative).
    const range = anchorMovementRange(nodes);
    const own = strainOf ? axisGrowth(segments, lengthOf, strainOf) : null;
    const deltas = own ? { X: own.X + range.X, Y: own.Y + range.Y, Z: own.Z + range.Z } : { X: growth(totalRuns.X) + range.X, Y: growth(totalRuns.Y) + range.Y, Z: growth(totalRuns.Z) + range.Z };
    return {
      rule: 'TOTAL_RUN', displacementOf: () => deltas, diagnostics: [],
      trace: {
        name: 'Thermal displacement by run axis (total run)',
        expression: anyMovement(range)
          ? 'delta_axis = alpha × L_total_axis × deltaT + (max − min imposed anchor movement along axis), taken by every leg across the axis'
          : 'delta_axis = alpha × L_total_axis × deltaT, taken by every leg across the axis',
        values: { alpha, deltaT, totalRuns, ...(anyMovement(range) ? { anchorMovementRange_in: range } : {}), deltas },
      },
    };
  };
  if (rule === 'TOTAL_RUN') return totalRun();
  if (rule !== 'ANCHOR_NET') throw new RangeError(`Unknown expansion rule: ${rule}.`);

  const diagnostics = [];
  const anchors = Object.keys(nodes).filter((id) => isAnchorNode(nodes[id]));
  const zero = { X: 0, Y: 0, Z: 0 };
  // The net rule cannot apply: use the total-run rule (conservative) and say so.
  const fallBack = (code, message) => {
    const fallback = totalRun();
    return {
      ...fallback, requestedRule: rule, fellBack: true,
      diagnostics: [{ severity: 'WARNING', code, message: `${message} The total-run rule (conservative) was used instead.` }],
      trace: { ...fallback.trace, name: `${fallback.trace.name}, used because the net rule cannot apply`, values: { ...fallback.trace.values, requestedRule: rule, reason: code } },
    };
  };
  if (anchors.length < 2) return fallBack('GC3D_NET_RULE_NEEDS_TWO_ANCHORS', 'The net-between-anchors rule needs at least two anchors.');
  const signedRun = segments.map((seg, index) => {
    const a = nodes[seg.startNode]?.pos;
    const b = nodes[seg.endNode]?.pos;
    const k = AXIS_INDEX[seg.axis];
    if (!Array.isArray(a) || !Array.isArray(b) || k === undefined) return null;
    const along = Number(b[k]) - Number(a[k]);
    return Number.isFinite(along) ? Math.sign(along) * lengthOf(seg, index) : null;
  });
  if (signedRun.includes(null)) return fallBack('GC3D_NET_RULE_NEEDS_POSITIONS', 'The net-between-anchors rule needs node positions to tell run directions.');

  const edges = new Map();
  segments.forEach((seg, index) => {
    for (const [from, to] of [[seg.startNode, seg.endNode], [seg.endNode, seg.startNode]]) {
      if (!edges.has(from)) edges.set(from, []);
      edges.get(from).push({ to, index, sign: from === seg.startNode ? 1 : -1 });
    }
  });
  const anchorSet = new Set(anchors);
  // Shortest path from one anchor to each other anchor, not passing through a third anchor.
  const pathsFrom = (start) => {
    const previous = new Map([[start, null]]);
    const queue = [start];
    while (queue.length) {
      const at = queue.shift();
      if (at !== start && anchorSet.has(at)) continue;
      for (const edge of edges.get(at) || []) {
        if (previous.has(edge.to)) continue;
        previous.set(edge.to, { from: at, edge });
        queue.push(edge.to);
      }
    }
    return anchors.filter((end) => end > start && previous.has(end)).map((end) => {
      const steps = [];
      for (let at = end; previous.get(at); at = previous.get(at).from) steps.push(previous.get(at).edge);
      return { start, end, steps };
    });
  };

  const best = new Map();
  const paths = [];
  for (const start of anchors) {
    for (const { end, steps } of pathsFrom(start)) {
      const net = { X: 0, Y: 0, Z: 0 }, netGrowth = { X: 0, Y: 0, Z: 0 };
      steps.forEach(({ index, sign }) => { net[segments[index].axis] += sign * signedRun[index]; if (strainOf) netGrowth[segments[index].axis] += sign * signedRun[index] * strainOf(segments[index], index); });
      const legIds = [...new Set(steps.map(({ index }) => legs.get(segments[index].id).legId))];
      const legAxis = new Map(steps.map(({ index }) => [legs.get(segments[index].id).legId, segments[index].axis]));
      const shares = {};
      // Imposed anchor movement: the pipe takes the mismatch between its free growth and how
      // far the end anchor moved relative to the start anchor.
      const mStart = anchorMovement(nodes[start]);
      const mEnd = anchorMovement(nodes[end]);
      const imposed = { X: mEnd.X - mStart.X, Y: mEnd.Y - mStart.Y, Z: mEnd.Z - mStart.Z };
      for (const axis of AXES) {
        const free = Math.abs((strainOf ? netGrowth[axis] : growth(net[axis])) - imposed[axis]);
        const across = legIds.filter((legId) => legAxis.get(legId) !== axis);
        const flex = across.map((legId) => bendingLengthOf(legId) ** 3 / inertiaOf(legId));
        const sum = flex.reduce((s, f) => s + f, 0);
        across.forEach((legId, i) => {
          const share = sum > 0 ? free * flex[i] / sum : 0;
          if (!best.has(legId)) best.set(legId, { ...zero });
          best.get(legId)[axis] = Math.max(best.get(legId)[axis], share);
          (shares[legId] ||= {})[axis] = share;
        });
      }
      paths.push({ from: start, to: end, net_in: net, ...(anyMovement(imposed) ? { imposedRelative_in: imposed } : {}), legIds, shares });
    }
  }
  const unassigned = [...new Set([...legs.values()].map((leg) => leg.legId))].filter((legId) => !best.has(legId));
  if (unassigned.length) {
    diagnostics.push({ severity: 'WARNING', code: 'GC3D_LEG_NOT_BETWEEN_ANCHORS', message: `Legs ${unassigned.join(', ')} lie on no anchor-to-anchor path (a free end); no thermal movement is assigned to them.`, data: { legIds: unassigned } });
  }
  return {
    rule, diagnostics,
    displacementOf: (segmentId) => best.get(legs.get(segmentId)?.legId) || zero,
    trace: {
      name: 'Thermal displacement between anchors (net, shared by L³/I)',
      expression: 'free_axis = |alpha × net anchor-to-anchor run along axis × deltaT − (end − start imposed anchor movement)|; leg share = free_axis × (L³/I) / Σ(L³/I) over legs across the axis on that path; largest share per leg',
      values: { alpha, deltaT, paths },
    },
  };
}
