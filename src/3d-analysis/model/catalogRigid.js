import catalogManifest from '../../vendors/loadcalc-master-data/VENDOR-MANIFEST.json' with { type: 'json' };
import { inlineCatalogRows, segmentDn } from '../solvers/weightDefaults.js';
import { sharedElbowPlan } from '../view/elbowGeometry.js';
import { add, dot, finitePoint, mul, norm, odMm, sub } from '../view/vectorMath.js';

const PIPE_TYPES = new Set(['PIPE', 'ELBOW', 'BEND', 'FITTING_LEG']);
const STUB_MM = 1;
const CATALOG_SOURCE = 'LOADCALC component-weight master';

export function acceptsCatalogRigid(member) {
  return member && !member.rigid && !member.arc && PIPE_TYPES.has(String(member.compType ?? member.type ?? 'PIPE').toUpperCase());
}

export function catalogForMember(member) {
  const givenFace = String(member?.lineClass?.faceType || member?.faceType || '').toUpperCase();
  const face = /RTJ|RING/.test(givenFace) ? 'RTJ' : 'RF';
  const dn = member ? segmentDn({ pipe: { ...member, ...member.pipe, od_mm: member.pipe?.od_mm ?? odMm(member) } }) : null;
  return { dn, face, rows: acceptsCatalogRigid(member) ? inlineCatalogRows(dn, face) : [] };
}

export function catalogPlacement(state, member, point, row) {
  if (!acceptsCatalogRigid(member)) return { error: 'Select a straight, flexible pipe span.' };
  const start = state.nodes[member.startNode]?.pos, end = state.nodes[member.endNode]?.pos;
  if (!finitePoint(start) || !finitePoint(end) || !finitePoint(point)) return { error: 'The selected pipe location is unavailable.' };
  const axis = sub(end, start), length = norm(axis), half = row.length_mm / 2;
  const trim = sharedElbowPlan(state).trims[member.id];
  const low = (trim?.start_mm ?? 0) + STUB_MM + half;
  const high = length - (trim?.end_mm ?? 0) - STUB_MM - half;
  if (!(high > low)) return { error: `${row.name} needs ${row.length_mm} mm of straight pipe plus end clearance.` };
  const direction = mul(axis, 1 / length);
  const requested = dot(sub(point, start), direction);
  const center = Math.max(low, Math.min(high, requested));
  const startDistance = center - half, endDistance = center + half;
  return { start: add(start, mul(direction, startDistance)), end: add(start, mul(direction, endDistance)),
    center, requested, startDistance, endDistance, length, moved: Math.abs(center - requested) > 0.01 };
}

export function insertCatalogRigid(state, id, point, rowId) {
  const target = state.segments.find(member => member.id === id);
  const { dn, rows } = catalogForMember(target);
  const row = rows.find(item => item.id === rowId);
  if (!row) return { error: 'No matching catalog part is available for the selected pipe.' };
  const placement = catalogPlacement(state, target, point, row);
  if (placement.error) return placement;
  const { startDistance, endDistance, length } = placement;
  const suffix = (taken, name) => {
    if (!taken.has(name)) return name;
    let i = 2;
    while (taken.has(`${name}-${i}`)) i += 1;
    return `${name}-${i}`;
  };
  const nodeIds = new Set(Object.keys(state.nodes)), segmentIds = new Set(state.segments.map(member => member.id));
  const inlet = suffix(nodeIds, `${id}~inlet`), outlet = suffix(nodeIds, `${id}~outlet`);
  const rigidId = suffix(segmentIds, `${id}~rigid`), tailId = suffix(segmentIds, `${id}~pipe`);
  const size = length_mm => ({ length_mm, length_in: length_mm / 25.4 });
  const { component: _component, componentWeight_kg: _weight, componentLength_mm: _length, ...pipe } = target;
  const upstream = { ...target, endNode: inlet, ...size(startDistance), splitParentSegmentId: id, splitRole: 'upstream-pipe' };
  const downstream = { ...pipe, id: tailId, startNode: outlet, ...size(length - endDistance),
    component: { componentWeight_kg: 0 }, splitParentSegmentId: id, splitRole: 'downstream-pipe' };
  const rigid = {
    ...pipe, id: rigidId, startNode: inlet, endNode: outlet, type: row.type, compType: row.type, rigid: true, ...size(row.length_mm),
    dn_mm: dn, ratingClass: row.rating, lineClass: { ...target.lineClass, ratingClass: row.rating, faceType: row.face },
    component: { componentWeight_kg: row.weight_kg, componentLength_mm: row.length_mm, weightIncludesBody: true },
    componentWeight_kg: row.weight_kg, componentLength_mm: row.length_mm,
    propertySource: CATALOG_SOURCE, masterDbVersion: catalogManifest.upstreamCommit, masterDbRowId: row.id,
    masterDbProvenance: { rowId: row.id, displayName: row.name, source: CATALOG_SOURCE, sourceRevision: catalogManifest.upstreamCommit },
    splitParentSegmentId: id, splitRole: 'component', componentStartDistance_mm: startDistance, componentEndDistance_mm: endDistance,
    requestedPlacementRatio: placement.requested / length, actualPlacementRatio: placement.center / length, placementWasClamped: placement.moved,
  };
  const connections = state.equipmentConfig.connections.map(connection =>
    connection.memberId === id && connection.end === 'END' ? { ...connection, memberId: tailId } : connection);
  return { rigidId, patch: {
    nodes: { ...state.nodes, [inlet]: { pos: placement.start, type: 'free' }, [outlet]: { pos: placement.end, type: 'free' } },
    segments: state.segments.flatMap(member => member === target ? [upstream, rigid, downstream] : [member]),
    fittingData: { ...state.fittingData, ...(state.fittingData[id] ? { [tailId]: state.fittingData[id] } : {}) },
    equipmentConfig: { ...state.equipmentConfig, connections },
  } };
}
