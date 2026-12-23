// Coordinate custody for CAESAR ACCDB export. All derived positions are in stored Z-up mm.
import { toStored } from '../../../vendors/uxml-axes/uxml-axes.mjs';

export const ACCDB_COORDINATE_RECONCILIATION = 'accdb-coordinate-reconciliation/v1';
export const ACCDB_COORDINATE_CONFLICT = 'ACCDB_COORDINATE_CONFLICT';
export const ACCDB_COORDINATE_REVIEW_CANCELLED = 'ACCDB_COORDINATE_REVIEW_CANCELLED';
const axes = ['X', 'Y', 'Z'];
const keys = ['x', 'y', 'z'];
const rounded = (v) => Number(v.toFixed(4));
const size = (p) => Math.hypot(p.x, p.y, p.z);
const minus = (a, b) => Object.fromEntries(keys.map(k => [k, a[k] - b[k]]));
const magnitude = (p) => Math.max(...keys.map(k => Math.abs(p[k])));
const close = (a, b) => size(minus(a, b)) <= Math.max(0.01, Math.max(magnitude(a), magnitude(b)) * 5e-7);
const pair = (i, j) => JSON.stringify([i, j]);
const put = (map, key, value) => { if (!map.has(key)) map.set(key, []); map.get(key).push(value); };
const listed = (ids) => ids.slice(0, 6).join(', ') + (ids.length > 6 ? ', …' : '');

function matchesDeclaredDelta(element, row, length, up) {
  const raw = axes.map(k => element['DELTA_' + k]);
  // Missing columns are not evidence. CAESAR's explicit blank/sentinel means zero on that axis.
  if (axes.some(k => !Object.hasOwn(element, 'DELTA_' + k)) ||
      raw.some(v => v != null && (typeof v !== 'number' || !Number.isFinite(v)))) return false;
  const d = raw.map(v => length(v) ?? 0);
  const declared = toStored({ x: d[0], y: d[1], z: d[2] }, up);
  if (!row.from || !row.to || size(declared) <= 1e-6) return false;
  const residual = size(minus(minus(row.to, row.from), declared));
  // Difference of two single-precision positions and a single-precision displacement.
  return residual <= Math.max(0.01, (magnitude(row.from) + magnitude(row.to) + magnitude(declared)) * 5e-7);
}

function closedAt(id, incident) {
  const neighbors = (incident.get(id) ?? []).map(e => e.FROM_NODE === id ? e.TO_NODE : e.FROM_NODE);
  if (new Set(neighbors).size < 2 || neighbors.includes(id)) return false;
  // Every leg at a disputed node must have a route to the other legs without this node.
  // A repeated ID joining disconnected runs, or an ambiguous terminal, is not a closed-loop gap.
  const visited = new Set([id, neighbors[0]]), queue = [neighbors[0]];
  for (let i = 0; i < queue.length; i++) {
    for (const e of incident.get(queue[i]) ?? []) {
      const next = e.FROM_NODE === queue[i] ? e.TO_NODE : e.FROM_NODE;
      if (!visited.has(next)) { visited.add(next); queue.push(next); }
    }
  }
  return neighbors.every(n => visited.has(n));
}

function reviewable(id, observations, incident, coordinateRows, length, up) {
  if (!closedAt(id, incident)) return false;
  const edges = incident.get(id), byPair = new Map();
  for (const e of edges) {
    const key = pair(e.FROM_NODE, e.TO_NODE);
    if (byPair.has(key)) return false;
    byPair.set(key, e);
    const rows = coordinateRows.get(key);
    if (rows?.length !== 1 || !matchesDeclaredDelta(e, rows[0], length, up)) return false;
  }
  return observations.every(o => byPair.has(pair(o.fromNode, o.toNode)));
}

export function reconciliationNote(receipt) {
  if (receipt?.schema !== ACCDB_COORDINATE_RECONCILIATION || !Array.isArray(receipt.nodes) || !receipt.nodes.length ||
    !receipt.nodes.every(n => n && ['number', 'string'].includes(typeof n.nodeId) && Number.isFinite(n.maxGapMm) && Number.isFinite(n.maxMovementMm))) return null;
  const labels = receipt.nodes.map(n => String(n.nodeId));
  const maxGap = receipt.nodes.reduce((max, n) => Number.isFinite(n.maxGapMm) ? Math.max(max, n.maxGapMm) : max, 0);
  const maxMove = receipt.nodes.reduce((max, n) => Number.isFinite(n.maxMovementMm) ? Math.max(max, n.maxMovementMm) : max, 0);
  return 'ACCDB loop-closure coordinates reconciled at ' + labels.length + ' node(s): ' + listed(labels) +
    '. Largest source gap ' + maxGap.toFixed(2) + ' mm; largest endpoint movement ' + maxMove.toFixed(2) +
    ' mm. Original positions are retained in the UXML header. Review the adjusted geometry before analysis.';
}

export function coordinateReviewMessage(receipt) {
  const max = receipt.nodes.reduce((m, n) => Math.max(m, n.maxMovementMm), 0);
  const details = receipt.nodes.slice(0, 12).map(n => 'Node ' + n.nodeId + ': gap ' + n.maxGapMm.toFixed(2) +
    ' mm; maximum endpoint movement ' + n.maxMovementMm.toFixed(2) + ' mm.').join('\n');
  return 'The ACCDB gives different positions for ' + receipt.nodes.length + ' closed-loop node(s), despite valid individual element displacements.\n\n' +
    details + (receipt.nodes.length > 12 ? '\n… ' + (receipt.nodes.length - 12) + ' more node(s). All originals will be retained.' : '') +
    '\n\nReconcile each node to the mean of its distinct source positions (largest movement ' + max.toFixed(2) +
    ' mm) and save UXML? This changes the affected pipe geometry and support locations. Review before analysis. Cancel leaves the original model unchanged.';
}

/** Strict by default. Even with permission, only source-supported loop-closure gaps may be reconciled. */
export function resolveAccdbCoordinates(rows, elements, length, up, reconcile = false) {
  const incident = new Map(), observations = new Map(), coordinateRows = new Map();
  for (const e of elements) for (const id of new Set([e.FROM_NODE, e.TO_NODE])) put(incident, id, e);
  const point = (raw) => {
    const values = raw.map(length);
    if (!values.every(Number.isFinite)) return null;
    const p = toStored({ x: values[0], y: values[1], z: values[2] }, up);
    return Object.fromEntries(keys.map(k => [k, rounded(p[k])]));
  };
  for (const [index, r] of rows.entries()) {
    const rawFrom = axes.map(k => r['FROM_NODE_' + k]), rawTo = axes.map(k => r['TO_NODE_' + k]);
    const from = point(rawFrom), to = point(rawTo);
    const evidence = { row: index + 1, fromNode: r.FROM_NODE, toNode: r.TO_NODE };
    put(coordinateRows, pair(r.FROM_NODE, r.TO_NODE), { from, to });
    if (from && incident.has(r.FROM_NODE)) put(observations, r.FROM_NODE, { ...evidence, endpoint: 'FROM', sourceCoordinates: rawFrom, pointMm: from });
    if (to && incident.has(r.TO_NODE)) put(observations, r.TO_NODE, { ...evidence, endpoint: 'TO', sourceCoordinates: rawTo, pointMm: to });
  }

  const nodes = new Map(), conflicts = [];
  for (const [id, list] of observations) {
    const distinct = [];
    for (const o of list) if (!distinct.some(p => close(p, o.pointMm))) distinct.push(o.pointMm);
    nodes.set(id, distinct[0]); // retain existing first-position behavior for ordinary precision noise
    if (distinct.length > 1) {
      distinct.sort((a, b) => a.x - b.x || a.y - b.y || a.z - b.z);
      const mean = Object.fromEntries(keys.map(k => [k, rounded(distinct.reduce((sum, p) => sum + p[k], 0) / distinct.length)]));
      let maxGap = 0;
      for (let i = 0; i < distinct.length; i++) for (let j = i + 1; j < distinct.length; j++)
        maxGap = Math.max(maxGap, size(minus(distinct[i], distinct[j])));
      const maxMovement = list.reduce((max, o) => Math.max(max, size(minus(o.pointMm, mean))), 0);
      conflicts.push({ nodeId: id, positionMm: mean, distinctPositionsMm: distinct,
        maxGapMm: rounded(maxGap), maxMovementMm: rounded(maxMovement),
        affectedElementIds: incident.get(id).map(e => String(e.ELEMENTID)),
        observations: list, reviewable: reviewable(id, list, incident, coordinateRows, length, up) });
    }
  }
  if (!conflicts.length) return { nodes, reconciliation: null };

  conflicts.sort((a, b) => Number(a.nodeId) - Number(b.nodeId));
  const unavailable = conflicts.filter(c => !c.reviewable);
  const message = 'The ACCDB gives two positions for node ' + listed(conflicts.map(c => c.nodeId)) + '.';
  if (unavailable.length) throw new Error(message + ' Cannot safely reconcile node(s) ' +
    listed(unavailable.map(c => c.nodeId)) + ': no verified closed loop with matching element displacements. Correct their source geometry.');
  const reconciliation = { schema: ACCDB_COORDINATE_RECONCILIATION, method: 'MEAN_DISTINCT_POSITIONS',
    sourceUp: up, sourceLengthToMm: length(1), nodes: conflicts };
  if (!reconcile) {
    const error = new Error(message + ' Review the loop-closure gaps using ACCDB → UXML to reconcile and export.');
    error.code = ACCDB_COORDINATE_CONFLICT;
    error.reconciliation = reconciliation;
    throw error;
  }
  for (const conflict of conflicts) nodes.set(conflict.nodeId, conflict.positionMm);
  return { nodes, reconciliation };
}
