import { CANONICAL_GEOMETRY_SCHEMA_VERSION } from '../../core/geometry/geometryTypes.js';
import { validateCanonicalGeometry } from '../../core/geometry/validateCanonicalGeometry.js';

const VARIANTS = new Set(['equipment', 'spatial-frame']);
const UNITS = new Set(['mm', 'm', 'in', 'ft']);
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export const isPipeSolverEngineeringVariant = (variant) => VARIANTS.has(variant);

function checkIds(rows, label) {
  const ids = rows.map((row) => row?.id);
  if (ids.some((id) => typeof id !== 'string' || !id.trim()) || new Set(ids).size !== ids.length) {
    throw new Error(`The Pipe Solver geometry must have unique, nonempty ${label} IDs.`);
  }
}

/** The original project is archived as JSON. Only its validated canonical geometry is previewed. */
export function pipeSolverEngineeringPreview(project, mode) {
  if (mode !== 'preview' && mode !== 'converted') throw new Error('Unknown Pipe Solver compatibility mode.');
  if (!isObject(project) || project.schemaVersion !== 'pipe-solver-project-v1' || !isPipeSolverEngineeringVariant(project.projectVariant)) {
    throw new Error('The compatibility archive must contain an original Pipe Solver Equipment Loads or Spatial Frame project.');
  }
  if (project.activeSubTab != null && project.activeSubTab !== project.projectVariant) {
    throw new Error('The Pipe Solver project variant does not match its saved workspace.');
  }
  const engineering = project.extended?.engineeringProject;
  if (engineering != null && !isObject(engineering)) throw new Error('The Pipe Solver engineering project must be a JSON object.');
  // Pipe Solver saves the live Sketcher model here. The top-level geometry is the older snapshot path.
  const geometry = engineering?.geometry ?? project.geometry?.canonicalGeometry;
  if (
    geometry?.schemaVersion !== CANONICAL_GEOMETRY_SCHEMA_VERSION || !UNITS.has(geometry.unit) ||
    !Array.isArray(geometry.nodes) || !Array.isArray(geometry.segments) || !geometry.segments.length
  ) throw new Error('A saved canonical routing model is needed for preview. Open the original file in Pipe Solver.');
  checkIds(geometry.nodes, 'node');
  checkIds(geometry.segments, 'member');
  const validation = validateCanonicalGeometry(geometry, { requireKnownUnit: true });
  if (!validation.ok) throw new Error(`The saved Pipe Solver geometry cannot be previewed. ${validation.errors[0].message}`);

  const label = project.projectVariant === 'equipment' ? 'Equipment Loads' : 'Spatial Frame';
  return {
    kind: 'legacy-pipe-solver-preview',
    geometry: structuredClone(geometry),
    equipmentConfig: { connections: [] },
    compatibility: {
      mode, basis: 'Pipe Solver Spatial Frame', projectVariant: project.projectVariant, project: structuredClone(project),
    },
    notes: [
      `Geometry preview of the Pipe Solver ${label} project.`,
      'The original project retains its frame settings, named cases, equipment connections, and rack inputs.',
      `Use Pipe Solver ${label} for those calculations. Use geometry starts a Beam-element FEA model with its own load cases.`,
    ],
  };
}
