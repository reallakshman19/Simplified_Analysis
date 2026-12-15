import {validateArchivedSourceSketch} from '../../sketcher/adapters/nativeSketchFile.js';
import {normalizeBm3ReviewProfile} from '../model/bm3ReviewSettings.js';
import {normalizeProjectFrame,checkProjectFrame,sourceOrientation,PROJECT_AXES} from '../../core/geometry/projectFrame.js';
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
import { FORCE_CONVENTIONS } from '../../core/solvers/gc3d/calcMethods.js';
import { resolveMethod } from '../methods/registry.js';
import { DEFAULT_NOZZLE_LOAD_BASIS, isNozzleLoadBasis } from '../solvers/nozzleLoadBases.js';
import { normalizeLoadCases } from '../model/loadCases.js';
import { normalizeCodeBasis } from '../model/codeAllowables.js';
import { normalizeFlangeCheck } from '../model/flangeCheck.js';
import { normalizeModes } from '../model/modesSettings.js';
import { pipeSolver3DToCalc3D } from './pipeSolver3DImport.js';

export { pipeSolver3DToCalc3D };

export const CALC3D_PROJECT_SCHEMA_VERSION = '3d-calc-project-v1';
const PIPE_SOLVER_SCHEMA = 'pipe-solver-project-v1';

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
  const upstream = state.sketcherInput ?? state.savedSketcherInput;
  return clone({
    schemaVersion: CALC3D_PROJECT_SCHEMA_VERSION,
    ...(state.projectFrame?{projectFrame:normalizeProjectFrame(state.projectFrame)}:{}),
    savedFrom: '3d-calc',
    ...(state.bm3ReviewProfile?{bm3ReviewProfile:normalizeBm3ReviewProfile(state.bm3ReviewProfile)}:{}),
    ...(state.importPreview===true||state.sketcherOutOfDate?{awaitingReview:true}:{}),
    ...(state.archivedSourceSketch?{editableSource:state.archivedSourceSketch}:{}),
    ...(upstream?{sourceAnalysisScope:upstream}:{}),
    ...(state.importDiagnostics?.length?{importDiagnostics:state.importDiagnostics}:{}),
    ...(state.archivedSourceSketch&&state.sketcherOutOfDate?{sourceResendRequired:true}:{}),
    ...(state.supportReviewReceipt?{supportReviewReceipt:state.supportReviewReceipt}:{}),
    ...(state.sourceOrientationReceipt?{sourceOrientationReceipt:state.sourceOrientationReceipt}:{}),
    model: { nodes: state.nodes || {}, segments: state.segments || [], fittingData: state.fittingData || {} },
    params: state.params || {},
    settings,
    weightDefaults: state.weightDefaults || null,
    loadCases: state.loadCases || null, // S4b: added field; files without it open on the defaults
    codeBasis: state.codeBasis || null, // S6b: added field; the allowables source line
    flangeCheck: state.flangeCheck || null, // S8a: added field; flange check settings
    modes: state.modes || null, // S10: added field; Modes (PCD) count and low-frequency limit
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
    const archive=raw.editableSource;
    let archivedSourceSketch=null;
    if(archive!==undefined){
      if(!['FULL_MODEL','CONNECTED_SELECTION'].includes(archive?.scope))
        throw Error('Invalid editable source scope in this 3D Calc project.');
      archivedSourceSketch={scope:archive.scope,document:clone(validateArchivedSourceSketch(archive.document))};
      notes.push(archive.scope==='CONNECTED_SELECTION'
        ? 'Calc contains the selected system; the complete source sketch is saved separately.'
        : 'The editable source sketch is available separately from the calculation model.');
      if(raw.sourceResendRequired===true)notes.push('The saved calculation is out of date. Reopen the source sketch and send it to 3D Calc again.');
    }
    return {
      kind: 'calc3d',
      awaitingReview: raw.awaitingReview===true,
      archivedSourceSketch,
      bm3ReviewProfile:normalizeBm3ReviewProfile(raw.bm3ReviewProfile,notes),
      sourceResendRequired:Boolean(archivedSourceSketch&&raw.sourceResendRequired===true),
      savedSketcherInput:readAnalysisScope(raw.sourceAnalysisScope),
      importDiagnostics:readImportDiagnostics(raw.importDiagnostics),
      projectFrame: raw.projectFrame===undefined?null:checkProjectFrame(raw.projectFrame),
      supportReviewReceipt:isObject(raw.supportReviewReceipt)?clone(raw.supportReviewReceipt):null,
      sourceOrientationReceipt:readSourceOrientationReceipt(raw.sourceOrientationReceipt),
      model: { nodes: clone(raw.model.nodes), segments: clone(raw.model.segments), fittingData: clone(raw.model.fittingData || {}) },
      params: isObject(raw.params) ? clone(raw.params) : {},
      settings,
      weightDefaults: isObject(raw.weightDefaults) ? clone(raw.weightDefaults) : null,
      loadCases: normalizeLoadCases(raw.loadCases, notes),
      codeBasis: normalizeCodeBasis(raw.codeBasis),
      flangeCheck: normalizeFlangeCheck(raw.flangeCheck, notes),
      modes: normalizeModes(raw.modes),
      notes,
    };
  }
  if (raw.schemaVersion === PIPE_SOLVER_SCHEMA) {
    if (raw.projectVariant !== '3d') throw new Error(`This Pipe Solver project is a "${raw.projectVariant}" project; only 3D Solver projects open in 3D Calc.`);
    return pipeSolver3DToCalc3D(raw.extended, raw.methodology);
  }
  throw new Error(`Unknown project file (schema "${raw.schemaVersion ?? 'none'}"). 3D Calc opens ${CALC3D_PROJECT_SCHEMA_VERSION} files and Pipe Solver 3D Solver projects.`);
}

function readSourceOrientationReceipt(value){
  if(!value)return null;
  if(!isObject(value))throw Error('Invalid saved source orientation.');
  const applied=value.appliedOrientation;
  let orientation=null;
  if(applied){
    orientation=sourceOrientation(applied.sourceUpAxis,applied.projectUpAxis);
    if(JSON.stringify(applied.columns)!==JSON.stringify(orientation.columns))throw Error('Invalid saved source axis mapping.');
  }
  const frame=value.sourceFrame??{};
  return {sourceFrame:{
    coordinates:typeof frame.coordinates==='string'?frame.coordinates:null,
    verticalAxis:PROJECT_AXES.includes(frame.verticalAxis)?frame.verticalAxis:null,
    ...(frame.orientationBasis==='USER_DECLARED'?{orientationBasis:'USER_DECLARED'}:{}),
  },appliedOrientation:orientation};
}
function readAnalysisScope(scope){
  if(scope===undefined)return null;
  if(!isObject(scope)||!Number.isSafeInteger(scope.revision)||scope.revision<0||
    !['FULL_MODEL','CONNECTED_SELECTION'].includes(scope.scope))throw Error('Invalid saved analysis source scope.');
  return {revision:scope.revision,scope:scope.scope};
}

function readImportDiagnostics(rows){
  if(rows===undefined)return [];
  if(!Array.isArray(rows)||rows.some(row=>!isObject(row)||typeof row.message!=='string'))
    throw Error('Invalid saved analysis import diagnostics.');
  return clone(rows);
}
