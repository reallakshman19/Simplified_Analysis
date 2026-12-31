/** Segment splitting, inline fitting/valve splicing, and deletion edits for 3D Iso sketch. */

import { pushIsoHistory } from './isoRouteModel.js';
import { collectRigidClosure, resizeIsoSegment } from './isoGeometryActions.js';

const cloneData = (v) => structuredClone(v);

/** Split an existing segment at fraction t in (0.02, 0.98), preserving specs/process on both parts. */
export function splitSegmentAtFraction(doc, segmentId, fraction = 0.5, {virtualStation=false}={}) {
  const t = Number(fraction);
  if (!Number.isFinite(t) || t <= 0.02 || t >= 0.98) throw Error('Split fraction must stay within (0.02, 0.98).');
  const idx = doc.segments.findIndex((s) => s.id === segmentId);
  if (idx < 0) throw Error(`Unknown segment: ${segmentId}`);
  const seg = doc.segments[idx];
  const a = doc.nodes.find((n) => n.id === seg.startNodeId);
  const b = doc.nodes.find((n) => n.id === seg.endNodeId);
  if (!a || !b) throw Error('Segment endpoint missing.');

  const base = pushIsoHistory(doc);
  const splitNode = {
    id: `N${doc.nextNodeSeq}`,
    x: Math.round((a.x + (b.x - a.x) * t) * 1000) / 1000,
    y: Math.round((a.y + (b.y - a.y) * t) * 1000) / 1000,
    z: Math.round((a.z + (b.z - a.z) * t) * 1000) / 1000,
    meta: virtualStation ? {isoVirtualStation:{segmentId}} : {},
  };
  const first = { ...cloneData(seg), endNodeId: splitNode.id };
  const second = { ...cloneData(seg), id: `S${doc.nextSegSeq}`, startNodeId: splitNode.id, endNodeId: b.id };
  const segments = base.segments.map((s) => cloneData(s));
  segments.splice(idx, 1, first, second);

  return {
    doc: {
      ...base,
      nextNodeSeq: doc.nextNodeSeq + 1,
      nextSegSeq: doc.nextSegSeq + 1,
      nodes: [...base.nodes.map((n) => cloneData(n)), splitNode],
      segments,
      activeNodeId: splitNode.id,
      selectedNodeId: splitNode.id,
      selectedSegmentId: first.id,
    },
    splitNodeId: splitNode.id,
    createdSegmentId: second.id,
  };
}

export const ISO_INLINE_COMPONENTS = Object.freeze(['VALVE', 'FLANGE', 'REDUCER', 'RIGID']);

export function isoStraightSpan(doc, segmentId) {
  const seg = doc.segments.find(s => s.id === segmentId);
  const a = doc.nodes.find(n => n.id === seg?.startNodeId), b = doc.nodes.find(n => n.id === seg?.endNodeId);
  const lengthMm = a && b ? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) : 0;
  return lengthMm > 1e-3 ? { seg, a, b, lengthMm } : null;
}

export function isoComponentSection(seg, type) {
  const meta = { ...seg.meta };
  for (const key of ['catalogRowId','catalogFittingBasis','subtype','endType','facing','nps','massKg','weightKg','massKgPerM',
    'massSource','massBasis','faceToFaceMm','flangeOdMm','outletOdMm','outletWallMm','component','terminalKind','rigid','customRigidName']) delete meta[key];
  if (meta.sectionBasis === 'catalogue') meta.sectionBasis = 'inherited';
  return { ...seg, type, meta };
}

function resizeForComponent(doc, span, lengthMm, fixedEnd) {
  if (Math.abs(span.lengthMm - lengthMm) <= 0.0005) return { doc, shiftedNodes: 0 };
  const { seg, a, b } = span;
  const moving = fixedEnd === 'end' ? a.id : b.id, fixed = moving === a.id ? b.id : a.id;
  const closure = collectRigidClosure(doc, moving, { includeConnectedPipeTree: true, excludeSegmentId: seg.id });
  if (closure.has(fixed)) throw Error('Cannot change the span length inside a closed loop. Snap within the existing span.');
  const support = doc.nodes.find(n => closure.has(n.id) && (n.id === 'N1' || (n.restraint && n.restraint !== 'FREE')
    || n.meta?.isoSupport?.preset && n.meta.isoSupport.preset !== 'FREE' || Object.keys(n.meta?.springs ?? {}).length
    || n.meta?.unresolvedSourceSpring || n.meta?.contacts?.length));
  if (support) throw Error(`Resizing would move supported or fixed node ${support.id}. Choose another fixed end or snap within the span.`);
  const pipeDoc = { ...doc, segments: doc.segments.map(s => s === seg ? isoComponentSection(s, 'PIPE') : s) };
  const resized = resizeIsoSegment(pipeDoc, seg.id, { lengthMm, fixedEnd });
  if (!resized.ok) throw Error(resized.error);
  return resized;
}

/** Place a component at exact stations on a straight route, with a single undo snapshot. */
export function insertInlineComponent(doc, segmentId, { type = 'VALVE', lengthMm = null, fraction = 0.5, snap, fixedEnd = 'start' } = {}) {
  const span = isoStraightSpan(doc, segmentId);
  if (!span) throw Error(`Segment ${segmentId} has no valid span.`);
  const { seg, a, b, lengthMm: spanMm } = span;
  const kind = String(type).toUpperCase();
  if (!ISO_INLINE_COMPONENTS.includes(kind) || (seg.type !== 'PIPE' && seg.type !== kind) || seg.meta?.arc || seg.meta?.terminalKind || seg.type==='PIPE' && seg.meta?.rigid) {
    throw Error('Inline placement requires a straight pipe or matching inline component. Select a node for a corner or branch fitting.');
  }
  const length = lengthMm == null ? spanMm : Number(lengthMm), remaining = spanMm - length;
  if (!Number.isFinite(length) || length <= 1e-3) throw Error('Enter a positive component length in mm.');
  const placement = snap ?? (lengthMm == null ? 'replace' : 'fraction');
  if (!['start', 'centre', 'end', 'replace', 'fraction'].includes(placement)) throw Error('Choose a valid snap position.');
  if (placement !== 'replace' && remaining < -0.0005) throw Error(`Component is longer than the ${Math.round(spanMm * 1000) / 1000} mm span.`);
  const base = pushIsoHistory(doc);
  if (placement === 'replace' || Math.abs(remaining) <= 0.0005) {
    const resized = resizeForComponent(doc, span, length, fixedEnd);
    const component = seg.type === kind ? { ...seg } : isoComponentSection(seg, kind);
    const next = { ...resized.doc, history: base.history, segments: resized.doc.segments.map(s => s.id === segmentId ? component : s), selectedSegmentId: segmentId, selectedNodeId: null };
    return { doc: next, componentSegmentId: segmentId, beforeMm: 0, afterMm: 0, shiftedNodes: resized.shiftedNodes };
  }
  if (seg.type !== 'PIPE' && seg.meta?.faceToFaceMm > 0) throw Error('This catalogued fitting already has a fixed length. Use Resize & replace for a different catalogued fitting.');
  const beforeMm = placement === 'start' ? 0 : placement === 'end' ? remaining : placement === 'centre' ? remaining / 2 : spanMm * fraction - length / 2;
  const afterMm = remaining - beforeMm;
  if (!Number.isFinite(beforeMm) || beforeMm < 0 || afterMm < 0) throw Error('Component does not fit at the requested station.');
  let nextNodeSeq = doc.nextNodeSeq, nextSegSeq = doc.nextSegSeq;
  const nodes = [...doc.nodes], axis = [b.x - a.x, b.y - a.y, b.z - a.z];
  const at = offset => {
    const [x, y, z] = [a.x, a.y, a.z].map((v, i) => v + axis[i] * offset / spanMm);
    const id = `N${nextNodeSeq++}`;
    nodes.push({ id, x, y, z, meta: {} });
    return id;
  };
  const from = beforeMm > 0 ? at(beforeMm) : a.id, to = afterMm > 0 ? at(beforeMm + length) : b.id;
  const pieces = [], pipe = seg.type === 'PIPE' ? seg : isoComponentSection(seg, 'PIPE');
  const add = (template, startNodeId, endNodeId) => {
    const id = pieces.length ? `S${nextSegSeq++}` : seg.id;
    pieces.push({ ...cloneData(template), id, startNodeId, endNodeId });
    return id;
  };
  if (from !== a.id) add(pipe, a.id, from);
  const componentSegmentId = add(isoComponentSection(seg, kind), from, to);
  if (to !== b.id) add(pipe, to, b.id);
  const segments = doc.segments.flatMap(s => s.id === segmentId ? pieces : [s]);
  return { doc: { ...base, nodes, segments, nextNodeSeq, nextSegSeq, selectedSegmentId: componentSegmentId, selectedNodeId: null }, componentSegmentId, beforeMm, afterMm, shiftedNodes: 0 };
}

/** Delete currently selected segment safely while keeping origin N1 intact. */
export function deleteSelection(doc) {
  if (!doc.selectedSegmentId) return doc;
  const base = pushIsoHistory(doc);
  const segments = base.segments.filter((s) => s.id !== doc.selectedSegmentId);
  const connected = new Set(segments.flatMap((s) => [s.startNodeId, s.endNodeId]));
  const nodes = base.nodes.filter((n) => n.id === 'N1' || connected.has(n.id));
  const active = nodes.some((n) => n.id === doc.activeNodeId) ? doc.activeNodeId : nodes.at(-1)?.id ?? 'N1';
  return { ...base, nodes, segments, activeNodeId: active, selectedSegmentId: null, selectedNodeId: active };
}
