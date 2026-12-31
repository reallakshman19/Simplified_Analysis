/** IM-01: portable source project and edition boundary. No solver imports. */
export const ISO_SKETCH_SCHEMA = 'pipetools-iso3d-sketch/v1';
export const ISO_PROJECT_SCHEMA = 'pipetools-iso3d-project/v1';
export const ISO_SOLVER_IDS = Object.freeze([
  'spatial-frame-3d', 'piping-load-cases', 'gc3d-cantilever', 'branch-screening',
  'physical-flexibility-cases', 'physical-flexibility-3d', 'piping-stress-project',
  'contact-history', 'modal-frame-3d', 'response-spectrum-3d',
  'straight-pipe-pressure-design', 'equipment-loads', 'simplified-2d',
]);
const common = Object.freeze(['author', 'edit', 'catalogue', 'topology-review', 'geometry-review', 'exchange', 'drawing-export']);
const engineering = Object.freeze(['solve', 'live-preview', 'sensitivity', 'result-review', 'engineering-report']);
export function isoEditionCapabilities(edition) {
  if (edition !== 'model-only' && edition !== 'engineering') throw new Error('Unknown Iso Draw edition');
  return Object.freeze({ edition, capabilities: Object.freeze(edition === 'engineering' ? [...common, ...engineering] : [...common]),
    solverIds: edition === 'engineering' ? ISO_SOLVER_IDS : Object.freeze([]) });
}
export function requireIsoCapability(edition, action) {
  if (!isoEditionCapabilities(edition).capabilities.includes(action)) {
    throw Object.assign(new Error(`Iso Draw ${edition} edition cannot ${action}; open the project in Simplified Analysis.`), { code: 'ISO_CAPABILITY_UNAVAILABLE' });
  }
}
const plain = v => v != null && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const fail = (message, path) => { throw Object.assign(new Error(message), { code: 'ISO_INVALID_PROJECT', path }); };
const validId = v => typeof v === 'string' && v.trim().length > 0;
function checkJson(value, path, seen = new Set()) {
  if (value == null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return;
  if (!Array.isArray(value) && !plain(value)) fail('Expected finite JSON data.', path);
  if (seen.has(value)) fail('Cyclic project data.', path);
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    if (Array.isArray(value) && key === 'length') continue;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== 'string' || !desc?.enumerable || !Object.hasOwn(desc, 'value') || ['__proto__','constructor','prototype'].includes(key)) fail('Unsafe project field.', path);
    if (desc.value === undefined) fail('Undefined is not a portable value.', `${path}.${key}`);
    checkJson(desc.value, `${path}.${key}`, seen);
  }
  seen.delete(value);
}
/** Accept legacy saved projects without dropping unknown engineering/source fields.
 * This is structural acceptance, never a solver-readiness or code-compliance claim.
 */
export function readPortableIsoProject(raw) {
  const project = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!plain(project) || project.schema !== ISO_PROJECT_SCHEMA || !plain(project.doc) || project.doc.schema !== ISO_SKETCH_SCHEMA) fail('Choose a supported Iso Draw project.', '$');
  checkJson(project, '$');
  const { doc } = project;
  if (doc.unit !== 'mm') fail('Explicit canonical millimetres are required.', '$.doc.unit');
  if (!Array.isArray(doc.nodes) || doc.nodes.length === 0 || !Array.isArray(doc.segments)) fail('Invalid nodes or pieces.', '$.doc');
  const nodes = new Set(), segments = new Set();
  for (const n of doc.nodes) {
    if (!plain(n) || !validId(n.id) || nodes.has(n.id) || ![n.x,n.y,n.z].every(Number.isFinite)) fail('Invalid or duplicate node.', '$.doc.nodes');
    nodes.add(n.id);
  }
  for (const s of doc.segments) {
    if (!plain(s) || !validId(s.id) || segments.has(s.id) || !nodes.has(s.startNodeId) || !nodes.has(s.endNodeId)) fail('Invalid piece or missing connection.', '$.doc.segments');
    segments.add(s.id);
  }
  return structuredClone(project);
}
/** Export the exact portable project. Solver selection/configuration is inert
 * data, not authority to run; both editions preserve it for backwards compatibility.
 */
export function writePortableIsoProject(raw) { return JSON.stringify(readPortableIsoProject(raw)); }
export function prepareIsoExecution(edition, solverId, project) {
  requireIsoCapability(edition, 'solve');
  if (!ISO_SOLVER_IDS.includes(solverId)) throw Object.assign(new Error('Unknown or unsupported registered solver ID.'), { code: 'ISO_SOLVER_UNKNOWN' });
  return { solverId, project: readPortableIsoProject(project), qualification: 'NOT_ASSESSED' };
}
