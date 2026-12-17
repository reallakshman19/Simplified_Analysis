import { readFiniteNumber } from '../../core/solvers/readFiniteNumber.js';

const COINCIDENT_MM = 1e-6;

function lengthOf(segment, nodes) {
  const start = nodes[segment.startNode]?.pos;
  const end = nodes[segment.endNode]?.pos;
  return start && end ? Math.hypot(...end.map((value, axis) => value - start[axis])) : NaN;
}

export function canMarkRigid(segment, nodes) {
  return Boolean(segment && !segment.arc && lengthOf(segment, nodes) > COINCIDENT_MM);
}

export function rigidSplitMass(segment, fraction) {
  if (!segment.rigid) return {};
  const weight = readFiniteNumber(segment.component?.componentWeight_kg
    ?? segment.properties?.component?.componentWeight_kg ?? segment.componentWeight_kg);
  if (weight === null) return {};
  // Length shares preserve total mass and its original midpoint in the rigid solve.
  const componentWeight_kg = weight * fraction;
  return { componentWeight_kg, component: { ...segment.component, componentWeight_kg } };
}

/** A rigid loop would constrain the same relative motion twice. Coincident fittings share one frame node. */
export function closesRigidLoop(candidate, nodes, segments) {
  const neighbours = new Map();
  for (const { startNode: start, endNode: end } of segments.filter(segment =>
    segment.rigid === true || lengthOf(segment, nodes) <= COINCIDENT_MM)) {
    neighbours.set(start, [...(neighbours.get(start) ?? []), end]);
    neighbours.set(end, [...(neighbours.get(end) ?? []), start]);
  }
  const visited = new Set([candidate.startNode]);
  for (const node of visited) {
    if (node === candidate.endNode) return true;
    for (const next of neighbours.get(node) ?? []) visited.add(next);
  }
  return false;
}

/** The frame needs one parent per rigid dependent node. Orient each tree for the solve only. */
export function orientRigidMembers(segments) {
  const at = new Map();
  for (const segment of segments) {
    if (segment.type !== 'RIGID') continue;
    for (const node of [segment.startNodeId, segment.endNodeId]) {
      if (!at.has(node)) at.set(node, []);
      at.get(node).push(segment);
    }
  }
  if (!at.size) return segments;
  const visited = new Set(), reversed = new Set();
  for (const root of at.keys()) {
    if (visited.has(root)) continue;
    const branch = new Set([root]);
    for (const parent of branch) {
      visited.add(parent);
      for (const segment of at.get(parent)) {
        const forward = segment.startNodeId === parent;
        const child = forward ? segment.endNodeId : segment.startNodeId;
        if (branch.has(child)) continue;
        branch.add(child);
        if (!forward) reversed.add(segment.id);
      }
    }
  }
  return segments.map(segment => reversed.has(segment.id) ? {
    ...segment, startNodeId: segment.endNodeId, endNodeId: segment.startNodeId,
    meta: { ...segment.meta, rigidReversed: true },
  } : segment);
}
