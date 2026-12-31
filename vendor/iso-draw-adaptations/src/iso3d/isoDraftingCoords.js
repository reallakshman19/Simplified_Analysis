/** Working-plane snapping, typed XYZ parsing, and direct coordinate routing. */

import { pushIsoHistory, inheritedUserPipeMaterial } from './isoRouteModel.js';

const roundMm = (v) => Math.round(v * 1000) / 1000;
const cloneData = (v) => structuredClone(v);

/** Parse whitespace/comma/semicolon separated X Y Z coordinates in mm. */
export function parseTypedXYZ(text) {
  const parts = String(text ?? '').trim().split(/[\s,;]+/);
  if (parts.length !== 3 || parts.some((p) => p === '' || !Number.isFinite(Number(p)))) return null;
  return parts.map(Number);
}

/** Constrain a 3D point onto the active working plane (XY/XZ/YZ) or leave free in 3D. */
export function resolveWorkingPlanePoint(pos, { plane = '3D', elevationMm = 0, gridMm = 0 } = {}) {
  if (!Array.isArray(pos) || pos.length !== 3 || !pos.every(Number.isFinite)) return null;
  if (!Number.isFinite(elevationMm)) return null;
  const snap = (v) => (gridMm > 0 ? Math.round(v / gridMm) * gridMm : roundMm(v));
  const out = pos.map(snap);
  const p = String(plane ?? '3D').toUpperCase();
  if (p === 'XY') out[2] = roundMm(elevationMm);
  else if (p === 'XZ') out[1] = roundMm(elevationMm);
  else if (p === 'YZ') out[0] = roundMm(elevationMm);
  else if (p !== '3D') return null;
  return out;
}

/** Copy section & process defaults from incoming/adjacent segment onto a new leg. */
function copySectionFromNode(doc, nodeId, targetType) {
  const adj = doc.segments.find((s) => s.endNodeId === nodeId) ?? doc.segments.find((s) => s.startNodeId === nodeId);
  const d = doc.activeDefaults ?? {};
  if (!adj) {
    return {
      diameter: d.diameter ?? null,
      thickness: d.thickness ?? null,
      material: d.material ?? null,
      meta: cloneData(d.process ?? {}),
    };
  }
  const m = adj.meta ?? {};
  const isRed = String(adj.type ?? '').toUpperCase() === 'REDUCER' && m.outletOdMm > 0;
  const od = isRed ? m.outletOdMm : (m.pipe?.od_mm ?? adj.diameter ?? null);
  const wall = isRed ? (m.outletWallMm ?? adj.thickness ?? null) : (m.pipe?.wall_mm ?? adj.thickness ?? null);
  const meta = inheritedUserPipeMaterial(doc, nodeId, adj, targetType);
  for (const k of ['schedule', 'tOperate', 'tInstall', 'internalMPa', 'externalMPa', 'axialBasis', 'fluidDensityKgM3', 'insulationMm', 'corrosionMm', 'millTolerance', 'allowableMPa', 'lineNo', 'rating', 'sourceLineRef', 'sourceRackLineId']) {
    if (m[k] !== undefined && m[k] !== null && m[k] !== '') meta[k] = m[k];
  }
  if (Number.isFinite(od) && Number.isFinite(wall)) {
    meta.pipe = { od_mm: od, wall_mm: wall };
    meta.od_mm = od;
    meta.wall_mm = wall;
  }
  return { diameter: od, thickness: wall, material: adj.material ?? d.material ?? null, meta };
}

/** Route a pipe leg directly from active/fromNodeId to an explicit 3D coordinate. */
export function extricateRouteToPoint(doc, targetPos, { fromNodeId = null, type = 'PIPE', plane = '3D', elevationMm = 0 } = {}) {
  const srcId = fromNodeId ?? doc.activeNodeId;
  const start = doc.nodes.find((n) => n.id === srcId);
  if (!start) throw Error(`Start node unavailable: ${srcId}`);
  const endPos = resolveWorkingPlanePoint(targetPos, { plane, elevationMm });
  if (!endPos) throw Error('Invalid XYZ coordinates or working plane.');
  const dist = Math.hypot(endPos[0] - start.x, endPos[1] - start.y, endPos[2] - start.z);
  if (!(dist > 1e-3)) throw Error('Zero-length coordinate route rejected.');

  const base = pushIsoHistory(doc);
  const endNode = { id: `N${doc.nextNodeSeq}`, x: endPos[0], y: endPos[1], z: endPos[2], meta: {} };
  const inherited = copySectionFromNode(doc, srcId, type);
  const seg = {
    id: `S${doc.nextSegSeq}`,
    startNodeId: srcId,
    endNodeId: endNode.id,
    type: String(type || 'PIPE').toUpperCase(),
    diameter: inherited.diameter,
    thickness: inherited.thickness,
    material: inherited.material,
    meta: inherited.meta,
  };
  return {
    ...base,
    nextNodeSeq: doc.nextNodeSeq + 1,
    nextSegSeq: doc.nextSegSeq + 1,
    nodes: [...base.nodes.map(cloneData), endNode],
    segments: [...base.segments.map(cloneData), seg],
    activeNodeId: endNode.id,
    selectedNodeId: null,
    selectedSegmentId: seg.id,
  };
}
