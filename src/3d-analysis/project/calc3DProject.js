/**
 * 3D Calc project files (step 5 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md).
 *
 * - `3d-calc-project-v1`: the 3D Calc model (nodes with anchor movement and nozzle data,
 *   segments, fitting data), parameters and calculation settings.
 * - Old Pipe Solver project files of the `3d` variant (`pipe-solver-project-v1`) open in 3D
 *   Calc: the 3D Solver route, pipe, temperatures, vessel and boundary movement are converted
 *   to a 3D Calc model on the lumped-route method they were calculated with.
 *
 * Pure functions: no store access, so the conversion is tested in node.
 */
import pipeProps from '../../calc-extended/db/pipe_properties.json' with { type: 'json' };
import { FORCE_CONVENTIONS } from '../../core/solvers/gc3d/calcMethods.js';
import { resolveMethod } from '../methods/registry.js';
import { DEFAULT_NOZZLE_LOAD_BASIS, isNozzleLoadBasis } from '../solvers/nozzleLoadBases.js';
import { normalizeLoadCases } from '../model/loadCases.js';
import { normalizeCodeBasis } from '../model/codeAllowables.js';
import { normalizeFlangeCheck } from '../model/flangeCheck.js';

export const CALC3D_PROJECT_SCHEMA_VERSION = '3d-calc-project-v1';
const PIPE_SOLVER_SCHEMA = 'pipe-solver-project-v1';
const FT_TO_MM = 304.8;
const AXES = ['x', 'y', 'z'];

export const CALC3D_SETTING_FIELDS = Object.freeze([
  'calcMethod', 'forceConvention', 'ignoreShortDrops', 'frictionFactor', 'expansionRule',
  'verticalAxis', 'supportLoadMethod', 'includeSIF', 'nozzleLoadBasis',
]);

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** Project file from the 3D Calc store state. */
export function buildCalc3DProject(state) {
  const settings = Object.fromEntries(CALC3D_SETTING_FIELDS.filter((k) => state[k] !== undefined).map((k) => [k, state[k]]));
  return clone({
    schemaVersion: CALC3D_PROJECT_SCHEMA_VERSION,
    savedFrom: '3d-calc',
    model: { nodes: state.nodes || {}, segments: state.segments || [], fittingData: state.fittingData || {} },
    params: state.params || {},
    settings,
    weightDefaults: state.weightDefaults || null,
    loadCases: state.loadCases || null, // S4b: added field; files without it open on the defaults
    codeBasis: state.codeBasis || null, // S6b: added field; the allowables source line
    flangeCheck: state.flangeCheck || null, // S8a: added field; flange check settings
  });
}

// A method this version does not have opens on the default with a note (S1), so a file saved
// by a newer version, or with a method later moved, still opens.
function checkSettings(settings = {}, notes = []) {
  const out = {};
  for (const [key, kind] of [['calcMethod', 'calc'], ['supportLoadMethod', 'supportLoad']]) {
    if (settings[key] === undefined) continue;
    const { id, note } = resolveMethod(kind, String(settings[key]));
    out[key] = id;
    if (note) notes.push(note);
  }
  if (settings.forceConvention !== undefined) {
    if (!FORCE_CONVENTIONS.some((c) => c.id === settings.forceConvention)) throw new Error(`Unknown force convention "${settings.forceConvention}".`);
    out.forceConvention = settings.forceConvention;
  }
  if (settings.ignoreShortDrops !== undefined) out.ignoreShortDrops = Boolean(settings.ignoreShortDrops);
  if (settings.includeSIF !== undefined) out.includeSIF = Boolean(settings.includeSIF);
  if (settings.frictionFactor !== undefined) {
    if (!finite(settings.frictionFactor) || settings.frictionFactor < 0) throw new Error('settings.frictionFactor must be a non-negative number.');
    out.frictionFactor = settings.frictionFactor;
  }
  // An unknown nozzle load basis (a newer file) opens on the default, as an unknown method does.
  if (settings.nozzleLoadBasis !== undefined) {
    out.nozzleLoadBasis = isNozzleLoadBasis(settings.nozzleLoadBasis) ? settings.nozzleLoadBasis : DEFAULT_NOZZLE_LOAD_BASIS;
    if (out.nozzleLoadBasis !== settings.nozzleLoadBasis) notes.push(`Nozzle load basis "${settings.nozzleLoadBasis}" is not in this version; opened on the default.`);
  }
  for (const key of ['expansionRule', 'verticalAxis']) {
    if (settings[key] !== undefined) out[key] = String(settings[key]);
  }
  return out;
}

function checkModel(model) {
  if (!isObject(model) || !isObject(model.nodes) || !Array.isArray(model.segments)) throw new Error('model must have nodes (object) and segments (array).');
  for (const [id, node] of Object.entries(model.nodes)) {
    if (!Array.isArray(node?.pos) || node.pos.length !== 3 || !node.pos.every(finite)) throw new Error(`Node ${id} needs a position [x, y, z] in mm.`);
  }
  for (const seg of model.segments) {
    if (!model.nodes[seg?.startNode] || !model.nodes[seg?.endNode]) throw new Error(`Segment ${seg?.id ?? '?'} refers to a node that is not in the model.`);
  }
}

const METHOD_FROM_METHODOLOGY = { GUIDED_CANTILEVER: 'LUMPED_GUIDED_CANTILEVER', FLUOR: 'LUMPED_GUIDED_CANTILEVER', '2D_BUNDLE': 'LUMPED_2D_BUNDLE' };
// 3D Solver material → the 3D Calc material table name (E and α) and its density, kg/m³.
const MATERIAL_FROM_LUMPED = {
  'Carbon Steel': { name: 'Carbon steels, C ≤ 0.3%', density: 7850 },
  'Austenitic Stainless Steel 18 Cr 8 Ni': { name: 'Austenitic steels (TP304, 310, 316, 321, 347)', density: 8000 },
};

/**
 * Convert the former Pipe Solver 3D Solver inputs (`extended` of a `3d` project, or a 3D Solver
 * fixture) to a 3D Calc model in Sketcher form plus node extras, parameters and settings.
 * Positions are ft in the 3D Solver and mm in 3D Calc.
 */
export function pipeSolver3DToCalc3D(extended, methodology = 'GUIDED_CANTILEVER') {
  const { nodes = [], segments = [], anchors = {}, inputs = {}, vessel = {}, boundaryMovement = {}, constraints = {} } = extended || {};
  if (!nodes.length || !segments.length) throw new Error('The 3D Solver project has no route to convert.');
  const anchorIds = [anchors.anchor1, anchors.anchor2].filter(Boolean);
  const degree = {};
  segments.forEach((s) => { degree[s.startNodeId] = (degree[s.startNodeId] || 0) + 1; degree[s.endNodeId] = (degree[s.endNodeId] || 0) + 1; });
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const sketchNodes = Object.fromEntries(nodes.map((n) => [n.id, {
    pos: [n.x * FT_TO_MM, n.y * FT_TO_MM, n.z * FT_TO_MM],
    type: anchorIds.includes(n.id) ? 'anchor' : degree[n.id] === 2 ? 'elbow' : 'free',
  }]));
  const row = pipeProps.find((r) => r.nominal_size === Number(inputs.pipeSize) && String(r.schedule) === String(inputs.schedule));
  const pipe = row
    ? { od_mm: row.OD * 25.4, wall_mm: row.t * 25.4, nps: String(inputs.pipeSize), schedule: String(inputs.schedule) }
    : { nps: String(inputs.pipeSize ?? ''), schedule: String(inputs.schedule ?? '') };
  const known = MATERIAL_FROM_LUMPED[inputs.material];
  const material = known?.name || inputs.material || 'Carbon steels, C ≤ 0.3%';
  const sketchSegments = segments.map((s) => ({
    id: s.id, startNode: s.startNodeId, endNode: s.endNodeId,
    properties: { pipe: { ...pipe }, material, ...(known ? { materialDensity_kg_m3: known.density } : {}) },
  }));

  // Boundary movement: the 3D Solver took delta = |net|·e + b per axis. In 3D Calc delta is
  // |net·e + m1 − m2|, so anchor 2 moves −sign(net)·b and anchor 1 stays.
  const nodeExtras = {};
  const [a1, a2] = [byId[anchors.anchor1], byId[anchors.anchor2]];
  if (a1 && a2 && AXES.some((k) => finite(boundaryMovement[k]) && boundaryMovement[k] !== 0)) {
    const net = { x: a2.x - a1.x, y: a2.y - a1.y, z: a2.z - a1.z };
    nodeExtras[a2.id] = { imposedMovement_in: Object.fromEntries(AXES.map((k) => [k, -(net[k] < 0 ? -1 : 1) * (finite(boundaryMovement[k]) ? boundaryMovement[k] : 0)])) };
  }
  // Vessel nozzle at anchor 1 (the 3D Solver's radial axis was X). Its vendor nozzle loads
  // become the vendor allowables of the 3D Calc nozzle check.
  const notes = [];
  if (a1 && finite(vessel.vesselOD) && finite(vessel.vesselThk)) {
    const vendor = vessel.vendorNozzleLoads || {};
    const allowables = Object.fromEntries([['F_r', vendor.F_r], ['M_L', vendor.M_l], ['M_C', vendor.M_c]].filter(([, v]) => finite(v) && v > 0));
    nodeExtras[a1.id] = {
      ...(nodeExtras[a1.id] || {}),
      nozzle: {
        vesselOD_in: vessel.vesselOD, vesselThk_in: vessel.vesselThk,
        ...(finite(vessel.nozzleRad) ? { nozzleOD_in: 2 * vessel.nozzleRad } : {}),
        radialAxis: 'X', vesselAxis: 'Z', allowables,
      },
    };
    notes.push(`Vessel data moved to a nozzle at anchor ${a1.id}; vendor nozzle loads are its vendor allowables.`);
  }
  if (vessel.flangeClass || vessel.designPress) notes.push('Flange data (class, design pressure) is not used: 3D Calc does not run flange checks yet.');

  const installTemp_F = finite(inputs.tInstall) ? inputs.tInstall : 70;
  const designTemp_F = finite(inputs.tOperate) ? inputs.tOperate : null;
  const params = {
    installTemp_F,
    ...(designTemp_F !== null ? { designTemp_F, deltaT_F: Math.max(0, designTemp_F - installTemp_F) } : {}),
    ...(finite(constraints.maxStress) ? { Sa_psi: constraints.maxStress } : {}),
    corrosionAllowance_in: finite(inputs.corrosionAllowance) ? inputs.corrosionAllowance : 0,
    millTolerance_pct: finite(inputs.millTolerance) ? inputs.millTolerance : 0,
  };
  const settings = {
    calcMethod: METHOD_FROM_METHODOLOGY[methodology] || 'LUMPED_GUIDED_CANTILEVER',
    // The 3D Solver reported 3EI forces; keep them so the numbers match the old project.
    forceConvention: '3EI',
    ignoreShortDrops: true,
    ...(finite(inputs.frictionFactor) ? { frictionFactor: inputs.frictionFactor } : {}),
  };
  notes.push('Opened on the lumped-route method with the 3EI force convention, as the 3D Solver calculated it.');
  notes.push('The 3D Solver had no fluid density: enter it for the support loads. Until then the model has a warning and the result shows Not qualified.');
  return { kind: 'legacy-3d', sketch: { nodes: sketchNodes, segments: sketchSegments }, nodeExtras, params, settings, notes };
}

/**
 * Read a project file for 3D Calc: its own format, or an old Pipe Solver `3d` project.
 * Throws with a plain message when the file cannot be used.
 */
export function parseCalc3DProject(rawInput) {
  let raw = rawInput;
  if (typeof rawInput === 'string') {
    try { raw = JSON.parse(rawInput); } catch { throw new Error('The file is not valid JSON.'); }
  }
  if (!isObject(raw)) throw new Error('The project file must be a JSON object.');
  if (raw.schemaVersion === CALC3D_PROJECT_SCHEMA_VERSION) {
    checkModel(raw.model);
    const notes = [];
    const settings = checkSettings(raw.settings, notes);
    return {
      kind: 'calc3d',
      model: { nodes: clone(raw.model.nodes), segments: clone(raw.model.segments), fittingData: clone(raw.model.fittingData || {}) },
      params: isObject(raw.params) ? clone(raw.params) : {},
      settings,
      weightDefaults: isObject(raw.weightDefaults) ? clone(raw.weightDefaults) : null,
      loadCases: normalizeLoadCases(raw.loadCases, notes),
      codeBasis: normalizeCodeBasis(raw.codeBasis),
      flangeCheck: normalizeFlangeCheck(raw.flangeCheck, notes),
      notes,
    };
  }
  if (raw.schemaVersion === PIPE_SOLVER_SCHEMA) {
    if (raw.projectVariant !== '3d') throw new Error(`This Pipe Solver project is a "${raw.projectVariant}" project; only 3D Solver projects open in 3D Calc.`);
    return pipeSolver3DToCalc3D(raw.extended, raw.methodology);
  }
  throw new Error(`Unknown project file (schema "${raw.schemaVersion ?? 'none'}"). 3D Calc opens ${CALC3D_PROJECT_SCHEMA_VERSION} files and Pipe Solver 3D Solver projects.`);
}
