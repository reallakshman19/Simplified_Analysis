import {typedIssue,issueCounts,SOURCE_HOLD_CODES} from '../../diagnostics/issueInventory.js';
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import { connectedNodesById } from '../../core/geometry/segmentConnectivity.js';
import { circularSection } from '../../core/engineering-data/screeningProperties.js';
import { classifySolverTopology } from '../../core/solvers/routing/classifySolverTopology.js';
import { validateSketchTopology } from '../../sketcher/topology/validateSketchTopology.js';
import { resolveEffectivePipeSection } from '../../core/solvers/gc3d/GC3DCalcEngine.js';
import { CALC_METHODS, isCodeStressMethod, isLumpedMethod, lumpedSettingsFrom3DCalc } from '../../core/solvers/gc3d/calcMethods.js';
import { gc3dToLumpedRoute } from '../../core/solvers/gc3d/lumpedRouteAdapter.js';
import { codeAllowables } from './codeAllowables.js';
import { build3DSimplifiedModelContract, validate3DSimplifiedModelContract } from './3dSimplifiedModelContract.js';
import { SUPPORT_LOAD_METHODS } from '../solvers/supportLoadMethods.js';
import { materialCurveKey, readMaterialBasis } from './materialBasis.js';
import { applyWeightDefaults } from '../solvers/weightDefaults.js';
import { invalidSpringSupports } from '../solvers/frameSupportLoads.js';

const TOP = 'Geometry & topology';
const SECTION = 'Sections & materials';
const SUPPORT = 'Restraints & supports';
const SOURCE = 'Source & transfer';
const LOADS = 'Loads & allowables';
const SOLVER = 'Calculation';

const RULES = {
  CII14_NATIVE_SOURCE_ISSUE: [SOURCE, 'Original CII14 source issue', 'Return to Sketcher original CII review. Inspect exact source station/slot and native source evidence; do not infer replacement mechanics.'],
  CII14_SUPPORT_REVIEW_REQUIRED: [SUPPORT, 'Source support law review', 'Return to Sketcher Support Mapper and review the exact source record, each row, host and signed direction. Missing values stay unresolved.'],
  CII14_FITTING_REVIEW_REQUIRED: [SOURCE, 'Source point fitting review', 'Return to Sketcher source fitting review. Select a source fitting and inspect original tangents; source analysis remains HOLD.'],
  CII14_STATION_COORDINATE_CONFLICT: [SOURCE, 'Distinct source station coordinates', 'Return to Sketcher TopoFix; inspect the exact original coordinates and select a repair only if supported. No automatic join.'],
  DISCONNECTED_RUNS: [TOP, 'Disconnected piping systems', 'Check missing connections in Sketcher, or use Analyze selected connected system for one system at a time.'],
  DISCONNECTED_NODE: [TOP, 'Isolated nodes', 'Connect the node to the intended run or remove it from the analysis geometry.'],
  ZERO_LENGTH_SEGMENT: [TOP, 'Zero-length members', 'Check the two endpoints in Sketcher and rebuild or remove the member if appropriate.'],
  MODEL_SEGMENT_LENGTH_INVALID: [TOP, 'Invalid member length', 'Check the member length and its endpoints.'],
  MODEL_SEGMENTS_EMPTY: [TOP, 'No piping members', 'Load or draw a piping model before calculating.'],
  MODEL_NODES_EMPTY: [TOP, 'No nodes', 'Load or draw a piping model before calculating.'],
  INVALID_NODE_POSITION: [TOP, 'Invalid node coordinates', 'Enter three finite coordinates for the node.'],
  DUPLICATE_SEGMENT_ID: [TOP, 'Duplicate member IDs', 'Give each member a unique ID in its source model.'],
  GC3D_PIPE_SECTION_MISSING: [SECTION, 'Missing section dimensions', 'Enter the documented outside diameter and wall thickness in Segment Properties.'],
  GC3D_INVALID_PIPE_SECTION: [SECTION, 'Invalid pipe section', 'Check source units and the assigned pipe dimensions. The wall must be less than half the outside diameter. For fittings, confirm the analysis section represents the actual component.'],
  GC3D_EFFECTIVE_WALL_INVALID: [SECTION, 'Invalid effective wall', 'Review the nominal wall, corrosion allowance and mill tolerance.'],
  GC3D_WALL_ADJUSTMENTS_INVALID: [SECTION, 'Invalid wall allowances', 'Review the corrosion allowance and mill tolerance in Params or Segment Properties.'],
  FRAME_PIPE_SECTION_INVALID: [SECTION, 'Invalid frame section', 'Verify the outside diameter and wall used by the frame. Review the member dimensions and any enabled Weight Defaults.'],
  MODEL_SEGMENT_WALL_THICKNESS_MISSING: [SECTION, 'Missing wall thickness', 'Confirm the wall thickness against the line specification.'],
  MODEL_SEGMENT_MATERIAL_UNSPECIFIED: [SECTION, 'Material unspecified', 'Assign the documented material grade for the member.'],
  GASKET_MASS_NOT_COUNTED: [SECTION, 'Gasket weight not counted', 'A gasket with no material density is treated as weightless. Enter its density to include it.'],
  MODEL_SEGMENT_MATERIAL_DENSITY_MISSING: [SECTION, 'Material density unspecified', 'Enter the material density, or verify the density supplied by Weight Defaults for support loads.'],
  MODEL_SEGMENT_FLUID_DENSITY_MISSING: [LOADS, 'Fluid density unspecified', 'Enter the case fluid density, including an explicit zero for an empty line, or verify the configured weight default.'],
  NO_ANALYSIS_RESTRAINTS: [SUPPORT, 'No analysis restraints', 'Assign restraints using the actual support functions and directions for the system.'],
  UNRESTRAINED_SYSTEM: [SUPPORT, 'Piping systems without restraints', 'Locate each system and assign its physical restraints.'],
  NO_VERTICAL_RESTRAINT: [SUPPORT, 'No restraint in the weight direction', 'Review the selected Up axis and which supports carry vertical weight.'],
  ANALYSIS_SOURCE_SUPPORT_CUSTODY: [SOURCE, 'Source support records need review', 'Review the source supports in Sketcher. Confirm their connections and assign the intended analysis restraints.'],
  ANALYSIS_SOURCE_REFERENCE_UNRESOLVED: [SOURCE, 'Unresolved source connections', 'Review the referenced branches and confirm the correct connection in Sketcher.'],
  SOURCE_SUPPORT_FUNCTION_UNRESOLVED: [SOURCE, 'Source support function unresolved', 'Use the source support specification to assign its analysis restraint.'],
  SOURCE_TERMINAL_RESTRAINT_UNRESOLVED: [SOURCE, 'Terminal restraint unresolved', 'Confirm the terminal boundary condition in the source model.'],
  SPRING_RATE_MISSING: [SUPPORT, 'Spring without a rate', 'Enter the spring rate in the support editor, or change the support type.'],
  LOAD_CASE_PRESSURE_ZERO: [LOADS, 'Load cases at zero pressure', 'Set the case pressure in Params, or turn on the imported member inputs.'],
  CODE_ALLOWABLES_INCOMPLETE: [LOADS, 'Code allowable basis incomplete', 'Set the project allowable values and their source in Params.'],
  MATERIAL_CURVE_MISSING: [SECTION, 'Material curve missing', 'Type E and the expansion coefficient for this material in Params, or pick a material the curves have.'],
  MATERIALS_SHARE_ONE_E: [SECTION, 'One E and expansion for mixed materials', 'Check the runs of the other materials separately, or type values in Params that suit the governing run.'],
  CALCULATION_EXCEPTION: [SOLVER, 'Calculation stopped', 'Review the reported error and the current inputs, then rerun.'],
};

const SECTION_FAILURES = new Set(['GC3D_PIPE_SECTION_MISSING', 'GC3D_INVALID_PIPE_SECTION', 'GC3D_EFFECTIVE_WALL_INVALID', 'GC3D_WALL_ADJUSTMENTS_INVALID']);
const FRAME_METHODS = new Set(['FRAME', 'FRAME_PCD', 'LOAD_CASES_PCD', 'FLEX_PCD']);
const PRIORITY = ['DISCONNECTED_RUNS', 'NO_ANALYSIS_RESTRAINTS', 'UNRESTRAINED_SYSTEM', 'GC3D_INVALID_PIPE_SECTION', 'ANALYSIS_SOURCE_REFERENCE_UNRESOLVED'];
const LEVEL_ORDER = { error: 0, warning: 1, info: 2 };
const FRAME_POINT_CUTOFF_MM = 1e-6;
const validPoint = node => Array.isArray(node?.pos) && node.pos.length === 3 && node.pos.every(Number.isFinite);

function fallbackRule(code, stage) {
  const title = code.toLowerCase().replaceAll('_', ' ').replace(/^./, char => char.toUpperCase());
  if (stage === 'Import') return [SOURCE, title, 'Review the source record and its mapped inputs.'];
  if (/SUPPORT|RESTRAINT|LIFTOFF/.test(code)) return [SUPPORT, title, 'Review the restraints and the selected support-load method.'];
  if (/NODE|TOPOLOGY|JUNCTION|CONNECTION|LOOP/.test(code)) return [TOP, title, 'Review the affected geometry and connections.'];
  return [SOLVER, title, 'Review the diagnostic details and the selected calculation method.'];
}

function severity(value) {
  const key = String(value).toLowerCase();
  if (['error', 'fatal', 'block'].includes(key)) return 'error';
  return ['warn', 'warning'].includes(key) ? 'warning' : 'info';
}

function groupDiagnostics(entries, nodes, segments,state) {
  const counts=new Map();for(const m of segments)counts.set(m.id,(counts.get(m.id)??0)+1);
  const ids=new Set([...counts].filter(([,n])=>n===1).map(([id])=>id));
  const groups = new Map();
  const seen = new Set();
  const totals = { error: 0, warning: 0, info: 0 };
  for (const { diagnostic, stage } of entries) {
    const code = diagnostic.code || 'CALCULATION_DIAGNOSTIC';
    const [category, title, action] = Object.hasOwn(RULES, code) ? RULES[code] : fallbackRule(code, stage);
    const evidence = diagnostic.data;
    const id = evidence?.segmentId;
    const node = evidence?.nodeId;
    const location = id && ids.has(id) && code !== 'DUPLICATE_SEGMENT_ID' ? { kind: 'segment', id }
      : node && Object.hasOwn(nodes, node) && validPoint(nodes[node]) ? { kind: 'node', id: node } : undefined;
    const level = severity(diagnostic.severity);
    const message = diagnostic.message || title;
    // The run report incorporates the import and model diagnostics. Keep one occurrence there.
    const identity = JSON.stringify([code, location, message, level, evidence]);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const key = `${stage}:${code}:${level}`;
    if (!groups.has(key)) groups.set(key, { key, code, category, level, stage, title, action, findings: [] });
    const runRevision=state.runActivity?.revision;
    const transfer=state.sketcherInput??state.savedSketcherInput;
    const currency=stage==='Run'?(Number.isSafeInteger(runRevision)?runRevision===state.analysisRevision&&state.inputReceipt?.status!=='stale'?'CURRENT':'HISTORICAL':'UNBOUND')
      : stage==='Import'&&!SOURCE_HOLD_CODES.has(code)&&(state.sketcherOutOfDate||transfer&&Number.isSafeInteger(state.sketchRevision)&&transfer.revision!==state.sketchRevision)?'HISTORICAL':'CURRENT';
    const issue=typedIssue({surface:'3D Calc',code,message,nativeSeverity:level,stage,scope:transfer?.scope??'3D_CALC_MODEL',method:state.calcMethod??null,caseId:evidence?.caseId??null,revision:stage==='Run'?runRevision??null:stage==='Import'?transfer?.revision??null:state.analysisRevision??null,currency,entity:location??null,evidence:evidence??null});
    groups.get(key).findings.push({ message, location, evidence,issue });
    totals[level]++;
  }
  const priority = code => PRIORITY.includes(code) ? PRIORITY.indexOf(code) : PRIORITY.length;
  const issues=[...groups.values()].flatMap(group=>group.findings.map(f=>f.issue));
  return { issues,issueCounts:issueCounts(issues),groups: [...groups.values()].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]
    || priority(a.code) - priority(b.code) || a.category.localeCompare(b.category)), totals };
}

/** Read current input and published results only. The solver and source model have separate owners. */
export function buildErrorCheck(state) {
  const { nodes, segments, fittingData, params, verticalAxis, calcMethod, supportLoadMethod } = state;
  const model = build3DSimplifiedModelContract({ nodes, segments, fittingData, params, verticalAxis });
  const entries = [];
  const add = (diagnostic, stage = 'Model') => entries.push({ diagnostic, stage });
  const issue = (code, level, message, data) => add({ code, severity: level, message, data });
  const lumped = isLumpedMethod(calcMethod);
  const codeStress = isCodeStressMethod(calcMethod);
  const frame = codeStress || FRAME_METHODS.has(supportLoadMethod);
  const validSegments = segments.filter(segment => Object.hasOwn(nodes, segment.startNode) && Object.hasOwn(nodes, segment.endNode));

  const topology = validateSketchTopology(nodes, segments);
  const topologyAliases = new Set([
    'MODEL_SEGMENT_START_NODE_MISSING', 'MODEL_SEGMENT_END_NODE_MISSING', 'MODEL_SEGMENT_ID_MISSING',
  ]);
  const zeroLength = new Set(topology.issues.filter(item => item.code === 'ZERO_LENGTH_SEGMENT').map(item => item.data.segmentId));
  // DISCONNECTED_GROUPS (Sketcher Validate) is reported here as DISCONNECTED_RUNS.
  for (const item of topology.issues) if (item.code !== 'DISCONNECTED_GROUPS') add(item);
  for (const item of validate3DSimplifiedModelContract(model).diagnostics) {
    if (topologyAliases.has(item.code) || (item.code === 'MODEL_SEGMENT_LENGTH_INVALID' && zeroLength.has(item.data?.segmentId))) continue;
    add(item);
  }
  for (const [nodeId, node] of Object.entries(nodes)) {
    if (!validPoint(node)) issue('INVALID_NODE_POSITION', 'error', `Node ${nodeId} requires three finite coordinates in mm.`, { nodeId });
  }

  const connected = connectedNodesById(validSegments);
  const systems = new Map();
  const memberIds = new Set();
  for (const segment of segments) {
    if (segment.id && memberIds.has(segment.id)) issue('DUPLICATE_SEGMENT_ID', 'error', `Member ID ${segment.id} is used more than once.`, { segmentId: segment.id });
    memberIds.add(segment.id);
    const component = connected.get(segment.startNode);
    if (!component || connected.get(segment.endNode) !== component) continue;
    if (!systems.has(component)) systems.set(component, { segmentId: segment.id, nodeCount: component.size, memberCount: 0, supports: 0, verticalSupports: 0 });
    systems.get(component).memberCount++;
  }
  for (const support of model.supports) {
    const system = systems.get(connected.get(support.nodeId));
    if (system && (Object.values(support.restraint).some(Boolean) || support.spring_N_per_mm > 0 || (frame && support.type === 'anchor'))) system.supports++;
    if (system && support.restraint[verticalAxis.toLowerCase()] === true) system.verticalSupports++;
  }
  const supporters = [...systems.values()].reduce((sum, system) => sum + system.supports, 0);
  for (const system of systems.values()) {
    const detail = `${system.memberCount} members and ${system.nodeCount} nodes, starting at ${system.segmentId}.`;
    if (systems.size > 1) issue('DISCONNECTED_RUNS', codeStress ? 'warning' : 'error',
      `${systems.size} separate piping systems. ${detail}${codeStress ? ' The accompanying per-leg screen needs a single system.' : ''}`, system);
    if (!system.supports) issue(supporters ? 'UNRESTRAINED_SYSTEM' : 'NO_ANALYSIS_RESTRAINTS', frame ? 'error' : 'warning',
      `No active analysis restraint in this system. ${detail}`, system);
    if (supportLoadMethod === 'THREE_MOMENT' && system.supports && !system.verticalSupports) {
      issue('NO_VERTICAL_RESTRAINT', 'warning', `No restraint holds ${verticalAxis} for the three-moment weight calculation. ${detail}`, system);
    }
  }
  if (topology.ok && systems.size === 1 && !lumped) {
    for (const item of classifySolverTopology({ nodes, segments }).diagnostics) {
      add(codeStress ? { ...item, severity: 'warning' } : item);
    }
  }
  if (lumped && segments.length) {
    const adapted = lumpedSettingsFrom3DCalc({ segments, params, methodId: calcMethod, frictionFactor: state.frictionFactor, ignoreShortDrops: state.ignoreShortDrops });
    const route = adapted.ok && Object.values(nodes).every(validPoint) ? gc3dToLumpedRoute({ nodes, segments }, adapted.settings) : adapted;
    if (!route.ok) issue(route.code, 'error', route.message);
  }
  if (!lumped) {
    for (const segment of segments) {
      const section = resolveEffectivePipeSection(segment, params);
      if (!section.ok && !zeroLength.has(segment.id) && SECTION_FAILURES.has(section.code)) {
        add({ ...section, severity: codeStress ? 'warning' : 'error' });
      }
    }
  }
  if (frame) {
    const { segments: frameMembers } = state.weightDefaults?.enabled ? applyWeightDefaults(model, state.weightDefaults).model : model;
    for (const { id, pipe, startNode, endNode } of frameMembers) {
      const a = nodes[startNode], b = nodes[endNode];
      if (!validPoint(a) || !validPoint(b)) continue;
      const length = Math.hypot(...a.pos.map((value, index) => value - b.pos[index]));
      // Frame input collapses point components before section properties are evaluated.
      if (length <= FRAME_POINT_CUTOFF_MM || circularSection({ od: pipe.od_mm, wall: pipe.wall_mm })) continue;
      issue('FRAME_PIPE_SECTION_INVALID', 'error', `The frame cannot use the section assigned to ${id}.`,
        { segmentId: id, od_mm: pipe.od_mm, wall_mm: pipe.wall_mm });
    }
  }
  // WT-01 S-14: a spring with no rate is held rigid by the frame and load-case methods, which can
  // lock a leg's thermal growth and give a false stress peak.
  for (const support of model.supports) {
    if (String(support.type).toLowerCase() !== 'spring' || support.spring_N_per_mm > 0) continue;
    issue('SPRING_RATE_MISSING', frame ? 'error' : 'warning',
      `Support ${support.id} at ${support.nodeId} is a spring with no rate.${frame ? ' The frame and load-case methods hold it rigid, which can lock thermal growth.' : ''}`,
      { nodeId: support.nodeId, supportId: support.id });
  }
  const invalidSprings = new Set(invalidSpringSupports(model).map(s => s.id));
  for (const support of model.supports.filter(s => invalidSprings.has(s.id))) {
    issue('SPRING_INPUT_INVALID', 'error', `Spring ${support.id} requires a positive finite rate and nonnegative finite installed upward preload when those values are supplied.`,
      {nodeId:support.nodeId,supportId:support.id});
  }
  // WT-01 SP-06: a spring with a rate but no installed load carries nothing until the pipe moves.
  for (const support of model.supports) {
    if (String(support.type).toLowerCase() !== 'spring' || !(support.spring_N_per_mm > 0) || support.spring_preload_N != null || invalidSprings.has(support.id)) continue;
    issue('SPRING_PRELOAD_MISSING', 'info',
      `Spring ${support.id} at ${support.nodeId} has no installed load, so in the frame and load-case methods it carries weight only as it deflects; its share moves to the nearby supports. Use "Set to carry the weight" in the support editor.`,
      { nodeId: support.nodeId, supportId: support.id });
  }
  // WT-01 S-13: the PCD load cases and the flange check run at the case pressure.
  const casePressure = Number(state.loadCases?.pressure?.value) || 0;
  const declared = segments.map(segment => Number(segment.designPressure_barg ?? segment.operating?.designPressure_barg)).filter(value => value > 0);
  const pcdCases = codeStress || ['LOAD_CASES_PCD', 'FLEX_PCD', 'FRAME_PCD'].includes(supportLoadMethod) || segments.some(segment => String(segment.type).toUpperCase() === 'FLANGE');
  if (pcdCases && casePressure === 0 && state.loadCases?.useMemberProcess !== true && declared.length) {
    issue('LOAD_CASE_PRESSURE_ZERO', 'warning',
      `The load cases run at 0 pressure, but ${declared.length} member(s) declare a design pressure up to ${Math.max(...declared)} barg.`, { members: declared.length });
  }
  if (codeStress || supportLoadMethod === 'LOAD_CASES_PCD' || supportLoadMethod === 'FLEX_PCD') {
    const basis = codeAllowables(params, state.codeBasis);
    if (!basis.ready) issue('CODE_ALLOWABLES_INCOMPLETE', 'warning', `Code ratios require ${basis.missing.join(' and ')}.`);
  }
  // S5a: E and alpha come from the first pipe's material curves and serve the whole model.
  const basis = readMaterialBasis(params?.materialBasis);
  for (const message of basis?.warnings ?? []) issue('MATERIAL_CURVE_MISSING', 'warning', message);
  const materials = new Map(segments.filter((s) => s.material).map((s) => [materialCurveKey(s.material) ?? s.material, s.material]));
  if (basis && materials.size > 1 && state.loadCases?.useMemberProcess !== true) {
    issue('MATERIALS_SHARE_ONE_E', 'warning', `The model has ${materials.size} materials (${[...materials.values()].join(', ')}), but every member uses the E and expansion of ${basis.material}.`);
  }
  for (const item of state.importDiagnostics ?? []) add(item, 'Import');
  // Persistent source/physical-mechanics HOLD remains visible even if older
  // import diagnostics were cleared. Preserve native warning totals separately.
  const existingHolds=new Set(entries.filter(e=>SOURCE_HOLD_CODES.has(e.diagnostic.code)||e.diagnostic.severity==='error').map(e=>e.diagnostic.message));
  for(const message of authoredMechanicsHolds(state))if(!existingHolds.has(message))add({code:'SOURCE_CUSTODY_HOLD',severity:'error',message},'Import');
  if (state.runActivity?.status === 'failed') add({ code: 'CALCULATION_EXCEPTION', severity: 'error', message: state.runActivity.message }, 'Run');
  if (state.runActivity?.status === 'done') {
    const known = new Set(entries.filter(({ stage }) => stage === 'Model').map(({ diagnostic }) => JSON.stringify([diagnostic.code, diagnostic.data?.segmentId, diagnostic.data?.nodeId])));
    if (systems.size > 1) known.add(JSON.stringify(['DISCONNECTED_RUNS', undefined, undefined]));
    const diagnostics = [...(state.solverDiagnostics ?? []), ...(state.supportLoads?.diagnostics ?? [])];
    for (const item of diagnostics) {
      if (!known.has(JSON.stringify([item.code, item.data?.segmentId, item.data?.nodeId]))) add(item, 'Run');
    }
    if (state.codeStress?.message) add({ code: 'CODE_STRESS_RESULT', severity: 'warning', message: state.codeStress.message }, 'Run');
    if (state.flangeChecks?.message && !state.flangeChecks.pending) add({ code: 'FLANGE_CHECK_RESULT', severity: 'warning', message: state.flangeChecks.message }, 'Run');
  }

  const transfer = state.sketcherInput;
  const upstreamChanged = transfer && Number.isSafeInteger(state.sketchRevision) && transfer.revision !== state.sketchRevision;
  const scopeLabel = transfer
    ? `Sketch revision ${transfer.revision} · ${transfer.scope === 'FULL_MODEL' ? 'Full model' : 'Connected selection'}${upstreamChanged ? ' · Upstream sketch changed' : ''}`
    : 'Current 3D Calc model';
  const running = state.runActivity?.status === 'running' || state.supportLoads?.pending || state.codeStress?.status === 'running'
    || state.flangeChecks?.pending || state.solverDiagnostics?.some(item => item.code === 'NOZZLE_LOADS_RUNNING');
  return {
    schemaVersion: '3d-calc-error-check-v1',
    ...groupDiagnostics(entries, nodes, segments,state),
    scopeLabel,
    calculationLabel: CALC_METHODS.find(item => item.id === calcMethod)?.label ?? calcMethod,
    supportMethodLabel: SUPPORT_LOAD_METHODS.find(item => item.id === supportLoadMethod)?.label ?? supportLoadMethod,
    analysisRevision: state.analysisRevision,
    runStatus: running ? 'Running' : state.overallResult ?? 'Not run',
    model: { nodes: Object.keys(nodes).length, members: segments.length, systems: systems.size, activeRestraints: supporters },
  };
}
