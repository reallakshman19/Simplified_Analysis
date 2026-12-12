/**
 * 3D Calc project files (step 5 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md).
 *
 * - `3d-calc-project-v1`: the 3D Calc model (nodes with anchor movement and nozzle data,
 *   segments, fitting data), parameters and calculation settings.
 * - Old Pipe Solver project files of the `3d` variant (`pipe-solver-project-v1`) open in 3D
 *   Calc: the 3D Solver route, pipe, temperatures, vessel and boundary movement are converted
 *   to a 3D Calc model on the lumped-route method they were calculated with.
 * - Pipe Solver Equipment Loads and Spatial Frame projects open as geometry previews with
 *   the original calculation inputs retained in a compatibility archive.
 *
 * Pure functions: no store access, so the conversion is tested in node.
 */
import { FORCE_CONVENTIONS } from '../../core/solvers/gc3d/calcMethods.js';
import { findMethod } from '../methods/registry.js';
import { isNozzleLoadBasis } from '../solvers/nozzleLoadBases.js';
import { normalizeLoadCases } from '../model/loadCases.js';
import { normalizeCodeBasis } from '../model/codeAllowables.js';
import { normalizeFlangeCheck } from '../model/flangeCheck.js';
import { normalizeModes } from '../model/modesSettings.js';
import { normalizeEquipmentConfig } from '../model/equipmentConfig.js';
import { pipeSolver3DToCalc3D } from './pipeSolver3DImport.js';
import { isPipeSolverEngineeringVariant, pipeSolverEngineeringPreview } from './pipeSolverEngineeringPreview.js';

export { pipeSolver3DToCalc3D };

export const CALC3D_PROJECT_SCHEMA_VERSION = '3d-calc-project-v1';
const PIPE_SOLVER_SCHEMA = 'pipe-solver-project-v1';
const HISTORICAL_METHODS = Object.freeze({ calcMethod: 'PER_LEG', supportLoadMethod: 'THREE_MOMENT', nozzleLoadBasis: 'FRAME_PCD' });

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
    codeBasis: normalizeCodeBasis(state.codeBasis),
    flangeCheck: state.flangeCheck || null, // S8a: added field; flange check settings
    modes: state.modes || null, // S10: added field; Modes (PCD) count and low-frequency limit
    equipmentConfig: normalizeEquipmentConfig(state.equipmentConfig),
    ...(state.compatibility ? { compatibility: state.compatibility } : {}),
  });
}

// Older files omitted method settings. Use their historical defaults independently of new models.
function checkSettings(settings = {}, notes = []) {
  if (!isObject(settings)) throw new Error('settings must be a JSON object.');
  const out = { ...HISTORICAL_METHODS };
  for (const [key, kind, label] of [['calcMethod', 'calc', 'calculation method'], ['supportLoadMethod', 'supportLoad', 'support-load method']]) {
    if (settings[key] === undefined) continue;
    const id = String(settings[key]);
    if (findMethod(kind, id)) out[key] = id;
    else notes.push(`This file uses the ${label} "${id}", which this version does not have; it opened on ${findMethod(kind, out[key]).label}.`);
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
    if (isNozzleLoadBasis(settings.nozzleLoadBasis)) out.nozzleLoadBasis = settings.nozzleLoadBasis;
    else notes.push(`Nozzle load basis "${settings.nozzleLoadBasis}" is not in this version; opened on Frame (PCD).`);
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

/**
 * Read a native 3D Calc project, a former 3D Solver project, or a Pipe Solver geometry preview.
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
    let compatibility = null;
    if (raw.compatibility != null) {
      if (!isObject(raw.compatibility) || !Object.hasOwn(raw.compatibility, 'mode')) {
        throw new Error('The saved Pipe Solver compatibility archive needs a mode and original project.');
      }
      const preview = pipeSolverEngineeringPreview(raw.compatibility.project, raw.compatibility.mode);
      if (preview.compatibility.mode === 'preview') return preview;
      compatibility = preview.compatibility;
    }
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
      modes: normalizeModes(raw.modes),
      equipmentConfig: normalizeEquipmentConfig(raw.equipmentConfig, notes),
      ...(compatibility ? { compatibility } : {}),
      notes,
    };
  }
  if (raw.schemaVersion === PIPE_SOLVER_SCHEMA) {
    if (raw.projectVariant === '3d') return { ...pipeSolver3DToCalc3D(raw.extended, raw.methodology), equipmentConfig: normalizeEquipmentConfig() };
    if (isPipeSolverEngineeringVariant(raw.projectVariant)) return pipeSolverEngineeringPreview(raw, 'preview');
    throw new Error(`This Pipe Solver project uses the "${raw.projectVariant}" workspace. Open it in its corresponding Pipe Solver workspace.`);
  }
  throw new Error(`Unknown project file (schema "${raw.schemaVersion ?? 'none'}"). 3D Calc opens ${CALC3D_PROJECT_SCHEMA_VERSION} files and supported Pipe Solver projects.`);
}
