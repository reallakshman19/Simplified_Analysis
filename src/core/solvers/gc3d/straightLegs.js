/**
 * Group model elements into the straight legs the guided-cantilever method bends.
 *
 * A leg is a straight run between direction changes. Flanges, valves, reducers,
 * supports and split points along a straight run are elements of the same leg,
 * not legs of their own: the formula F = 12EIΔ/L³ needs the bending length, and
 * a 4-inch flange piece used as L gives forces thousands of times too high.
 * A leg ends at a node where the axis changes, at a node joining other than two
 * elements (line end or tee), and at an anchor.
 *
 * @param {Record<string, {type?: string}>} nodes GC3D nodes by ID.
 * @param {Array<{id: string, startNode: string, endNode: string, axis: string}>} segments Elements, each along X, Y or Z.
 * @param {(segment: object, index: number) => number} lengthOf Element length in inches.
 * @returns {Map<string, {legId: string, legLength_in: number, segmentIds: string[]}>} Leg of each element, by element ID.
 */
export function groupStraightLegs(nodes = {}, segments = [], lengthOf) {
  const byNode = new Map();
  segments.forEach((segment, index) => {
    for (const nodeId of [segment.startNode, segment.endNode]) {
      if (!byNode.has(nodeId)) byNode.set(nodeId, []);
      byNode.get(nodeId).push(index);
    }
  });

  const continuesThrough = (nodeId, axis) => {
    const at = byNode.get(nodeId) || [];
    if (at.length !== 2) return false;
    if (String(nodes[nodeId]?.type || '').toLowerCase() === 'anchor') return false;
    return at.every((index) => segments[index].axis === axis);
  };

  const legBySegment = new Map();
  segments.forEach((first, firstIndex) => {
    if (legBySegment.has(first.id)) return;
    const members = new Set([firstIndex]);
    const pending = [firstIndex];
    while (pending.length) {
      const segment = segments[pending.pop()];
      for (const nodeId of [segment.startNode, segment.endNode]) {
        if (!continuesThrough(nodeId, first.axis)) continue;
        for (const next of byNode.get(nodeId)) {
          if (members.has(next)) continue;
          members.add(next);
          pending.push(next);
        }
      }
    }
    const ordered = [...members].sort((a, b) => a - b);
    const leg = {
      legId: segments[ordered[0]].id,
      legLength_in: ordered.reduce((sum, index) => sum + lengthOf(segments[index], index), 0),
      segmentIds: ordered.map((index) => segments[index].id),
    };
    for (const index of ordered) legBySegment.set(segments[index].id, leg);
  });
  return legBySegment;
}
