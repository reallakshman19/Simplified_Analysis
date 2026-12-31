/** Isolated UI state & sample generator for 3D Iso Draw (zero link to other solvers). */
import {
  ISO3D_SKETCH_SCHEMA,
  createEmptyIsoDoc,
  extricateRouteFromNode,
} from '../../../src/iso3d/isoRouteModel.js';
import {defaultIsoGestureSettings,normalizeIsoGestureSettings,normalizeIsoDefaultPipeClass} from './isoGestureSettings.js';
import { createDefaultCamera, fitCameraToPoints } from '../../../src/iso3d/isoCamera.js';
import { applyAutoFittingsAtNode } from '../../../src/iso3d/isoAutoFitting.js';
import { assignCatalogRowToSegment } from '../../../src/iso3d/isoCatalogBinding.js';
import { applySegmentProcessProperties, applyNodeSupport } from '../../../src/iso3d/isoProcessAndSupportModel.js';
import { normalizeIsoSelection } from './isoSelection.js';
import { copyProjectExtensions, isoRecoveryRecord, restoreIsoStagedInputs, saveIsoProjectBaseline } from './isoProjectState.js';
import { restoreIsoSolverMode } from './isoUiModes.js';
import { normalizeIsoOverlayMode } from '../../../src/iso3d/isoOverlayModes.js';
import { isoSupportLoadOptions } from './isoSupportLoadView.js';
import { DEFAULT_ISO_LABEL_FIELDS, isoLabelFields } from './isoLabelOptions.js';

export function createInitialIso3dState() {
  return saveIsoProjectBaseline({
    doc: createEmptyIsoDoc(),
    projectExtensions:{},
    camera: createDefaultCamera(),
    drawingUpAxis: 'Z',
    defaultPipeClass: '',
    editMode: false,
    toolMode: 'PICK',
    gestureSettings:defaultIsoGestureSettings(),
    drawType: 'PIPE',
    lastDrawerTab: 'spec',
    selectionColor: '#facc15',
    autoFittings: true,
    elbowRatioD: 1.5,
    stepperMode: 'seg',
    sidePanelHidden: false,
    fittingPreferences: {},
    procSection: 'pt',
    splitFraction: 0.5,
    lockedAxis: 'AUTO',
    inputMode: 'AXIS',
    draftPlane: '3D',
    draftElevationMm: 0,
    xyzInput: '2000, 0, 0',
    rangeLengthInput: '2000',
    rangeUnit: 'mm',
    resizeFixedEnd:'start',
    activeDrawer: null, // 'spec' | 'edit' | 'process' | 'support' | 'solver' | null
    cascadeDownstream: true,
    errorBanner: null,
    infoBanner: null,
    overlay: { heatmap: true, colorMode: 'stress', displaced: true, dispScaleMode: 'auto', dispPhase: 1, reactions: true, ...isoSupportLoadOptions(), labelFields: [...DEFAULT_ISO_LABEL_FIELDS], nts: typeof window !== 'undefined' && window.innerWidth < 768 },
    solverMode: 'AUTO',
    solverConfig: {
      accelerationMmS2: [0, 0, -9806.65],
      tempUnit: 'F',
      pressureUnit: 'MPa',
      allowableMPa: null,
    },
    catalog: {
      family: null,
      rows: [],
      pipeRows: [],
      supportRows: [],
      filters: {},
      preferBranch: false,
      loading: false,
      issues: [],
    },
    job: { status: 'IDLE', requestId: 0, solverId: null, result: null, error: null },
    livePreview: null,
    dragPreview: null,
    reroutePreview: null,
  });
}

/** Build a ready-to-solve 3D Z-Loop sample with 1.5D Elbows, 8" Sch 40 Carbon Steel, 350°F, 1.5 MPa, Anchor + Guide. */
export function buildSampleZLoopDoc() {
  const samplePipe = {
    id: 'PIPE|NPS8|SCH40|SAMPLE',
    componentType: 'PIPE',
    subtype: 'SEAMLESS',
    nps: '8',
    schedule: '40',
    odMm: 219.08,
    wallMm: 8.18,
    materialFamily: 'Carbon Steel',
    weightKgPerM: 42.55,
  };
  let doc = createEmptyIsoDoc();
  doc = extricateRouteFromNode(doc, { axis: '+X', lengthMm: 3000, type: 'PIPE' });
  doc = assignCatalogRowToSegment(doc, 'S1', samplePipe, { cascade: true }).doc;
  const corner1 = doc.activeNodeId;
  doc = extricateRouteFromNode(doc, { axis: '+Z', lengthMm: 2000, type: 'PIPE' });
  doc = applyAutoFittingsAtNode(doc, corner1, { autoFittings: true, ratioD: 1.5, drawType: 'PIPE' }).doc;
  const corner2 = doc.activeNodeId;
  doc = extricateRouteFromNode(doc, { axis: '+Y', lengthMm: 2500, type: 'PIPE' });
  doc = applyAutoFittingsAtNode(doc, corner2, { autoFittings: true, ratioD: 1.5, drawType: 'PIPE' }).doc;

  const farEndId = doc.activeNodeId;
  doc = applySegmentProcessProperties(doc, 'S1', {
    tOperate: 350,
    tInstall: 70,
    internalMPa: 1.5,
    axialBasis: 'MEMBRANE_ONLY',
    fluidDensityKgM3: 1000,
    allowableMPa: 137.9,
  }, { cascade: true }).doc;
  doc = applyNodeSupport(doc, 'N1', { preset: 'ANCHOR' }).doc;
  doc = applyNodeSupport(doc, farEndId, { preset: 'GUIDE' }).doc;
  doc.activeNodeId = farEndId;
  doc.selectedSegmentId = 'S1';
  doc.selectedNodeId = null;
  doc.history = { past: [], future: [] };
  return {
    doc,
    camera: fitCameraToPoints(doc.nodes.map((n) => [n.x, n.y, n.z]), createDefaultCamera(), { width: 520, height: 340 }),
  };
}

/** Apply auto-fitting (1.5D/1.0D elbow or Tee/Weldolet) on junctionNodeId and append status note. */
export function finalizeRouteWithAutoFittings(iso, nextDoc, junctionNodeId, msg) {
  const fit = applyAutoFittingsAtNode(nextDoc, junctionNodeId, {
    autoFittings: iso.autoFittings !== false,
    ratioD: iso.elbowRatioD ?? 1.5,
    drawType: iso.drawType,
    pipeRows: iso.catalog?.pipeRows ?? [],
  });
  const tag = fit.kind === 'ELBOW' ? ` + ${iso.elbowRatioD ?? 1.5}D Elbow`
    : fit.kind === 'WELDOLET' ? ' + Weldolet'
    : fit.kind === 'WELDING_TEE' ? ' + Welding Tee'
    : fit.skippedReason && /shorter/i.test(fit.skippedReason) ? ` (${fit.skippedReason})` : '';
  return { doc: fit.doc, msg: `${msg}${tag}` };
}

/** Strip transient job/catalog buffers when persisting iso3d state inside session storage. */
export function serializeIso3dSession(isoState) {
  if (!isoState?.doc) return null;
  return {
    schema: ISO3D_SKETCH_SCHEMA,
    doc: { ...isoState.doc, history: { past: [], future: [] } },
    projectExtensions:copyProjectExtensions(isoState.projectExtensions),
    camera: isoState.camera,
    drawingUpAxis: isoState.drawingUpAxis,
    defaultPipeClass: normalizeIsoDefaultPipeClass(isoState.defaultPipeClass),
    gestureSettings:normalizeIsoGestureSettings(isoState.gestureSettings),
    rangeLengthInput: isoState.rangeLengthInput,
    rangeUnit: isoState.rangeUnit,
    resizeFixedEnd:isoState.resizeFixedEnd,
    lockedAxis: isoState.lockedAxis,
    draftPlane: isoState.draftPlane,
    draftElevationMm: isoState.draftElevationMm,
    solverMode: restoreIsoSolverMode(isoState.solverMode),
    solverConfig: isoState.solverConfig,
    cascadeDownstream: isoState.cascadeDownstream,
    editMode: Boolean(isoState.editMode),
    selectionColor: isoState.selectionColor ?? '#facc15',
    sidePanelHidden: isoState.sidePanelHidden === true,
    fittingPreferences: isoState.fittingPreferences,
    supportLoadOptions: isoSupportLoadOptions(isoState.overlay),
    showReactionVectors: isoState.overlay?.reactions !== false,
    colorMode: normalizeIsoOverlayMode(isoState.overlay?.colorMode),
    labelFields: isoLabelFields(isoState.overlay),
    autoFittings: isoState.autoFittings !== false,
    elbowRatioD: isoState.elbowRatioD ?? 1.5,
    recovery: isoRecoveryRecord(isoState),
  };
}

export function restoreIso3dSession(saved, baseState = createInitialIso3dState()) {
  if (!saved || saved.schema !== ISO3D_SKETCH_SCHEMA || !saved.doc) return baseState;
  const solverMode = restoreIsoSolverMode(saved.solverMode);
  const restored = saveIsoProjectBaseline({
    ...baseState,
    doc: normalizeIsoSelection({ ...createEmptyIsoDoc(), ...saved.doc, history: { past: [], future: [] } }),
    projectExtensions:copyProjectExtensions(saved.projectExtensions),
    camera: { ...createDefaultCamera(), ...(saved.camera ?? {}) },
    drawingUpAxis: saved.drawingUpAxis === 'Y' ? 'Y' : 'Z',
    defaultPipeClass: normalizeIsoDefaultPipeClass(saved.defaultPipeClass),
    gestureSettings:normalizeIsoGestureSettings(saved.gestureSettings),
    rangeLengthInput: saved.rangeLengthInput ?? baseState.rangeLengthInput,
    rangeUnit: saved.rangeUnit ?? baseState.rangeUnit,
    resizeFixedEnd:saved.resizeFixedEnd==='end'?'end':'start',
    lockedAxis: saved.lockedAxis ?? 'AUTO',
    draftPlane: saved.draftPlane ?? '3D',
    draftElevationMm: Number.isFinite(saved.draftElevationMm) ? saved.draftElevationMm : 0,
    solverMode,
    solverModeNotice: saved.solverMode && saved.solverMode !== solverMode ? 'Auto is selected because the saved solver was retired.' : null,
    solverConfig: { ...baseState.solverConfig, ...(saved.solverConfig ?? {}) },
    cascadeDownstream: saved.cascadeDownstream !== false,
    editMode: Boolean(saved.editMode),
    selectionColor: /^#[0-9a-fA-F]{6}$/.test(saved.selectionColor ?? '') ? saved.selectionColor : '#facc15',
    sidePanelHidden: saved.sidePanelHidden === true,
    fittingPreferences: saved.fittingPreferences ?? {},
    overlay: { ...baseState.overlay, ...isoSupportLoadOptions(saved.supportLoadOptions), reactions:saved.showReactionVectors!==false, colorMode:normalizeIsoOverlayMode(saved.colorMode??baseState.overlay.colorMode),
      labelFields:isoLabelFields({labelFields:saved.labelFields??baseState.overlay.labelFields}) },
    autoFittings: saved.autoFittings !== false,
    elbowRatioD: saved.elbowRatioD === 1 ? 1 : 1.5,
  });
  if (!saved.recovery?.baseline) return restored;
  return restoreIsoStagedInputs({...restored,savedProject:saved.recovery.baseline},saved.recovery);
}
