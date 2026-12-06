import { DEFAULT_GEOMETRY_UNIT, CANONICAL_GEOMETRY_SCHEMA_VERSION } from '../geometryTypes.js';
import { validateCanonicalGeometry } from '../validateCanonicalGeometry.js';
import { readFiniteNumber } from '../../solvers/readFiniteNumber.js';

const normalizePoint = (point) => {
  if (!point || typeof point !== 'object') return null;
  const x = readFiniteNumber(point.x);
  const y = readFiniteNumber(point.y);
  const z = readFiniteNumber(point.z);
  if (x === null || y === null || z === null) return null;
  const bore = readFiniteNumber(point.bore);
  return bore === null ? { x, y, z } : { x, y, z, bore };
};

const pointDistance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);

const makePointKey = (point, tolerance) => [
  Math.round(point.x / tolerance),
  Math.round(point.y / tolerance),
  Math.round(point.z / tolerance),
].join('|');

const inferRestraint = (component) => {
  const type = String(component?.type || '').toUpperCase();
  const skey = String(component?.attributes?.SKEY || component?.attributes?.['SUPPORT-SKEY'] || '').toUpperCase();
  const item = String(component?.attributes?.['ITEM-CODE'] || component?.attributes?.MATERIAL || '').toUpperCase();

  if (type.includes('ANCHOR') || skey.includes('ANCH') || item.includes('ANCHOR')) return 'ANCHOR';
  if (skey.includes('GUID') || item.includes('GUIDE')) return 'GUIDE';
  if (type === 'SUPPORT') return 'SUPPORT';
  return 'FREE';
};

const componentUid = (component, index) => component?.id || component?.uid || `pcf-component-${index + 1}`;

const collectGeometryPoints = (component) => {
  const points = Array.isArray(component?.points) ? component.points.map(normalizePoint).filter(Boolean) : [];
  const centrePoint = normalizePoint(component?.centrePoint);
  const branch1Point = normalizePoint(component?.branch1Point);
  const branch2Point = normalizePoint(component?.branch2Point);
  const branch3Point = normalizePoint(component?.branch3Point);
  const coOrds = normalizePoint(component?.coOrds || component?.coords);

  return { points, centrePoint, branch1Point, branch2Point, branch3Point, coOrds };
};

/**
 * Convert parsed PCF geometry, keeping fitting junctions and support identities.
 * @param {Array<Record<string, unknown>>} components
 * @param {{ source?: string, unit?: string, tolerance?: number }} options
 * @returns {import('../geometryTypes.js').CanonicalGeometry}
 */
export function pcfToCanonicalGeometry(components, options = {}) {
  const source = options.source || 'pcf';
  const unit = options.unit || DEFAULT_GEOMETRY_UNIT;
  const tolerance = options.tolerance ?? 0.001;
  const diagnostics = [];
  const nodes = [];
  const segments = [];
  const nodeByKey = new Map();
  const supportPoints = [];

  const addDiagnostic = (severity, code, message, data = {}) => {
    diagnostics.push({ severity, code, message, data });
  };

  const addNode = (point, component, index, role) => {
    const normalized = normalizePoint(point);
    if (!normalized) {
      addDiagnostic('warn', 'PCF_POINT_INVALID', 'Skipped invalid PCF coordinate while building canonical geometry.', { componentId: componentUid(component, index), role, point });
      return null;
    }

    const key = makePointKey(normalized, tolerance);
    const existing = nodeByKey.get(key);
    if (existing) {
      const restraint = inferRestraint(component);
      if (existing.restraint === 'FREE' || restraint === 'ANCHOR' ||
          (existing.restraint === 'SUPPORT' && restraint === 'GUIDE')) {
        existing.restraint = restraint;
      }
      existing.meta = {
        ...(existing.meta || {}),
        sourceRoles: [...(existing.meta?.sourceRoles || []), role],
      };
      return existing;
    }

    const id = `N${nodes.length + 1}`;
    const node = {
      id,
      x: normalized.x,
      y: normalized.y,
      z: normalized.z,
      sourceComponentUid: componentUid(component, index),
      restraint: inferRestraint(component),
      meta: {
        bore: normalized.bore,
        sourceType: component?.type || 'UNKNOWN',
        sourceRoles: [role],
      },
    };
    nodes.push(node);
    nodeByKey.set(key, node);
    return node;
  };

  const addSegment = (startPoint, endPoint, component, index, meta = {}) => {
    const startNode = addNode(startPoint, component, index, meta.startRole || 'start');
    const endNode = addNode(endPoint, component, index, meta.endRole || 'end');
    if (!startNode || !endNode) return null;

    const start = normalizePoint(startPoint);
    const end = normalizePoint(endPoint);
    const length = pointDistance(start, end);
    const type = String(component?.type || 'UNKNOWN').toUpperCase();
    const sourceComponentUid = componentUid(component, index);
    const nominalBore = Object.hasOwn(meta, 'nominalBore')
      ? meta.nominalBore : (component?.bore || start.bore || end.bore);
    const segment = {
      id: `S${segments.length + 1}`,
      startNodeId: startNode.id,
      endNodeId: endNode.id,
      type,
      sourceComponentUid,
      length,
      diameter: readFiniteNumber(nominalBore) || undefined,
      thickness: readFiniteNumber(component?.canonicalMeta?.wall_mm ?? component?.properties?.wall_mm) ?? undefined,
      material: component?.canonicalMeta?.material || component?.attributes?.MATERIAL || component?.attributes?.['ITEM-CODE'] || component?.attributes?.['COMPONENT-ATTRIBUTE3'],
      meta: {
        ...structuredClone(component?.properties || {}),
        ...structuredClone(component?.canonicalMeta || {}),
        rawPcfAttributes: structuredClone(component?.attributes || {}),
        sourceType: type,
        sourceIndex: index,
        ...meta,
      },
    };
    segments.push(segment);
    return segment;
  };

  if (!Array.isArray(components) || components.length === 0) {
    addDiagnostic('warn', 'PCF_COMPONENTS_EMPTY', 'No PCF components supplied for canonical geometry conversion.');
  }

  (components || []).forEach((component, index) => {
    const type = String(component?.type || 'UNKNOWN').toUpperCase();
    const uid = componentUid(component, index);
    const { points, centrePoint, branch1Point, branch2Point, branch3Point, coOrds } = collectGeometryPoints(component);

    if (type === 'SUPPORT') {
      const supportPoint = coOrds || points[0] || centrePoint;
      if (supportPoint) {
        const node = addNode(supportPoint, component, index, 'support');
        if (node) {
          node.meta.supportComponentUids = [...(node.meta.supportComponentUids || []), uid];
          supportPoints.push({ nodeId: node.id, sourceComponentUid: uid });
        }
      } else {
        addDiagnostic('error', 'PCF_SUPPORT_NO_COORDS', 'PCF support has no usable coordinate. Correct its position or select a route that excludes the support.', { componentId: uid });
      }
      return;
    }

    if ((type === 'ELBOW' || type === 'BEND') && points.length >= 2 && centrePoint) {
      addSegment(points[0], centrePoint, component, index, { segmentRole: 'fitting-leg', parentType: type, startRole: 'end-point-1', endRole: 'centre-point' });
      addSegment(centrePoint, points[1], component, index, { segmentRole: 'fitting-leg', parentType: type, startRole: 'centre-point', endRole: 'end-point-2' });
      return;
    }

    if (type === 'TEE') {
      const branchPoints = [branch1Point, branch2Point, branch3Point];
      if (centrePoint) {
        addNode(centrePoint, component, index, 'tee-origin');
        if (points[0] && pointDistance(points[0], centrePoint) > tolerance) {
          addSegment(points[0], centrePoint, component, index, { segmentRole: 'tee-run', startRole: 'run-start', endRole: 'tee-origin', nominalBore: points[0].bore });
        }
        if (points[1] && pointDistance(centrePoint, points[1]) > tolerance) {
          addSegment(centrePoint, points[1], component, index, { segmentRole: 'tee-run', startRole: 'tee-origin', endRole: 'run-end', nominalBore: points[1].bore });
        }
        branchPoints.forEach((branchPoint, branchIndex) => {
          if (branchPoint && pointDistance(centrePoint, branchPoint) > tolerance) {
            const branchRole = `branch-${branchIndex + 1}`;
            addSegment(centrePoint, branchPoint, component, index, { segmentRole: `tee-${branchRole}`, startRole: 'tee-origin', endRole: branchRole, nominalBore: branchPoint.bore });
          }
        });
      } else if (points.length >= 2) {
        addSegment(points[0], points[1], component, index, { segmentRole: 'tee-run', startRole: 'run-start', endRole: 'run-end' });
      }
      const ports = [...points.slice(0, 2), ...branchPoints.filter(Boolean)];
      if (!centrePoint || points.length !== 2 || !branchPoints.some(Boolean) ||
          ports.some((point) => makePointKey(point, tolerance) === makePointKey(centrePoint, tolerance)) ||
          new Set(ports.map((point) => makePointKey(point, tolerance))).size !== ports.length) {
        addDiagnostic('error', 'PCF_TEE_INCOMPLETE', 'TEE requires a centre point, two run end points, and distinct branch points for connected geometry.', { componentId: uid });
      }
      return;
    }

    if (type === 'OLET' && (centrePoint || coOrds || points[0]) && branch1Point) {
      const origin = centrePoint || coOrds || points[0];
      if (pointDistance(origin, branch1Point) > tolerance) {
        addSegment(origin, branch1Point, component, index, { segmentRole: 'olet-branch-1', startRole: 'olet-origin', endRole: 'branch-1', nominalBore: branch1Point.bore });
        if (points.length < 2) return;
      }
    }

    if (points.length >= 2) {
      for (let pointIndex = 0; pointIndex < points.length - 1; pointIndex += 1) {
        addSegment(points[pointIndex], points[pointIndex + 1], component, index, { segmentRole: points.length > 2 ? 'multi-point-chain' : 'component-run', startRole: `point-${pointIndex + 1}`, endRole: `point-${pointIndex + 2}` });
      }
      return;
    }

    if (points.length === 1 || centrePoint || coOrds) {
      addNode(points[0] || centrePoint || coOrds, component, index, type === 'OLET' ? 'olet-origin' : 'single-point-component');
      if (type === 'OLET') {
        addDiagnostic('warn', 'PCF_OLET_INCOMPLETE', 'OLET has no distinct branch ports and was retained as a node.', { componentId: uid });
      } else {
        addDiagnostic('info', 'PCF_SINGLE_POINT_COMPONENT', 'Component contributed a node but no segment.', { componentId: uid, type });
      }
      return;
    }

    if (type === 'OLET') {
      addDiagnostic('error', 'PCF_OLET_INCOMPLETE', 'OLET has no usable junction or branch geometry.', { componentId: uid });
    } else {
      addDiagnostic('warn', 'PCF_COMPONENT_NO_GEOMETRY', 'Component has no usable geometry points.', { componentId: uid, type });
    }
  });

  const connectedNodeIds = new Set(segments.flatMap(({ startNodeId, endNodeId }) => [startNodeId, endNodeId]));
  for (const { nodeId, sourceComponentUid } of supportPoints) {
    if (!connectedNodeIds.has(nodeId)) {
      addDiagnostic('error', 'PCF_SUPPORT_UNATTACHED', 'PCF support does not coincide with a component endpoint or fitting junction. Correct the support position or select a route that excludes the support.', { componentId: sourceComponentUid, nodeId });
    }
  }

  const geometry = {
    schemaVersion: CANONICAL_GEOMETRY_SCHEMA_VERSION,
    nodes,
    segments,
    source,
    unit,
    diagnostics,
    summary: {
      componentCount: Array.isArray(components) ? components.length : 0,
      nodeCount: nodes.length,
      segmentCount: segments.length,
      supportPointCount: supportPoints.length,
      tolerance,
    },
  };

  const validation = validateCanonicalGeometry(geometry, { tolerance, requireKnownUnit: false });
  geometry.diagnostics = [...diagnostics, ...validation.diagnostics];
  geometry.summary = {
    ...geometry.summary,
    ...validation.summary,
    errorCount: geometry.diagnostics.filter(({ severity }) => severity === 'error').length,
    warningCount: geometry.diagnostics.filter(({ severity }) => severity === 'warn').length,
    supportPointCount: supportPoints.length,
    tolerance,
  };
  geometry.valid = geometry.summary.errorCount === 0;

  return geometry;
}

export const buildCanonicalGeometryFromPcf = pcfToCanonicalGeometry;
