import { readFiniteNumber } from '../../core/solvers/readFiniteNumber.js';

const LENGTH_UNITS = new Set(['in', 'inch', 'inches']);
const FORCE_UNITS = new Set(['lb', 'lbf']);
const unitKey = (unit) => typeof unit === 'string' ? unit.trim().toLowerCase() : '';

/** Validate input to the imperial span solver and derive length and section properties. */
export function normalizeInput(geometry) {
  const { project, units, nodes = [], segments = [], materials = [], loads = [] } = geometry ?? {};
  const diagnostics = [];
  const warnings = [];

  if (!units) {
    diagnostics.push({ severity: "ERROR", message: "Canonical geometry must define units." });
  } else if (!LENGTH_UNITS.has(unitKey(units.length)) || (units.force !== undefined && !FORCE_UNITS.has(unitKey(units.force)))) {
    diagnostics.push({ severity: 'ERROR', code: '2D_UNSUPPORTED_UNITS', message: 'The 2D span solver requires inch geometry and pound-force loads.' });
  }
  if (![nodes, segments, materials].every(Array.isArray)) {
    diagnostics.push({ severity: 'ERROR', code: '2D_INVALID_GEOMETRY', message: 'Geometry nodes, segments and materials must be arrays.' });
    return { normalizedGeometry: { units, project, segments: [], loads }, diagnostics, warnings };
  }

  // Find primary material or default
  const primaryMaterial = materials[0] || { id: "default", name: "Generic Steel", E: 29000000, density: 0.283 };
  if (materials.length === 0) {
    warnings.push({ code: "NO_MATERIAL", severity: "WARNING", message: "No material defined. Using default generic steel properties." });
  }

  const normalizedSegments = segments.map(seg => {
    const startNode = nodes.find(n => n && n.id === seg?.startNodeId);
    const endNode = nodes.find(n => n && n.id === seg?.endNodeId);

    if (!seg?.startNodeId || !seg?.endNodeId || !startNode || !endNode) {
      diagnostics.push({ severity: "ERROR", message: `Segment ${seg?.id ?? '(unknown)'} has missing nodes.` });
      return null;
    }

    const start = [startNode.x, startNode.y, startNode.z].map(readFiniteNumber);
    const end = [endNode.x, endNode.y, endNode.z].map(readFiniteNumber);
    if (start.includes(null) || end.includes(null)) {
      diagnostics.push({ severity: 'ERROR', code: '2D_INVALID_COORDINATE', message: `Segment ${seg.id} has a missing or nonfinite endpoint coordinate.` });
      return null;
    }
    const length = Math.hypot(...end.map((value, index) => value - start[index]));

    if (length <= 0) {
      diagnostics.push({ severity: "WARNING", message: `Segment ${seg.id} has zero length.` });
    }

    const od = readFiniteNumber(seg.outerDiameter);
    const t = readFiniteNumber(seg.wallThickness);

    let I = 0;
    let Z = 0;
    if (od > 0 && t > 0 && 2 * t < od) {
       const innerDiameter = od - 2 * t;
       I = (Math.PI / 64) * (Math.pow(od, 4) - Math.pow(innerDiameter, 4));
       Z = (Math.PI / 32) * (Math.pow(od, 4) - Math.pow(innerDiameter, 4)) / od;
    } else if (od === null || t === null) {
      warnings.push({ code: "MISSING_SECTION_PROPS", severity: "WARNING", message: `Segment ${seg.id} is missing outerDiameter or wallThickness.` });
    } else {
      diagnostics.push({ severity: 'ERROR', code: '2D_INVALID_SECTION', message: `Segment ${seg.id} requires a positive outside diameter and a positive wall less than half the diameter.` });
    }

    return {
      id: seg.id,
      startNodeId: seg.startNodeId,
      endNodeId: seg.endNodeId,
      length,
      od,
      t,
      I,
      Z,
      E: primaryMaterial.E
    };
  }).filter(Boolean);

  return {
    normalizedGeometry: {
      units,
      project,
      segments: normalizedSegments,
      loads
    },
    diagnostics,
    warnings
  };
}
