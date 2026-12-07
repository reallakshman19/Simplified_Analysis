import { CANONICAL_GEOMETRY_SCHEMA_VERSION } from '../../core/geometry/geometryTypes.js';
import { validateCanonicalGeometry } from '../../core/geometry/validateCanonicalGeometry.js';
import { semanticHash } from '../../benchmarking/tabBenchmarkContracts.js';
import {
  DEFAULT_ENGINEERING_SETTINGS,
  REPORT_TIMESTAMP_POLICIES,
  hashEngineeringSettings,
  normalizeEngineeringDefaults,
} from '../../data/engineeringDefaults/defaults.js';
import { resolveEngineeringSettings } from '../../core/settings/resolveEngineeringSettings.js';
import { prepareImported2D } from '../solver/imported2DWorkflow.js';
import { normalizeRvmSelectedGeometryWorkspacePackage, RVM_SELECTED_GEOMETRY_WORKSPACE_PACKAGE_SCHEMA } from '../workspace/rvmSelectedGeometryWorkspace.js';
import { PIPE_RACK_STATE_SCHEMA_VERSION } from '../../piperack/store/usePipeRackStore.js';
import { REPORT_ISSUE_STATUS, REPORT_ISSUE_TYPE } from '../../reporting/reportIssueWorkflow.js';

export const PIPE_SOLVER_PROJECT_SCHEMA_VERSION = 'pipe-solver-project-v1';

export const PIPE_SOLVER_PROJECT_VARIANTS = Object.freeze([
  'workspace',
  'manual-2d',
  'imported-2d',
  '3d',
  'standalone-rack',
  'nested-rack',
  'equipment',
  'spatial-frame',
]);

export const PIPE_SOLVER_VALID_SUBTABS = Object.freeze([
  'workspace',
  '2d',
  '3d',
  'piperack',
  'equipment',
  'spatial-frame',
  'config',
  'debug',
]);

export const PIPE_SOLVER_VALID_METHODOLOGIES = Object.freeze(['GUIDED_CANTILEVER', '2D_BUNDLE']);
// Project files saved before the method was renamed (2026-12-07) carry the old ID; read them as GUIDED_CANTILEVER.
const LEGACY_METHODOLOGY_IDS = Object.freeze({ FLUOR: 'GUIDED_CANTILEVER' });
export const PIPE_SOLVER_VALID_2D_SHAPES = Object.freeze(['L-Shape', 'Z-Shape', 'U-Loop']);

export const PIPE_SOLVER_PROJECT_TOP_FIELDS = Object.freeze([
  'schemaVersion',
  'projectVariant',
  'activeSubTab',
  'methodology',
  'settings',
  'geometry',
  'extended',
  'imported2D',
  'pipeRack',
  'workspace',
  'reportEvidence',
]);

export const PROJECT_EXTENDED_FIELDS = Object.freeze([
  'manual2DProfile',
  'nodes',
  'segments',
  'anchors',
  'inputs',
  'vessel',
  'boundaryMovement',
  'constraints',
  'importSummary',
  'importDiagnostics',
  'importedCanonicalGeometry',
  'engineeringProject',
  'legacyOverrides',
]);

export const PROJECT_IMPORTED_2D_FIELDS = Object.freeze([
  'analysisPayload',
  'anchors',
  'specConfirmed',
]);

export const PROJECT_PIPERACK_FIELDS = Object.freeze([
  'schemaVersion',
  'globalSettings',
  'structuralSettings',
  'lines',
  'sectionLayout',
]);

export const PROJECT_REPORT_REVISION_FIELDS = Object.freeze([
  'schemaVersion',
  'revisionId',
  'runId',
  'sequence',
  'issueStatus',
  'issueType',
  'title',
  'moduleId',
  'methodId',
  'settingsHash',
  'reportStableHash',
  'inputHash',
  'calculationStatus',
  'unitSystem',
  'reviewerChecker',
]);

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const CANONICAL_UNITS = ['mm', 'm', 'in', 'ft'];
const clone = (value) => (value === undefined ? undefined : structuredClone(value));

function assertPlainObject(value, label) {
  if (!isPlainObject(value)) {
    throw new Error(`${label} must be a JSON object.`);
  }
  return value;
}

function assertPositiveFinite(value, label) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a finite number greater than zero.`);
  }
  return value;
}

function assertNonNegativeFinite(value, label) {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be a finite non-negative number.`);
  }
  return value;
}

function assertFinite(value, label) {
  if (!Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  return value;
}

function validateSequence(value, label, minimum = 0) {
  if (!Number.isSafeInteger(value) || !Number.isSafeInteger(value + 1) || value < minimum) {
    throw new Error(`${label} must be a safe integer of at least ${minimum}.`);
  }
  return value;
}

export function computeProjectInputHash(input) {
  if (!input || typeof input !== 'object') return null;
  return semanticHash(input).replace('fnv1a32-', 'project-input-v1-');
}

export function detectPipeSolverProjectVariant(options = {}) {
  const activeSubTab = typeof options === 'string'
    ? options
    : (options?.activeSubTab
      ?? options?.subtab
      ?? options?.subTab
      ?? options?.extended?.activeSubTab
      ?? options?.extended?.subtab
      ?? options?.extended?.subTab);
  const analysisPayload = typeof options === 'object' && options !== null
    ? (options.analysisPayload ?? options.analysis?.analysisPayload ?? null)
    : null;
  const pipeRackLines = typeof options === 'object' && options !== null
    ? (options.pipeRackLines ?? options.piperack?.lines ?? null)
    : null;
  if (activeSubTab === 'workspace') return 'workspace';
  if (activeSubTab === '2d') {
    return analysisPayload?.schemaVersion === 'simplified-2d-v1' ? 'imported-2d' : 'manual-2d';
  }
  if (activeSubTab === '3d') return '3d';
  if (activeSubTab === 'equipment' || activeSubTab === 'spatial-frame') return activeSubTab;
  if (activeSubTab === 'piperack') {
    return Array.isArray(pipeRackLines) && pipeRackLines.length <= 1 ? 'standalone-rack' : 'nested-rack';
  }
  if (activeSubTab === 'config' || activeSubTab === 'debug') return null;
  if (analysisPayload?.schemaVersion === 'simplified-2d-v1') return 'imported-2d';
  if (Array.isArray(pipeRackLines) && pipeRackLines.length > 1) return 'nested-rack';
  return 'manual-2d';
}

function validateAndNormalizeSettings(rawSettings) {
  assertPlainObject(rawSettings, 'settings');
  const unitRaw = rawSettings.projectUnitSystem;
  if (unitRaw !== undefined && !['imperial', 'metric', 'si'].includes(String(unitRaw).toLowerCase())) {
    throw new Error(`Unsupported settings.projectUnitSystem: ${String(unitRaw)}.`);
  }
  if (
    rawSettings.reportTimestampPolicy !== undefined &&
    !REPORT_TIMESTAMP_POLICIES.includes(rawSettings.reportTimestampPolicy)
  ) {
    throw new Error(`Unsupported settings.reportTimestampPolicy: ${String(rawSettings.reportTimestampPolicy)}.`);
  }
  if (rawSettings.allowableStressPsi !== undefined) assertPositiveFinite(rawSettings.allowableStressPsi, 'settings.allowableStressPsi');
  if (rawSettings.defaultInstallTemp_F !== undefined) assertFinite(rawSettings.defaultInstallTemp_F, 'settings.defaultInstallTemp_F');
  if (rawSettings.defaultOperateTemp_F !== undefined) assertFinite(rawSettings.defaultOperateTemp_F, 'settings.defaultOperateTemp_F');
  if (rawSettings.corrosionAllowance_in !== undefined) assertNonNegativeFinite(rawSettings.corrosionAllowance_in, 'settings.corrosionAllowance_in');
  if (rawSettings.millTolerance_pct !== undefined) {
    const tol = assertNonNegativeFinite(rawSettings.millTolerance_pct, 'settings.millTolerance_pct');
    if (tol >= 100) throw new Error('settings.millTolerance_pct must be below 100.');
  }
  if (rawSettings.defaultSpacingFt !== undefined) assertPositiveFinite(rawSettings.defaultSpacingFt, 'settings.defaultSpacingFt');
  if (rawSettings.rackFrictionFactor !== undefined) assertNonNegativeFinite(rawSettings.rackFrictionFactor, 'settings.rackFrictionFactor');
  if (rawSettings.rackSpacingMargin !== undefined) assertNonNegativeFinite(rawSettings.rackSpacingMargin, 'settings.rackSpacingMargin');
  if (rawSettings.shortDropLimit_ft !== undefined) assertNonNegativeFinite(rawSettings.shortDropLimit_ft, 'settings.shortDropLimit_ft');

  const resolved = resolveEngineeringSettings(rawSettings);
  const plainDefaults = normalizeEngineeringDefaults(resolved);
  return {
    ...plainDefaults,
    displayUnitSystem: resolved.displayUnitSystem,
    settingsHash: hashEngineeringSettings(plainDefaults),
  };
}

function validateNodesAndSegments(nodes, segments, labelPrefix) {
  if (!Array.isArray(nodes) || !Array.isArray(segments)) {
    throw new Error(`${labelPrefix} nodes and segments must be arrays.`);
  }
  const nodeIds = new Set();
  for (let i = 0; i < nodes.length; i += 1) {
    const node = assertPlainObject(nodes[i], `${labelPrefix}.nodes[${i}]`);
    if (typeof node.id !== 'string' || !node.id.trim()) {
      throw new Error(`${labelPrefix}.nodes[${i}].id must be a non-empty string.`);
    }
    if (nodeIds.has(node.id)) {
      throw new Error(`Duplicate node ID "${node.id}" in ${labelPrefix}.`);
    }
    assertFinite(node.x, `${labelPrefix}.nodes[${i}].x`);
    assertFinite(node.y, `${labelPrefix}.nodes[${i}].y`);
    assertFinite(node.z, `${labelPrefix}.nodes[${i}].z`);
    nodeIds.add(node.id);
  }
  const segIds = new Set();
  for (let i = 0; i < segments.length; i += 1) {
    const seg = assertPlainObject(segments[i], `${labelPrefix}.segments[${i}]`);
    if (typeof seg.id !== 'string' || !seg.id.trim()) {
      throw new Error(`${labelPrefix}.segments[${i}].id must be a non-empty string.`);
    }
    if (segIds.has(seg.id)) {
      throw new Error(`Duplicate segment ID "${seg.id}" in ${labelPrefix}.`);
    }
    if (!nodeIds.has(seg.startNodeId) || !nodeIds.has(seg.endNodeId)) {
      throw new Error(`${labelPrefix}.segments[${i}] references unknown node ID (${seg.startNodeId} -> ${seg.endNodeId}).`);
    }
    segIds.add(seg.id);
  }
  return nodeIds;
}

function validateProjectGeometry(geometry, label) {
  assertPlainObject(geometry, label);
  if (geometry.schemaVersion !== CANONICAL_GEOMETRY_SCHEMA_VERSION) {
    throw new Error(`${label} must use ${CANONICAL_GEOMETRY_SCHEMA_VERSION}.`);
  }
  if (!CANONICAL_UNITS.includes(geometry.unit)) {
    throw new Error(`${label}.unit must be mm, m, in, or ft.`);
  }
  validateNodesAndSegments(geometry.nodes, geometry.segments, label);
  const check = validateCanonicalGeometry(geometry, { requireKnownUnit: true });
  if (!check.ok) throw new Error(`${label}: ${check.errors[0].message}`);
}

function validateExtendedSection(rawExtended, fallbackSettings) {
  const ext = assertPlainObject(rawExtended, 'extended');
  const profile = assertPlainObject(ext.manual2DProfile, 'extended.manual2DProfile');
  if (!PIPE_SOLVER_VALID_2D_SHAPES.includes(profile.shape)) {
    throw new Error(`Unsupported extended.manual2DProfile.shape: ${String(profile.shape)}.`);
  }
  const geom = assertPlainObject(profile.geometry, 'extended.manual2DProfile.geometry');
  const requiredDimensions = {
    'L-Shape': ['Vx', 'Vy'],
    'Z-Shape': ['Vx1', 'Vx2', 'Vy'],
    'U-Loop': ['L', 'W', 'H'],
  }[profile.shape];
  for (const key of requiredDimensions) {
    if (!Object.hasOwn(geom, key)) throw new Error(`extended.manual2DProfile.geometry.${key} is required.`);
  }
  for (const key of ['Vx', 'Vy', 'Vx1', 'Vx2', 'L', 'W', 'H']) {
    if (geom[key] !== undefined) assertFinite(geom[key], `extended.manual2DProfile.geometry.${key}`);
  }

  const nodeIds = validateNodesAndSegments(ext.nodes, ext.segments, 'extended');
  const anchors = assertPlainObject(ext.anchors ?? { anchor1: null, anchor2: null }, 'extended.anchors');
  const anchor1 = anchors.anchor1 || null;
  const anchor2 = anchors.anchor2 || null;
  if (anchor1 !== null && !nodeIds.has(anchor1)) {
    throw new Error(`extended.anchors.anchor1 ("${anchor1}") does not reference any node in extended.nodes.`);
  }
  if (anchor2 !== null && !nodeIds.has(anchor2)) {
    throw new Error(`extended.anchors.anchor2 ("${anchor2}") does not reference any node in extended.nodes.`);
  }
  if (anchor1 !== null && anchor2 !== null && anchor1 === anchor2) {
    throw new Error('extended.anchors.anchor1 and anchor2 must refer to distinct nodes.');
  }

  const inputs = assertPlainObject(ext.inputs, 'extended.inputs');
  if (typeof inputs.material !== 'string' || !inputs.material.trim()) {
    throw new Error('extended.inputs.material must be a non-empty string.');
  }
  assertPositiveFinite(inputs.pipeSize, 'extended.inputs.pipeSize');
  if (typeof inputs.schedule !== 'string' || !inputs.schedule.trim()) {
    throw new Error('extended.inputs.schedule must be a non-empty string.');
  }
  assertFinite(inputs.tInstall ?? fallbackSettings.defaultInstallTemp_F ?? 70, 'extended.inputs.tInstall');
  assertFinite(inputs.tOperate, 'extended.inputs.tOperate');
  assertNonNegativeFinite(inputs.frictionFactor ?? fallbackSettings.rackFrictionFactor, 'extended.inputs.frictionFactor');
  assertNonNegativeFinite(inputs.corrosionAllowance ?? 0, 'extended.inputs.corrosionAllowance');
  const millTol = assertNonNegativeFinite(inputs.millTolerance ?? 0, 'extended.inputs.millTolerance');
  if (millTol >= 100) throw new Error('extended.inputs.millTolerance must be below 100.');

  const vessel = assertPlainObject(ext.vessel, 'extended.vessel');
  for (const key of ['vesselOD', 'vesselThk', 'nozzleRad', 'momentArm']) {
    if (vessel[key] !== undefined) assertNonNegativeFinite(vessel[key], `extended.vessel.${key}`);
  }
  if (vessel.designPress != null) assertNonNegativeFinite(vessel.designPress, 'extended.vessel.designPress');
  if (vessel.flangeClass !== undefined) assertPositiveFinite(vessel.flangeClass, 'extended.vessel.flangeClass');
  if (vessel.flangeCheckApplicable !== undefined && typeof vessel.flangeCheckApplicable !== 'boolean') {
    throw new Error('extended.vessel.flangeCheckApplicable must be a boolean.');
  }
  if (vessel.F_M != null) assertPositiveFinite(vessel.F_M, 'extended.vessel.F_M');
  if (vessel.vendorNozzleLoads != null) {
    const loads = assertPlainObject(vessel.vendorNozzleLoads, 'extended.vessel.vendorNozzleLoads');
    for (const key of ['F_r', 'M_l', 'M_c']) {
      if (loads[key] != null) assertFinite(loads[key], `extended.vessel.vendorNozzleLoads.${key}`);
    }
  }

  const boundary = assertPlainObject(ext.boundaryMovement ?? { x: 0, y: 0, z: 0 }, 'extended.boundaryMovement');
  for (const axis of ['x', 'y', 'z']) {
    assertFinite(boundary[axis] ?? 0, `extended.boundaryMovement.${axis}`);
  }

  const constraints = assertPlainObject(ext.constraints ?? { maxStress: fallbackSettings.allowableStressPsi }, 'extended.constraints');
  assertPositiveFinite(constraints.maxStress, 'extended.constraints.maxStress');

  if (ext.importedCanonicalGeometry != null) {
    validateProjectGeometry(ext.importedCanonicalGeometry, 'extended.importedCanonicalGeometry');
  }

  return clone({
    manual2DProfile: { shape: profile.shape, geometry: geom },
    nodes: ext.nodes,
    segments: ext.segments,
    anchors: { anchor1, anchor2 },
    inputs: {
      material: inputs.material,
      pipeSize: Number(inputs.pipeSize),
      schedule: String(inputs.schedule),
      tInstall: inputs.tInstall ?? fallbackSettings.defaultInstallTemp_F ?? 70,
      tOperate: Number(inputs.tOperate),
      frictionFactor: inputs.frictionFactor ?? fallbackSettings.rackFrictionFactor,
      corrosionAllowance: inputs.corrosionAllowance ?? 0,
      millTolerance: millTol,
    },
    vessel: {
      vesselOD: vessel.vesselOD ?? 0,
      vesselThk: vessel.vesselThk ?? 0,
      nozzleRad: vessel.nozzleRad ?? 0,
      designPress: vessel.designPress ?? null,
      flangeClass: vessel.flangeClass ?? 150,
      momentArm: vessel.momentArm ?? 0,
      ...(vessel.vendorNozzleLoads !== undefined ? { vendorNozzleLoads: clone(vessel.vendorNozzleLoads) } : {}),
      ...(vessel.flangeCheckApplicable !== undefined ? { flangeCheckApplicable: vessel.flangeCheckApplicable } : {}),
      ...(vessel.F_M !== undefined ? { F_M: vessel.F_M } : {}),
    },
    boundaryMovement: {
      x: Number(boundary.x ?? 0),
      y: Number(boundary.y ?? 0),
      z: Number(boundary.z ?? 0),
    },
    constraints: {
      maxStress: Number(constraints.maxStress),
    },
    importSummary: ext.importSummary ? clone(ext.importSummary) : null,
    importDiagnostics: Array.isArray(ext.importDiagnostics) ? clone(ext.importDiagnostics) : [],
    importedCanonicalGeometry: ext.importedCanonicalGeometry ? clone(ext.importedCanonicalGeometry) : null,
    engineeringProject: ext.engineeringProject != null ? validateEngineeringProject(ext.engineeringProject) : null,
    legacyOverrides: Array.isArray(ext.legacyOverrides)?ext.legacyOverrides.filter(k=>typeof k==='string'):[],
  });
}

// Optional extension: preserve the actual engineering input basis, not solver caches.
function validateEngineeringProject(raw) {
  const p=assertPlainObject(raw,'extended.engineeringProject');
  if(p.geometry!=null)validateProjectGeometry(p.geometry,'extended.engineeringProject.geometry');
  if(p.frameSettings!=null)assertPlainObject(p.frameSettings,'extended.engineeringProject.frameSettings');
  if(p.equipment!=null)assertPlainObject(p.equipment,'extended.engineeringProject.equipment');
  return clone(p);
}

function validateImported2DSection(rawImported2D, projectVariant) {
  const sec = assertPlainObject(rawImported2D ?? { analysisPayload: null, anchors: { anchor1: '', anchor2: '' }, specConfirmed: false }, 'imported2D');
  const payload = sec.analysisPayload ?? null;
  if (projectVariant === 'imported-2d' && !payload) {
    throw new Error('imported2D.analysisPayload is required for projectVariant "imported-2d".');
  }
  const anchors = assertPlainObject(sec.anchors ?? { anchor1: '', anchor2: '' }, 'imported2D.anchors');
  const { anchor1 = '', anchor2 = '' } = anchors;
  if (typeof anchor1 !== 'string' || typeof anchor2 !== 'string') {
    throw new Error('Imported 2D anchors must be endpoint IDs or empty strings.');
  }
  if (typeof sec.specConfirmed !== 'boolean') {
    throw new Error('imported2D.specConfirmed must be a boolean.');
  }
  if (payload === null) {
    if (anchor1 || anchor2 || sec.specConfirmed) throw new Error('Imported 2D anchors and confirmation require a source route.');
  } else {
    assertPlainObject(payload, 'imported2D.analysisPayload');
    if (payload.schemaVersion !== 'simplified-2d-v1') {
      throw new Error(`Unsupported imported2D.analysisPayload.schemaVersion: ${String(payload.schemaVersion)}.`);
    }
    if (!['XY', 'XZ', 'YZ'].includes(payload.plane ?? 'XY')) {
      throw new Error('Imported 2D route must use an axis-aligned drafting plane.');
    }
    const geometry = payload.sourceGeometry || payload.canonicalGeometry;
    validateProjectGeometry(geometry, 'imported2D source geometry');
    if (payload.designTemperature_F != null) assertFinite(payload.designTemperature_F, 'imported2D.designTemperature_F');
    if (anchor1 || anchor2 || sec.specConfirmed) {
      const route = prepareImported2D(geometry, payload.plane);
      if (!route.ok) throw new Error(`Invalid imported 2D selection: ${route.reason}`);
      const endpoints = new Set(route.anchorOptions.map(node => node.id));
      for (const anchor of [anchor1, anchor2]) {
        if (anchor && !endpoints.has(anchor)) throw new Error(`Imported 2D anchor ${anchor} is not a route endpoint.`);
      }
      if (anchor1 && anchor1 === anchor2) throw new Error('Imported 2D anchors must be distinct.');
    }
  }

  return clone({
    analysisPayload: payload,
    anchors: { anchor1, anchor2 },
    specConfirmed: sec.specConfirmed,
  });
}

function validatePipeRackSection(rawRack, projectVariant) {
  const rack = assertPlainObject(rawRack, 'pipeRack');
  if (rack.schemaVersion && rack.schemaVersion !== PIPE_RACK_STATE_SCHEMA_VERSION) {
    throw new Error(`Unsupported pipeRack.schemaVersion: ${String(rack.schemaVersion)}.`);
  }
  const gs = assertPlainObject(rack.globalSettings, 'pipeRack.globalSettings');
  assertPositiveFinite(gs.anchorDistanceFt, 'pipeRack.globalSettings.anchorDistanceFt');
  assertPositiveFinite(gs.defaultSpacingFt, 'pipeRack.globalSettings.defaultSpacingFt');
  assertPositiveFinite(gs.allowableStressPsi, 'pipeRack.globalSettings.allowableStressPsi');
  if (gs.expansionLengthFactor !== undefined) {
    const factor = assertPositiveFinite(gs.expansionLengthFactor, 'pipeRack.globalSettings.expansionLengthFactor');
    if (factor > 1) throw new Error('pipeRack.globalSettings.expansionLengthFactor must not exceed 1.');
  }

  const ss = assertPlainObject(rack.structuralSettings, 'pipeRack.structuralSettings');
  assertNonNegativeFinite(ss.bowingMultiplier ?? 0.15, 'pipeRack.structuralSettings.bowingMultiplier');
  validateSequence(ss.numTiers, 'pipeRack.structuralSettings.numTiers', 1);
  const elevations = assertPlainObject(ss.tierElevations_mm ?? {}, 'pipeRack.structuralSettings.tierElevations_mm');
  for (const [tier, elevation] of Object.entries(elevations)) {
    validateSequence(Number(tier), `pipeRack tier "${tier}"`, 1);
    assertFinite(elevation, `pipeRack tier ${tier} elevation`);
  }

  if (!Array.isArray(rack.lines)) {
    throw new Error('pipeRack.lines must be an array.');
  }
  if (projectVariant === 'standalone-rack' && rack.lines.length !== 1) {
    throw new Error('Project variant "standalone-rack" must contain exactly one rack line.');
  }
  if (projectVariant === 'nested-rack' && rack.lines.length < 2) {
    throw new Error('Project variant "nested-rack" must contain at least two rack lines.');
  }

  const lineIds = new Set();
  rack.lines.forEach((line, index) => {
    const item = assertPlainObject(line, `pipeRack.lines[${index}]`);
    if (typeof item.id !== 'string' || !item.id.trim()) {
      throw new Error(`pipeRack.lines[${index}].id must be a non-empty string.`);
    }
    if (lineIds.has(item.id)) {
      throw new Error(`Duplicate pipe rack line ID "${item.id}".`);
    }
    assertPositiveFinite(item.sizeNps, `pipeRack.lines[${index}].sizeNps`);
    if (typeof item.material !== 'string' || !item.material.trim()) {
      throw new Error(`pipeRack.lines[${index}].material must be a non-empty string.`);
    }
    assertFinite(item.tOperate, `pipeRack.lines[${index}].tOperate`);
    if (item.tier !== undefined) {
      validateSequence(item.tier, `pipeRack.lines[${index}].tier`, 1);
      if (item.tier > ss.numTiers) throw new Error(`Rack line ${item.id} references unavailable tier ${item.tier}.`);
    }
    lineIds.add(item.id);
  });

  if (rack.sectionLayout !== null && rack.sectionLayout !== undefined && !isPlainObject(rack.sectionLayout)) {
    throw new Error('pipeRack.sectionLayout must be an object or null.');
  }

  return clone({
    schemaVersion: PIPE_RACK_STATE_SCHEMA_VERSION,
    globalSettings: {
      ...gs,
      anchorDistanceFt: Number(gs.anchorDistanceFt),
      defaultSpacingFt: Number(gs.defaultSpacingFt),
      allowableStressPsi: Number(gs.allowableStressPsi),
      ...(gs.expansionLengthFactor !== undefined ? { expansionLengthFactor: Number(gs.expansionLengthFactor) } : {}),
    },
    structuralSettings: ss,
    lines: rack.lines,
    sectionLayout: rack.sectionLayout ?? null,
  });
}

function validateReportEvidenceSection(rawEvidence) {
  const evidence = assertPlainObject(
    rawEvidence ?? { reportHistory: [], lastReportContextMeta: null, reportContextSequence: 0, reportRevisionSequence: 0 },
    'reportEvidence'
  );
  if (!Array.isArray(evidence.reportHistory)) {
    throw new Error('reportEvidence.reportHistory must be an array.');
  }

  const seenRevisions = new Set();
  const validStatuses = new Set(Object.values(REPORT_ISSUE_STATUS));
  const validTypes = new Set(Object.values(REPORT_ISSUE_TYPE));
  let maxRevisionSeq = 0;
  let maxRunSeq = 0;

  const validatedHistory = evidence.reportHistory.map((rawRev, index) => {
    const rev = assertPlainObject(rawRev, `reportEvidence.reportHistory[${index}]`);
    for (const key of ['revisionId', 'runId', 'methodId', 'title']) {
      if (typeof rev[key] !== 'string' || !rev[key].trim()) {
        throw new Error(`reportEvidence.reportHistory[${index}].${key} must be a non-empty string.`);
      }
    }
    if (seenRevisions.has(rev.revisionId)) {
      throw new Error(`Duplicate saved revisionId "${rev.revisionId}" in reportEvidence.reportHistory.`);
    }
    seenRevisions.add(rev.revisionId);

    if (!validStatuses.has(rev.issueStatus)) {
      throw new Error(`Invalid issueStatus "${String(rev.issueStatus)}" on saved revision ${rev.revisionId}.`);
    }
    if (rev.issueType !== undefined && !validTypes.has(rev.issueType)) {
      throw new Error(`Invalid issueType "${String(rev.issueType)}" on saved revision ${rev.revisionId}.`);
    }
    if (typeof rev.markdown !== 'string') {
      throw new Error(`Saved revision ${rev.revisionId} must carry its rendered markdown content.`);
    }

    if (rev.reviewerChecker != null) {
      const reviewers = assertPlainObject(rev.reviewerChecker, `Saved revision ${rev.revisionId} reviewers`);
      for (const key of ['preparedBy', 'checkedBy', 'approvedBy', 'checkerNotes']) {
        if (reviewers[key] != null && typeof reviewers[key] !== 'string') {
          throw new Error(`Saved revision ${rev.revisionId} has invalid ${key}.`);
        }
      }
    }
    if (rev.jsonSnapshot != null) {
      const snapshot = assertPlainObject(rev.jsonSnapshot, `Saved revision ${rev.revisionId} snapshot`);
      for (const key of ['revisionId', 'runId']) {
        if (snapshot[key] != null && snapshot[key] !== rev[key]) {
          throw new Error(`Saved revision ${rev.revisionId} has a conflicting snapshot ${key}.`);
        }
      }
    }

    const seq = rev.sequence !== undefined ? validateSequence(rev.sequence, `reportHistory[${index}].sequence`, 1) : index + 1;
    maxRevisionSeq = Math.max(maxRevisionSeq, seq);
    const runMatch = /^run-(\d+)$/.exec(rev.runId);
    if (runMatch) maxRunSeq = Math.max(maxRunSeq, validateSequence(Number(runMatch[1]), 'report run number'));

    return clone({
      ...rev,
      sequence: seq,
      issueType: rev.issueType ?? REPORT_ISSUE_TYPE.SCREENING_ISSUE,
      inputHash: rev.inputHash ?? computeProjectInputHash(rev.jsonSnapshot?.input ?? rev.jsonSnapshot?.inputTable ?? null),
    });
  });

  let lastReportContextMeta = null;
  if (evidence.lastReportContextMeta != null) {
    const meta = assertPlainObject(evidence.lastReportContextMeta, 'reportEvidence.lastReportContextMeta');
    if (meta.runId !== null && meta.runId !== undefined) {
      if (typeof meta.runId !== 'string' || !meta.runId.trim()) {
        throw new Error('reportEvidence.lastReportContextMeta.runId must be a non-empty string.');
      }
      const match = /^run-(\d+)$/.exec(meta.runId);
      if (match) maxRunSeq = Math.max(maxRunSeq, validateSequence(Number(match[1]), 'report run number'));
    }
    lastReportContextMeta = clone(meta);
  }

  const contextSequence = Math.max(
    validateSequence(evidence.reportContextSequence ?? 0, 'reportEvidence.reportContextSequence'),
    maxRunSeq
  );
  const revisionSequence = Math.max(
    validateSequence(evidence.reportRevisionSequence ?? 0, 'reportEvidence.reportRevisionSequence'),
    maxRevisionSeq
  );

  return {
    reportHistory: validatedHistory,
    lastReportContextMeta,
    reportContextSequence: contextSequence,
    reportRevisionSequence: revisionSequence,
  };
}

/**
 * Serialize current project stores into a versioned `pipe-solver-project-v1` document.
 * Throws if an active mock session or benchmark mock is loaded.
 */
export function buildPipeSolverProjectSnapshot({
  appState,
  extendedState,
  pipeRackState,
  rvmWorkspaceState,
  mockSessionState,
} = {}) {
  const hasActiveMock = Boolean(
    mockSessionState?.fixture ||
    appState?.currentBenchmarkMock ||
    extendedState?.isMockSession ||
    pipeRackState?.isMockSession
  );
  if (hasActiveMock) {
    throw new Error('Return to project before saving so the saved project file carries the project input basis instead of a mock.');
  }

  const effectiveSettings = normalizeEngineeringDefaults(
    appState?.getResolvedEngineeringSettings?.() || appState?.engineeringDefaults || DEFAULT_ENGINEERING_SETTINGS
  );
  const resolvedSettings = resolveEngineeringSettings(effectiveSettings);

  const activeSubTab = PIPE_SOLVER_VALID_SUBTABS.includes(extendedState?.activeSubTab)
    ? extendedState.activeSubTab
    : '2d';
  const analysis = appState?.analysisPayload;
  const analysisPayload = analysis?.schemaVersion === 'simplified-2d-v1' ? analysis : null;
  const importedSelection = analysisPayload && extendedState?.imported2D?.analysisPayload === analysisPayload
    ? extendedState.imported2D
    : null;
  const projectVariant = detectPipeSolverProjectVariant({
    activeSubTab,
    analysisPayload,
    pipeRackLines: pipeRackState?.lines,
  }) ?? (
    analysisPayload?.schemaVersion === 'simplified-2d-v1'
      ? 'imported-2d'
      : extendedState?.nodes?.length >= 2
        ? '3d'
        : (Array.isArray(pipeRackState?.lines) && pipeRackState.lines.length > 1 ? 'nested-rack' : 'manual-2d')
  );

  const activeCtx = appState?.activeReportContext;
  const history = Array.isArray(appState?.reportHistory) ? appState.reportHistory : [];
  const reportHistory = history
    .filter((rev) => rev?.jsonSnapshot?.input?.isBenchmarkMock !== true)
    .map((rev) => clone({
      ...rev,
      inputHash: rev.inputHash ?? computeProjectInputHash(rev.jsonSnapshot?.input ?? rev.jsonSnapshot?.inputTable ?? null),
    }));

  const activeInputHash = activeCtx?.input && !activeCtx.input.isBenchmarkMock
    ? computeProjectInputHash(activeCtx.input)
    : null;
  const lastReportContextMeta = activeCtx && !activeCtx.input?.isBenchmarkMock
    ? {
        runId: activeCtx.runId ?? null,
        createdSequence: activeCtx.createdSequence ?? null,
        moduleId: activeCtx.moduleId ?? null,
        methodId: activeCtx.methodId ?? null,
        title: activeCtx.title ?? null,
        settingsHash: activeCtx.settingsHash ?? hashEngineeringSettings(effectiveSettings),
        inputHash: activeInputHash,
      }
    : extendedState?.savedReportContextMeta ?? null;

  const project = {
    schemaVersion: PIPE_SOLVER_PROJECT_SCHEMA_VERSION,
    projectVariant,
    activeSubTab,
    methodology: extendedState?.methodology === '2D_BUNDLE' ? '2D_BUNDLE' : 'GUIDED_CANTILEVER',
    settings: {
      ...effectiveSettings,
      displayUnitSystem: resolvedSettings.displayUnitSystem,
      settingsHash: hashEngineeringSettings(effectiveSettings),
    },
    geometry: {
      coordinateUnit: 'ft',
      canonicalUnit: appState?.activeCanonicalGeometry?.unit || analysisPayload?.sourceGeometry?.unit || 'mm',
      canonicalGeometry: appState?.activeCanonicalGeometry ? clone(appState.activeCanonicalGeometry) : null,
    },
    extended: {
      manual2DProfile: clone(extendedState?.manual2DProfile),
      nodes: clone(extendedState?.nodes || []),
      segments: clone(extendedState?.segments || []),
      anchors: clone(extendedState?.anchors || { anchor1: null, anchor2: null }),
      inputs: clone(extendedState?.inputs),
      vessel: clone(extendedState?.vessel),
      boundaryMovement: clone(extendedState?.boundaryMovement),
      constraints: clone(extendedState?.constraints),
      importSummary: extendedState?.importSummary ? clone(extendedState.importSummary) : null,
      importDiagnostics: clone(extendedState?.importDiagnostics || []),
      importedCanonicalGeometry: extendedState?.importedCanonicalGeometry ? clone(extendedState.importedCanonicalGeometry) : null,
      engineeringProject: extendedState?.engineeringProject != null ? clone(extendedState.engineeringProject) : null,
      legacyOverrides:clone(extendedState?.legacyOverrides??[]),
    },
    imported2D: {
      analysisPayload: clone(analysisPayload),
      anchors: clone(importedSelection?.anchors || { anchor1: '', anchor2: '' }),
      specConfirmed: importedSelection?.specConfirmed ?? false,
    },
    pipeRack: {
      schemaVersion: PIPE_RACK_STATE_SCHEMA_VERSION,
      globalSettings: clone(pipeRackState?.globalSettings),
      structuralSettings: clone(pipeRackState?.structuralSettings),
      lines: clone(pipeRackState?.lines || []),
      sectionLayout: pipeRackState?.sectionLayout ? clone(pipeRackState.sectionLayout) : null,
    },
    workspace: rvmWorkspaceState?.workspace
      ? clone({ ...rvmWorkspaceState.workspace, schema: rvmWorkspaceState.workspace.schema ?? 'json-viewer-selection/v1' })
      : null,
    reportEvidence: {
      reportHistory,
      lastReportContextMeta,
      reportContextSequence: appState?.reportContextSequence ?? 0,
      reportRevisionSequence: appState?.reportRevisionSequence ?? 0,
    },
  };

  return parseAndValidatePipeSolverProject(project);
}

/**
 * Parse and validate an entire Pipe Solver project payload before applying any state.
 * Throws a descriptive Error if any version, structure, or cross-reference check fails.
 */
export function parseAndValidatePipeSolverProject(rawInput) {
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch (error) {
      throw new Error(`Invalid project JSON: ${error.message}`);
    }
  }

  const root = assertPlainObject(parsed, 'Project file');
  if (root.schemaVersion !== PIPE_SOLVER_PROJECT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported or missing project schemaVersion "${String(root.schemaVersion ?? 'missing')}". Expected "${PIPE_SOLVER_PROJECT_SCHEMA_VERSION}".`
    );
  }
  if (!PIPE_SOLVER_PROJECT_VARIANTS.includes(root.projectVariant)) {
    throw new Error(`Unsupported projectVariant "${String(root.projectVariant ?? 'missing')}".`);
  }
  if (!PIPE_SOLVER_VALID_SUBTABS.includes(root.activeSubTab)) {
    throw new Error(`Unsupported activeSubTab "${String(root.activeSubTab ?? 'missing')}".`);
  }
  const methodology = LEGACY_METHODOLOGY_IDS[root.methodology] ?? root.methodology;
  if (!PIPE_SOLVER_VALID_METHODOLOGIES.includes(methodology)) {
    throw new Error(`Unsupported methodology "${String(root.methodology ?? 'missing')}".`);
  }

  const settings = validateAndNormalizeSettings(root.settings);

  const rawGeom = assertPlainObject(root.geometry, 'geometry');
  if (rawGeom.coordinateUnit !== 'ft') {
    throw new Error('geometry.coordinateUnit must be ft for Pipe Solver coordinates.');
  }
  if (!CANONICAL_UNITS.includes(rawGeom.canonicalUnit)) {
    throw new Error('geometry.canonicalUnit must be mm, m, in, or ft.');
  }
  if (rawGeom.canonicalGeometry != null) {
    validateProjectGeometry(rawGeom.canonicalGeometry, 'geometry.canonicalGeometry');
    if (rawGeom.canonicalGeometry.unit !== rawGeom.canonicalUnit) {
      throw new Error('geometry.canonicalUnit does not match the canonical geometry.');
    }
  }
  const geometry = {
    coordinateUnit: 'ft',
    canonicalUnit: rawGeom.canonicalUnit,
    canonicalGeometry: clone(rawGeom.canonicalGeometry ?? null),
  };

  const extended = validateExtendedSection(root.extended, settings);
  const imported2D = validateImported2DSection(root.imported2D, root.projectVariant);
  const pipeRack = validatePipeRackSection(root.pipeRack, root.projectVariant);
  const variant = detectPipeSolverProjectVariant({
    activeSubTab: root.activeSubTab,
    analysisPayload: imported2D.analysisPayload,
    pipeRackLines: pipeRack.lines,
  }) ?? root.projectVariant;
  if (variant !== root.projectVariant) throw new Error('projectVariant does not match the active project inputs.');

  let workspace = null;
  if (root.workspace != null) {
    const rawWorkspace = assertPlainObject(root.workspace, 'workspace');
    const schema = rawWorkspace.schema;
    const supported = [RVM_SELECTED_GEOMETRY_WORKSPACE_PACKAGE_SCHEMA, 'inputxml-managed-stage/v1', 'json-viewer-selection/v1'];
    if (!supported.includes(schema)) throw new Error(`Unsupported RVM workspace schema: ${String(schema)}.`);
    const normalized = normalizeRvmSelectedGeometryWorkspacePackage(
      { ...rawWorkspace, schema: RVM_SELECTED_GEOMETRY_WORKSPACE_PACKAGE_SCHEMA },
      rawWorkspace.importSource,
      rawWorkspace.importedAt
    );
    workspace = Object.freeze({ ...normalized, schema });
  }

  const reportEvidence = validateReportEvidenceSection(root.reportEvidence);

  return {
    schemaVersion: PIPE_SOLVER_PROJECT_SCHEMA_VERSION,
    projectVariant: root.projectVariant,
    activeSubTab: root.activeSubTab,
    methodology,
    settings,
    geometry,
    extended,
    imported2D,
    pipeRack,
    workspace,
    reportEvidence,
  };
}
