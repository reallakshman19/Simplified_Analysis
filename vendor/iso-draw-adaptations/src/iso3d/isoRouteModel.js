/** Pure immutable 3D piping isometric sketch state & core routing operations. */

export const ISO3D_SKETCH_SCHEMA = 'pipetools-iso3d-sketch/v1';

const AXIS_VECTORS = Object.freeze({
  '+X': [1, 0, 0], '-X': [-1, 0, 0],
  '+Y': [0, 1, 0], '-Y': [0, -1, 0],
  '+Z': [0, 0, 1], '-Z': [0, 0, -1],
});

const cloneData = (v) => structuredClone(v);

export function axisVector(axisCode) {
  return AXIS_VECTORS[String(axisCode ?? '').toUpperCase()] ?? null;
}

export function createEmptyIsoDoc() {
  return {
    schema: ISO3D_SKETCH_SCHEMA,
    unit: 'mm',
    nextNodeSeq: 2,
    nextSegSeq: 1,
    nodes: [{ id: 'N1', x: 0, y: 0, z: 0, meta: {} }],
    segments: [],
    activeNodeId: 'N1',
    selectedNodeId: 'N1',
    selectedSegmentId: null,
    activeDefaults: { diameter: null, thickness: null, schedule: null, catalogRowId: null, material: null, process: {} },
    history: { past: [], future: [] },
  };
}

function snapshotOf(doc) {
  return {
    nextNodeSeq: doc.nextNodeSeq,
    nextSegSeq: doc.nextSegSeq,
    nodes: cloneData(doc.nodes),
    segments: cloneData(doc.segments),
    activeNodeId: doc.activeNodeId,
    selectedNodeId: doc.selectedNodeId,
    selectedSegmentId: doc.selectedSegmentId,
    activeDefaults: cloneData(doc.activeDefaults),
    caseInputs: cloneData(doc.caseInputs ?? null),
    importWarnings: cloneData(doc.importWarnings),
    restraintDecisions: cloneData(doc.restraintDecisions),
    exchangeRestraintIssues: cloneData(doc.exchangeRestraintIssues),
    sourceTopologyBaseline: doc.sourceTopologyBaseline,
    cii14SourceReview: cloneData(doc.cii14SourceReview),
    topologyTolerances: cloneData(doc.topologyTolerances),
    branchReviews: cloneData(doc.branchReviews),
  };
}

export function pushIsoHistory(doc) {
  const past = [...(doc.history?.past ?? []).slice(-39), snapshotOf(doc)];
  return { ...doc, history: { past, future: [] } };
}

export function undoIsoDoc(doc) {
  const past = doc.history?.past ?? [];
  if (!past.length) return doc;
  const prev = past.at(-1);
  const future = [snapshotOf(doc), ...(doc.history?.future ?? []).slice(0, 39)];
  return { ...doc, ...cloneData(prev), history: { past: past.slice(0, -1), future } };
}

export function redoIsoDoc(doc) {
  const future = doc.history?.future ?? [];
  if (!future.length) return doc;
  const next = future[0];
  const past = [...(doc.history?.past ?? []).slice(-39), snapshotOf(doc)];
  return { ...doc, ...cloneData(next), history: { past, future: future.slice(1) } };
}

const INHERITED_META_KEYS = [
  'schedule', 'tOperate', 'tInstall', 'internalMPa', 'externalMPa', 'axialBasis',
  'fluidDensityKgM3', 'insulationMm', 'insulationDensityKgM3', 'corrosionMm',
  'millTolerance', 'densityKgM3', 'allowableMPa', 'qualityFactor',
  'weldStrengthFactor', 'coefficientY', 'source', 'codeEdition', 'sourceLineRef', 'sourceRackLineId', 'lineNo', 'rating',
  'coldAllowableMPa', 'hotAllowableMPa', 'hot2AllowableMPa', 'caseAllowableSource', 'scMaterialId', 'scMaterialBasis',
];

function findUpstreamPipeCatalogId(doc, startNodeId) {
  let curId = startNodeId;
  for (let hop = 0; hop < 4; hop++) {
    const up = doc.segments.find((s) => s.endNodeId === curId);
    if (!up) break;
    if (up.type === 'REDUCER') break;
    if (up.type === 'PIPE') return up.meta?.catalogRowId ?? null;
    curId = up.startNodeId;
  }
  return null;
}

// Snapshot explicit material authority only for an unambiguous authored PIPE continuation.
// A bare project default or material text, arbitrary fitting, or conflicting adjacent
// material has no authority to promote family density screening on a new member.
export function inheritedUserPipeMaterial(doc, nodeId, adjacent, targetType) {
  if (String(targetType).toUpperCase() !== 'PIPE' || adjacent?.type !== 'PIPE' ||
      adjacent.meta?.materialBasis !== 'user' || !String(adjacent.material ?? '').trim()) return {};
  const m = adjacent.meta;
  const identity = s => JSON.stringify([s.material ?? null,s.meta?.materialNumber ?? null,s.meta?.materialCode ?? null]);
  const neighbors = doc.segments.filter(s => s.type === 'PIPE' && (s.startNodeId === nodeId || s.endNodeId === nodeId));
  if (neighbors.some(s => s.meta?.materialBasis !== 'user' || identity(s) !== identity(adjacent))) return {};
  return {
    materialBasis: 'user',
    materialInheritedFromId: m.materialInheritedFromId ?? adjacent.id,
    ...(m.materialNumber != null ? {materialNumber:m.materialNumber} : {}),
    ...(m.materialCode != null ? {materialCode:m.materialCode} : {}),
  };
}

function inheritedSection(doc, fromNodeId, targetType) {
  const incoming = doc.segments.find((s) => s.endNodeId === fromNodeId)
    ?? doc.segments.find((s) => s.startNodeId === fromNodeId);
  const d = doc.activeDefaults ?? {};
  if (!incoming) {
    const pipeMeta = d.diameter && d.thickness ? { od_mm: d.diameter, wall_mm: d.thickness } : null;
    return {
      diameter: d.diameter ?? null,
      thickness: d.thickness ?? null,
      material: d.material ?? null,
      meta: {
        ...(pipeMeta ? { pipe: pipeMeta, od_mm: d.diameter, wall_mm: d.thickness } : {}),
        ...(d.schedule ? { schedule: d.schedule } : {}),
        ...(d.catalogRowId ? { catalogRowId: d.catalogRowId } : {}),
        ...cloneData(d.process ?? {}),
      },
    };
  }
  const m = incoming.meta ?? {};
  const isRed = String(incoming.type ?? '').toUpperCase() === 'REDUCER' && m.outletOdMm > 0;
  const od = isRed ? m.outletOdMm : (m.pipe?.od_mm ?? incoming.diameter ?? null);
  const wall = isRed ? (m.outletWallMm ?? incoming.thickness ?? null) : (m.pipe?.wall_mm ?? incoming.thickness ?? null);
  const inheritedMeta = inheritedUserPipeMaterial(doc, fromNodeId, incoming, targetType);
  for (const k of INHERITED_META_KEYS) {
    if (m[k] !== undefined && m[k] !== null && m[k] !== '') inheritedMeta[k] = m[k];
  }
  if (Number.isFinite(od) && Number.isFinite(wall)) {
    inheritedMeta.pipe = { od_mm: od, wall_mm: wall };
    inheritedMeta.od_mm = od;
    inheritedMeta.wall_mm = wall;
  }
  const upCatId = isRed ? null : (incoming.type === 'PIPE' ? m.catalogRowId : findUpstreamPipeCatalogId(doc, incoming.startNodeId));
  if (upCatId) inheritedMeta.catalogRowId = upCatId;
  return { diameter: od, thickness: wall, material: incoming.material ?? d.material ?? null, meta: inheritedMeta };
}

/** Route a new leg from fromNodeId along a snapped 3D axis or to an existing target node. */
export function extricateRouteFromNode(doc, { fromNodeId, axis, lengthMm, type = 'PIPE', connectToNodeId = null } = {}) {
  const srcId = fromNodeId ?? doc.activeNodeId;
  const startNode = doc.nodes.find((n) => n.id === srcId);
  if (!startNode) throw Error(`Start node unavailable: ${srcId}`);

  let endNode;
  const nodes = doc.nodes.map((n) => cloneData(n));
  let nextNodeSeq = doc.nextNodeSeq;

  if (connectToNodeId) {
    endNode = nodes.find((n) => n.id === connectToNodeId);
    if (!endNode || endNode.id === startNode.id) throw Error('Invalid target node for route connection.');
    if (!(Math.hypot(endNode.x - startNode.x, endNode.y - startNode.y, endNode.z - startNode.z) > 1e-3)) {
      throw Error('Zero-length route rejected.');
    }
  } else {
    const dir = axisVector(axis);
    if (!dir) throw Error(`Invalid 3D axis: ${axis}`);
    if (typeof lengthMm !== 'number' || !Number.isFinite(lengthMm) || lengthMm <= 0) {
      throw Error('Positive finite route length (mm) required.');
    }
    endNode = {
      id: `N${nextNodeSeq}`,
      x: Math.round((startNode.x + dir[0] * lengthMm) * 1000) / 1000,
      y: Math.round((startNode.y + dir[1] * lengthMm) * 1000) / 1000,
      z: Math.round((startNode.z + dir[2] * lengthMm) * 1000) / 1000,
      meta: {},
    };
    nextNodeSeq += 1;
    nodes.push(endNode);
  }

  const nextDoc = pushIsoHistory(doc);
  const inherited = inheritedSection(doc, srcId, type);
  const seg = {
    id: `S${doc.nextSegSeq}`,
    startNodeId: startNode.id,
    endNodeId: endNode.id,
    type: String(type || 'PIPE').toUpperCase(),
    diameter: inherited.diameter,
    thickness: inherited.thickness,
    material: inherited.material,
    meta: inherited.meta,
  };
  return {
    ...nextDoc,
    nextNodeSeq,
    nextSegSeq: doc.nextSegSeq + 1,
    nodes,
    segments: [...doc.segments.map((s) => cloneData(s)), seg],
    activeNodeId: endNode.id,
    selectedNodeId: null,
    selectedSegmentId: seg.id,
  };
}

export { splitSegmentAtFraction, insertInlineComponent, deleteSelection } from './isoRouteEdits.js';
