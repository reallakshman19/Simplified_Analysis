/** Rigid-closure node motion, straight pipe resize & 5-leg expansion offset reroute. */

import { pushIsoHistory } from './isoRouteModel.js';

const cloneData = (v) => structuredClone(v);
const roundMm = (v) => Math.round(v * 1000) / 1000;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Return true if a segment has a fixed catalog/rigid length (cannot stretch silently). */
export function isRigidIsoSegment(seg) {
  if (!seg) return false;
  const t = String(seg.type ?? 'PIPE').toUpperCase();
  return t !== 'PIPE' || Boolean(seg.meta?.catalogFittingBasis);
}

/** Collect node IDs coupled via rigid/fixed-F2F segments (or flexible downstream closure). */
export function collectRigidClosure(doc, seedNodeId, { includeConnectedPipeTree = false, excludeSegmentId = null } = {}) {
  const seen = new Set([seedNodeId]);
  const q = [seedNodeId];
  while (q.length) {
    const id = q.shift();
    for (const s of doc.segments) {
      if (s.id === excludeSegmentId) continue;
      if (s.startNodeId !== id && s.endNodeId !== id) continue;
      if (!includeConnectedPipeTree && !isRigidIsoSegment(s)) continue;
      const other = s.startNodeId === id ? s.endNodeId : s.startNodeId;
      if (!seen.has(other)) {
        seen.add(other);
        q.push(other);
      }
    }
  }
  return seen;
}

/** Move nodeId (+ rigid coupled components or rigid downstream branch) safely in 1 undo step. */
export function moveIsoNodeRigid(doc, nodeId, newPos, { preserveRigid = true, excludeSegmentId = null, moveClosure = null } = {}) {
  const node = doc.nodes.find((n) => n.id === nodeId);
  if (!node) return { ok: false, error: `Unknown node ${nodeId}.` };
  if (!Array.isArray(newPos) || newPos.length !== 3 || !newPos.every(Number.isFinite)) {
    return { ok: false, error: 'Target coordinates must be three finite numbers.' };
  }
  const delta = [newPos[0] - node.x, newPos[1] - node.y, newPos[2] - node.z];
  if (Math.hypot(...delta) <= 1e-6) return { ok: false, error: 'Target position equals current position.' };

  const closure = moveClosure ?? (preserveRigid ? collectRigidClosure(doc, nodeId, { excludeSegmentId }) : new Set([nodeId]));
  for (const s of doc.segments) {
    if (!isRigidIsoSegment(s)) continue;
    const inA = closure.has(s.startNodeId), inB = closure.has(s.endNodeId);
    if (inA !== inB) return { ok: false, error: `Rigid segment ${s.id} cannot stretch across boundary.` };
  }

  const base = pushIsoHistory(doc);
  // Quantize the translation once, not independently at each rigid endpoint.
  const applied=delta.map(roundMm);
  const nodes = base.nodes.map((n) => (closure.has(n.id)
    ? { ...cloneData(n), x: n.x + applied[0], y: n.y + applied[1], z: n.z + applied[2] }
    : cloneData(n)));

  for (const s of base.segments) {
    const a = nodes.find((n) => n.id === s.startNodeId), b = nodes.find((n) => n.id === s.endNodeId);
    if (a && b && Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) <= 1e-3) {
      return { ok: false, error: `Move collapses segment ${s.id} to zero length.` };
    }
  }
  // World-coordinate arc center follows its rigid endpoints; normal/sweep remain invariant.
  const segments = base.segments.map(s => {
    if (!closure.has(s.startNodeId) || !closure.has(s.endNodeId) || !s.meta?.arc) return s;
    const center = s.meta.arc.centerMm;
    if (!Array.isArray(center) || !center.every(Number.isFinite)) return s;
    return {...s,meta:{...s.meta,arc:{...s.meta.arc,centerMm:center.map((v,i)=>v+applied[i])}}};
  });
  return { ok: true, doc: { ...base, nodes, segments, selectedNodeId: nodeId }, movedCount: closure.size };
}

/** Resize an existing straight PIPE along its axis, shifting the downstream subtree cleanly. */
export function resizeIsoSegment(doc, segmentId, { lengthMm, fixedEnd = 'start' } = {}) {
  const seg = doc.segments.find((s) => s.id === segmentId);
  if (!seg) return { ok: false, error: `Unknown segment ${segmentId}.` };
  if (isRigidIsoSegment(seg)) return { ok: false, error: `Rigid component ${segmentId} (${seg.type}) cannot be resized directly.` };
  const targetLen = Number(lengthMm);
  if (!Number.isFinite(targetLen) || targetLen <= 1) return { ok: false, error: 'Positive length > 1 mm required.' };

  const fixedId = fixedEnd === 'end' ? seg.endNodeId : seg.startNodeId;
  const movingId = fixedEnd === 'end' ? seg.startNodeId : seg.endNodeId;
  const a = doc.nodes.find((n) => n.id === fixedId), b = doc.nodes.find((n) => n.id === movingId);
  if (!a || !b) return { ok: false, error: 'Segment endpoints missing.' };
  const v = [b.x - a.x, b.y - a.y, b.z - a.z];
  const oldLen = Math.hypot(...v);
  if (!(oldLen > 1e-3)) return { ok: false, error: 'Cannot resize zero-length segment.' };

  // A no-op is not a history entry or a solver invalidation. Preserve millimetre precision.
  if (Math.abs(targetLen - oldLen) <= 0.0005) return { ok: true, doc, unchanged: true, oldLen: roundMm(oldLen), newLen: roundMm(oldLen), shiftedNodes: 0 };
  const closure = collectRigidClosure(doc, movingId, { includeConnectedPipeTree: true, excludeSegmentId: seg.id });
  if (closure.has(fixedId)) return { ok: false, error: 'Cannot resize segment inside a closed loop; move node or split first.' };

  const targetPos = [a.x + (v[0] * targetLen) / oldLen, a.y + (v[1] * targetLen) / oldLen, a.z + (v[2] * targetLen) / oldLen];
  const moved = moveIsoNodeRigid(doc, movingId, targetPos, { moveClosure: closure });
  if (!moved.ok) return moved;
  return { ok: true, doc: { ...moved.doc, selectedSegmentId: segmentId, selectedNodeId: null }, oldLen: roundMm(oldLen), newLen: roundMm(targetLen), shiftedNodes: moved.movedCount };
}

/** Build non-mutating preview for turning one straight PIPE into a 5-leg perpendicular expansion loop. */
export function previewOffsetReroute(doc, { segmentId, axis = 'Z', offsetMm, leadMm, tailMm } = {}) {
  const seg = doc.segments.find((s) => s.id === segmentId);
  if (!seg) return { ok: false, error: `Unknown segment ${segmentId}.` };
  if (isRigidIsoSegment(seg)) return { ok: false, error: `Cannot offset-reroute rigid component ${segmentId} (${seg.type}).` };
  const k = 'XYZ'.indexOf(String(axis ?? '').toUpperCase());
  const off = Number(offsetMm), lead = Number(leadMm), tail = Number(tailMm);
  if (k < 0 || ![off, lead, tail].every(Number.isFinite) || off === 0 || lead <= 0 || tail <= 0) {
    return { ok: false, error: 'Need valid axis (X/Y/Z), non-zero offset, and positive lead/tail lengths.' };
  }
  const nA = doc.nodes.find((n) => n.id === seg.startNodeId), nB = doc.nodes.find((n) => n.id === seg.endNodeId);
  if (!nA || !nB) return { ok: false, error: 'Segment endpoints missing.' };
  const a = [nA.x, nA.y, nA.z], b = [nB.x, nB.y, nB.z], L = dist(a, b);
  if (!(L > lead + tail + 1)) return { ok: false, error: `Lead (${lead}) + Tail (${tail}) must be < pipe length (${Math.round(L)} mm).` };

  const u = sub(b, a).map((v) => v / L), world = [0, 0, 0];
  world[k] = 1;
  const proj = world.map((v, i) => v - dot(world, u) * u[i]), pNorm = Math.hypot(...proj);
  if (pNorm < 1e-6) return { ok: false, error: `Axis ${axis} is parallel to ${segmentId}; choose a perpendicular axis.` };
  const dir = proj.map((v) => v / pNorm);

  const p = a.map((v, i) => roundMm(v + u[i] * lead)), q = b.map((v, i) => roundMm(v - u[i] * tail));
  const p2 = p.map((v, i) => roundMm(v + dir[i] * off)), q2 = q.map((v, i) => roundMm(v + dir[i] * off));
  return {
    ok: true,
    segmentId,
    axis: String(axis).toUpperCase(),
    offsetMm: off,
    leadMm: lead,
    tailMm: tail,
    points: [a, p, p2, q2, q, b],
    lines: [[a, p], [p, p2], [p2, q2], [q2, q], [q, b]],
    originalLengthMm: roundMm(L),
    newLengthMm: roundMm(lead + Math.abs(off) * 2 + (L - lead - tail) + tail),
  };
}

/** Commit a validated 5-leg expansion offset preview into 4 elbow nodes + 5 pipe spans. */
export function commitOffsetReroute(doc, preview) {
  if (!preview?.ok || !Array.isArray(preview.points) || preview.points.length !== 6) {
    return { ok: false, error: preview?.error ?? 'Invalid offset reroute preview.' };
  }
  const idx = doc.segments.findIndex((s) => s.id === preview.segmentId);
  if (idx < 0) return { ok: false, error: `Segment ${preview.segmentId} no longer exists.` };
  const seg = doc.segments[idx];
  const base = pushIsoHistory(doc);

  let nextN = doc.nextNodeSeq, nextS = doc.nextSegSeq;
  const cornerNodes = preview.points.slice(1, 5).map((pt) => ({
    id: `N${nextN++}`,
    x: pt[0],
    y: pt[1],
    z: pt[2],
    meta: { derivedFromReroute: seg.id, fittingKind: 'ELBOW' },
  }));
  const chain = [seg.startNodeId, ...cornerNodes.map((n) => n.id), seg.endNodeId];
  const newSegs = chain.slice(0, -1).map((nid, i) => ({
    ...cloneData(seg),
    id: i === 0 ? seg.id : `S${nextS++}`,
    startNodeId: nid,
    endNodeId: chain[i + 1],
    type: 'PIPE',
  }));
  const segments = [...base.segments.map(cloneData)];
  segments.splice(idx, 1, ...newSegs);
  return {
    ok: true,
    doc: {
      ...base,
      nextNodeSeq: nextN,
      nextSegSeq: nextS,
      nodes: [...base.nodes.map(cloneData), ...cornerNodes],
      segments,
      activeNodeId: cornerNodes[1].id,
      selectedSegmentId: newSegs[2].id,
      selectedNodeId: null,
    },
    createdSegmentIds: newSegs.map((s) => s.id),
    cornerNodeIds: cornerNodes.map((n) => n.id),
  };
}
