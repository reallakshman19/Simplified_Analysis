import { buildDegreeMap, classifyCanonicalTopology } from '../../core/geometry/topologyClassifier.js';

const AXIS_TOL = 1e-6;
const BRANCH_SEGMENT_TYPES = new Set(['TEE', 'OLET', 'BRANCH']);

const fail = (code, reason) => ({ ok: false, code, reason, terminalIds: [] });

/**
 * Validate whether a canonical-converted route fits the two-anchor orthogonal
 * guided-cantilever screening scope used by Calc Extended (2D & 3D).
 */
export function validateExtendedTwoAnchorRoute(nodes, segments, anchors = {}, { requireAnchors = true } = {}) {
  if (!Array.isArray(nodes) || nodes.length < 2 || !Array.isArray(segments) || segments.length === 0) {
    return fail('EXT_GEOMETRY_MISSING', 'Provide at least two nodes and one pipe segment for two-anchor screening.');
  }

  const nodeMap = new Map();
  for (const node of nodes) {
    if (!node || !node.id || nodeMap.has(node.id)) {
      return fail('EXT_NODE_INVALID', 'Route nodes must have unique non-empty identifiers.');
    }
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y) || !Number.isFinite(node.z)) {
      return fail('EXT_NODE_INVALID', `Node ${node.id} requires finite X, Y, and Z coordinates (ft).`);
    }
    nodeMap.set(node.id, node);
  }

  const neighbors = new Map(nodes.map((node) => [node.id, []]));
  for (const segment of segments) {
    if (!segment || typeof segment !== 'object') {
      return fail('EXT_TOPOLOGY_INVALID', 'Route contains an invalid segment definition.');
    }
    if (segment.branch === true || BRANCH_SEGMENT_TYPES.has(String(segment.type || '').toUpperCase())) {
      return fail('EXT_UNSUPPORTED_BRANCH', 'Branch, tee, or olet fittings are outside two-anchor guided-cantilever screening. Use dedicated branch screening.');
    }
    const start = nodeMap.get(segment.startNodeId);
    const end = nodeMap.get(segment.endNodeId);
    if (!start || !end || start.id === end.id) {
      return fail('EXT_TOPOLOGY_INVALID', 'Route contains a self-loop or references a missing endpoint node.');
    }
    const activeAxes = ['x', 'y', 'z'].filter((axis) => Math.abs(end[axis] - start[axis]) > AXIS_TOL);
    if (activeAxes.length !== 1) {
      return fail(
        'EXT_NON_ORTHOGONAL_OR_ZERO',
        'Two-anchor guided-cantilever screening requires nonzero, axis-aligned orthogonal pipe segments. Skewed or zero-length segments are unsupported.'
      );
    }
    neighbors.get(start.id).push(end.id);
    neighbors.get(end.id).push(start.id);
  }

  const geometry = { nodes, segments };
  const topologySummary = classifyCanonicalTopology(geometry);
  if (topologySummary.branchNodeCount > 0) {
    return fail('EXT_UNSUPPORTED_BRANCH', 'Branched piping routes require branch-aware analysis and are outside two-anchor screening.');
  }
  if (topologySummary.openEndCount !== 2 || topologySummary.isolatedNodeCount > 0) {
    return fail(
      'EXT_UNSUPPORTED_TOPOLOGY',
      'Cyclic or disconnected routes are outside two-anchor screening. Supply a single continuous unbranched run between two terminal anchors.'
    );
  }

  const degreeMap = buildDegreeMap(geometry);
  const terminalIds = nodes.filter((node) => degreeMap.get(node.id) === 1).map((node) => node.id);
  const visited = new Set();
  const stack = [terminalIds[0]];
  while (stack.length > 0) {
    const current = stack.pop();
    if (visited.has(current)) continue;
    visited.add(current);
    stack.push(...neighbors.get(current));
  }
  if (visited.size !== nodes.length) {
    return fail(
      'EXT_UNSUPPORTED_TOPOLOGY',
      'Disconnected route segments detected. Supply a single continuous unbranched run between two terminal anchors.'
    );
  }

  const terminalSet = new Set(terminalIds);
  const intermediateMarkedAnchor = nodes.find((node) => node.restraint === 'ANCHOR' && !terminalSet.has(node.id));
  if (intermediateMarkedAnchor) {
    return fail(
      'EXT_INTERMEDIATE_ANCHORS',
      `Intermediate anchor ${intermediateMarkedAnchor.id} is outside two-anchor guided-cantilever screening.`
    );
  }

  const a1 = anchors?.anchor1 || null;
  const a2 = anchors?.anchor2 || null;
  if (requireAnchors) {
    if (!a1 || !a2 || a1 === a2 || !nodeMap.has(a1) || !nodeMap.has(a2)) {
      return fail('EXT_ANCHORS_INVALID', 'Select two distinct terminal anchor nodes before running screening.');
    }
    if (!terminalSet.has(a1) || !terminalSet.has(a2)) {
      return fail(
        'EXT_INTERMEDIATE_ANCHORS',
        'Both selected anchors must be the terminal endpoints of the continuous run; intermediate anchors are outside two-anchor screening.'
      );
    }
  } else {
    if ((a1 && a2 && a1 === a2) || (a1 && !nodeMap.has(a1)) || (a2 && !nodeMap.has(a2))) {
      return fail('EXT_ANCHORS_INVALID', 'Select two distinct terminal anchor nodes before running screening.');
    }
    if ((a1 && !terminalSet.has(a1)) || (a2 && !terminalSet.has(a2))) {
      return fail(
        'EXT_INTERMEDIATE_ANCHORS',
        'Selected anchors must be terminal endpoints of the continuous run; intermediate anchors are outside two-anchor screening.'
      );
    }
  }

  return { ok: true, code: null, reason: null, terminalIds };
}
