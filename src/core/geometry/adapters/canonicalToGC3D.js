import { validateCanonicalGeometry } from '../validateCanonicalGeometry.js';
import { getSIFData } from '../../solvers/gc3d/GC3DSIFEngine.js';
import { readFiniteNumber } from '../../solvers/readFiniteNumber.js';

const UNIT_TO_MM = Object.freeze({
  mm: 1,
  millimeter: 1,
  m: 1000,
  meter: 1000,
  in: 25.4,
  inch: 25.4,
  ft: 304.8,
  feet: 304.8,
});

const axisFromDelta = (dx, dy, dz) => {
  const abs = { X: Math.abs(dx), Y: Math.abs(dy), Z: Math.abs(dz) };
  if (abs.Y > abs.X && abs.Y > abs.Z) return 'Y';
  if (abs.Z > abs.X && abs.Z > abs.Y) return 'Z';
  return 'X';
};

/**
 * Convert canonical geometry into analysis nodes in mm and solver sections in inches.
 * Nominal bore is kept as DN. Unassigned section dimensions stay null.
 * @param {import('../geometryTypes.js').CanonicalGeometry} geometry
 * @param {{ params?: Record<string, number>, includeSIF?: boolean, defaultMaterial?: string }} options
 */
export function canonicalToGC3D(geometry, options = {}) {
  const validation = validateCanonicalGeometry(geometry, { requireKnownUnit: true });
  const unit = geometry?.unit || 'unknown';
  const diagnostics = [...(geometry?.diagnostics || []), ...validation.diagnostics];
  const warnings = [];
  const unitKey = String(unit).toLowerCase();
  const factor = Object.hasOwn(UNIT_TO_MM, unitKey) ? UNIT_TO_MM[unitKey] : null;
  const validationOk = validation.ok && factor !== null && geometry?.valid !== false &&
    !diagnostics.some(({ severity }) => ['error', 'fatal'].includes(String(severity).toLowerCase()));

  if (!validationOk) {
    warnings.push('Canonical geometry failed validation before GC3D conversion.');
  }
  if (factor === null && !diagnostics.some(({ code }) => code === 'GEOM_UNIT_UNKNOWN')) {
    diagnostics.push({ severity: 'error', code: 'GEOM_UNIT_UNKNOWN', message: `Cannot import GC3D geometry with unit "${unit}".` });
  }

  const canonicalSegments = validationOk ? geometry.segments || [] : [];
  const canonicalNodes = validationOk ? geometry.nodes || [] : [];
  const connections = new Map();
  for (const { startNodeId, endNodeId } of canonicalSegments) {
    connections.set(startNodeId, (connections.get(startNodeId) || 0) + 1);
    connections.set(endNodeId, (connections.get(endNodeId) || 0) + 1);
  }
  const nodes = {};
  for (const node of canonicalNodes) {
    const count = connections.get(node.id) || 0;
    const restraint = String(node.restraint || '').toLowerCase();
    const roles = node.meta?.sourceRoles || [];
    const supportType = count > 0 && ['anchor', 'guide', 'support'].includes(restraint) ? restraint : '';
    let type = node.meta?.sketcherType || supportType || 'free';
    if (roles.includes('tee-origin')) type = 'tee';
    else if (roles.includes('olet-origin')) type = 'olet';
    else if (count === 2 && roles.includes('centre-point')) type = 'elbow';
    nodes[node.id] = {
      pos: [node.x * factor, node.y * factor, node.z * factor],
      type,
      label: node.id,
      sourceComponentUid: node.sourceComponentUid,
      supportType,
      supportTag: node.meta?.sketcherSupport?.supportTag || node.meta?.supportComponentUids?.[0] || '',
      restraint: structuredClone(node.meta?.sketcherSupport?.restraint || {}),
      meta: structuredClone(node.meta || {}),
    };
  }

  const fittingData = {};
  const segments = canonicalSegments.map((segment) => {
    const [x1, y1, z1] = nodes[segment.startNodeId].pos;
    const [x2, y2, z2] = nodes[segment.endNodeId].pos;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const length_mm = Math.hypot(dx, dy, dz);
    const properties = structuredClone(segment.meta || {});
    const dn_mm = readFiniteNumber(properties.pipe?.dn_mm ?? properties.dn_mm ?? segment.diameter);
    const od_mm = readFiniteNumber(properties.pipe?.od_mm ?? properties.od_mm);
    const thickness = readFiniteNumber(segment.thickness);
    const wall_mm = readFiniteNumber(properties.pipe?.wall_mm ?? properties.wall_mm) ?? (thickness === null ? null : thickness * factor);
    const od_in = od_mm === null ? null : od_mm / 25.4;
    const wt_in = wall_mm === null ? null : wall_mm / 25.4;
    const compType = String(segment.type || 'PIPE').toUpperCase();
    const rawPcfAttributes = properties.rawPcfAttributes;
    const material = rawPcfAttributes ? rawPcfAttributes.MATERIAL || properties.material : segment.material;
    const solverSegment = {
      id: segment.id,
      startNode: segment.startNodeId,
      endNode: segment.endNodeId,
      length_mm,
      length_in: length_mm / 25.4,
      dn_mm,
      od_mm,
      wall_mm,
      od_in,
      wt_in,
      axis: axisFromDelta(dx, dy, dz),
      compType,
      ...(properties.calc3dRigid === true ? { rigid: true } : {}),
      ...(properties.component ? { component: properties.component } : {}),
      ...(properties.masterDbRowId ? { masterDbRowId: properties.masterDbRowId, masterDbVersion: properties.masterDbVersion,
        masterDbProvenance: properties.masterDbProvenance, propertySource: properties.propertySource } : {}),
      material: material || options.defaultMaterial,
      sourceComponentUid: segment.sourceComponentUid,
      pipeSectionSource: od_mm !== null && wall_mm !== null ? 'canonical-section' : 'pcf-section-missing',
      properties,
      rawProperties: properties,
    };
    if (od_in > 2 * wt_in && wt_in > 0) {
      fittingData[segment.id] = getSIFData(compType, od_in, wt_in, true, 'LR');
    }
    return solverSegment;
  });

  return {
    schemaVersion: 'gc3d-input-v1',
    source: geometry?.source || 'canonical',
    unitSystem: 'imperial',
    nodes,
    segments,
    fittingData,
    includeSIF: options.includeSIF ?? true,
    params: options.params || {},
    diagnostics,
    warnings,
    summary: {
      sourceUnit: unit,
      nodeCount: Object.keys(nodes).length,
      segmentCount: segments.length,
      validationOk,
    },
  };
}
