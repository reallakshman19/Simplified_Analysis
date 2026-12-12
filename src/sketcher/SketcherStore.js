import {appendHistory,normalizeHistoryLimit,trimHistory} from './commands/historyRetention.js';
import { create } from 'zustand';
import { routePipe } from './commands/routeTransaction.js';
import {captureNodePatch,swapNodePatch,validNodeUpdate,translateSelectedNodes,rotateSelectedNodes} from './commands/nodePatchHistory.js';
import { stagedToSketch } from './adapters/stagedToSketch.js';
import { resolveDraftingTarget as resolveDraftTarget } from './commands/draftingCoordinates.js';
import { useAppStore } from '../store/appStore.js';
import { resolveEngineeringSettings } from '../core/settings/resolveEngineeringSettings.js';
import { buildGraphFromComponents, buildComponentsFromGraph } from './GraphTranslator.js';
import { sketcherToCanonicalGeometry, canonicalGeometryToSketcher } from '../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { convertSelectedNodeToBend, convertSelectedNodeToTee, convertSelectedNodeToOlet, autoConnectPipes as autoConnectPipesCmd, validateSketchCommand } from './commands/professionalDraftingCommands.js';
import { exportSketchGraphToPCFX, importPCFXToSketchGraph, validatePCFXRoundtrip } from '../core/pcfx/pcfxRoundtripAdapter.js';
import { serializePCFX, parsePCFXText, downloadTextFile, makePCFXFilename } from '../core/pcfx/pcfxFileUtils.js';
import { convertViewerComponentsToSketcher } from './adapters/viewerToSketcherAdapter.js';
import {
  buildMasterDbSegmentProperties,
  findSketcherMasterComponentRow,
} from './masterDb/sketcherMasterComponentDb.js';


function cloneJson(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}

function sketchSettings({ workingPlane, workingElevation, designTemperature }) {
  return { workingPlane, workingElevation, designTemperature };
}

function sketchGraph({ nodes, segments, sourceModel }) {
  return { nodes, segments, sourceModel: sourceModel ?? null };
}

function finiteOrNull(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const SKETCH_MATERIAL_MAP = Object.freeze({
  'CARBON STEEL': 'CARBON STEEL',
  'STAINLESS STEEL': 'STAINLESS STEEL',
  'ALLOY STEEL': 'ALLOY STEEL',
  DUPLEX: 'DUPLEX',
  COPPER: 'COPPER',
  PVC: 'PVC',
});

/** Normalize appStore material names into Sketcher segment material tokens. */
function toSketcherMaterial(material) {
  const raw = String(material || '').trim().toUpperCase();
  if (!raw) return 'CARBON STEEL';
  if (SKETCH_MATERIAL_MAP[raw]) return SKETCH_MATERIAL_MAP[raw];
  if (/STAINLESS|SS|304|316|18\s*CR/.test(raw)) return 'STAINLESS STEEL';
  if (raw.includes('DUPLEX')) return 'DUPLEX';
  if (raw.includes('ALLOY') || raw.includes('CHROME')) return 'ALLOY STEEL';
  if (raw.includes('COPPER')) return 'COPPER';
  if (raw.includes('PVC')) return 'PVC';
  return 'CARBON STEEL';
}

/** Build initial Sketcher defaults from a resolved engineering settings snapshot. */
function buildInitialSketchDefaults(settings = useAppStore.getState().getResolvedEngineeringSettings()) {
  const resolved = resolveEngineeringSettings(settings);
  return {
    designTemperature: resolved.defaultOperateTemp_F,
    defaultMaterial: toSketcherMaterial(resolved.defaultMaterial),
    pipeDataSource: resolved.pipeDataSource,
    materialDataSource: resolved.materialDataSource,
    projectUnitSystem: resolved.projectUnitSystem,
  };
}

function vectorLengthMm(a, b) {
  const dx = Number(b[0]) - Number(a[0]);
  const dy = Number(b[1]) - Number(a[1]);
  const dz = Number(b[2]) - Number(a[2]);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function interpolatePoint(a, b, ratio) {
  return [
    Number(a[0]) + (Number(b[0]) - Number(a[0])) * ratio,
    Number(a[1]) + (Number(b[1]) - Number(a[1])) * ratio,
    Number(a[2]) + (Number(b[2]) - Number(a[2])) * ratio,
  ];
}

function nextPaddedIds(existingIds, prefix, count) {
  let maxNum = 0;

  for (const id of existingIds || []) {
    const text = String(id || '');
    if (!text.startsWith(prefix)) continue;

    const parsed = Number.parseInt(text.slice(prefix.length), 10);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }

  return Array.from({ length: count }, (_, index) =>
    `${prefix}${String(maxNum + index + 1).padStart(3, '0')}`
  );
}

function sanitizePipeProperties(originalProperties = {}) {
  const props = cloneJson(originalProperties) || {};

  props.type = 'PIPE';

  // Remove flat Master DB / component fields.
  delete props.masterDbRowId;
  delete props.masterDbVersion;
  delete props.masterDbProvenance;
  delete props.componentWeight_kg;
  delete props.componentLength_mm;
  delete props.propertySource;

  // Remove split/component metadata that should not live on pipe stubs.
  delete props.placementRatio;
  delete props.requestedPlacementRatio;
  delete props.actualPlacementRatio;
  delete props.placementWasClamped;
  delete props.minimumPipeStub_mm;
  delete props.componentCenterDistance_mm;
  delete props.componentStartDistance_mm;
  delete props.componentEndDistance_mm;

  // Remove nested component payload if present.
  delete props.component;

  // Defensive cleanup for nested shapes introduced by editor variants.
  if (props.pipe?.componentWeight_kg != null) {
    delete props.pipe.componentWeight_kg;
  }
  if (props.pipe?.componentLength_mm != null) {
    delete props.pipe.componentLength_mm;
  }

  // Keep actual pipe data.
  props.splitSource = 'PIPE_STUB_FROM_COMPONENT_SPLIT';

  return props;
}

function buildComponentSegmentProperties(pipeProperties = {}, masterProps = {}, placement = {}) {
  return {
    ...cloneJson(pipeProperties),
    ...cloneJson(masterProps),

    type: masterProps.type,

    splitRole: 'inline-component',
    splitParentSegmentId: placement.parentSegmentId,
    placementRatio: placement.placementRatio,
    requestedPlacementRatio: placement.requestedPlacementRatio,
    actualPlacementRatio: placement.actualPlacementRatio,
    placementWasClamped: placement.placementWasClamped,
    minimumPipeStub_mm: placement.minimumPipeStub_mm,
    componentCenterDistance_mm: placement.componentCenterDistance_mm,
    componentStartDistance_mm: placement.componentStartDistance_mm,
    componentEndDistance_mm: placement.componentEndDistance_mm,

    componentLength_mm: masterProps.componentLength_mm,
    componentWeight_kg: masterProps.componentWeight_kg,

    propertySource: masterProps.propertySource,
    masterDbRowId: masterProps.masterDbRowId,
    masterDbVersion: masterProps.masterDbVersion,
    masterDbProvenance: masterProps.masterDbProvenance,
  };
}

export const useSketchStore = create((set, get) => ({
  history: { past: [], future: [] },
  historyLimit:null,
  setHistoryLimit:value=>set(state=>{const historyLimit=normalizeHistoryLimit(value);return {historyLimit,history:{past:trimHistory(state.history.past,historyLimit),future:trimHistory(state.history.future,historyLimit)}};}),
  transformPreview:null,
  saveSnapshot: () => set((state) => {
      const {sourceModel,...graph}=sketchGraph(state);
      const snapshot = {...cloneJson(graph),sourceModel}; // raw source custody shared; editing commands do not mutate it
      return {
          history: {
              past: appendHistory(state.history.past,snapshot,state.historyLimit),
              future: []
          }
      };
  }),

  saveNodePatch: ids => set(state => {
      const entry=captureNodePatch(state.nodes,ids);
      return entry?{history:{past:appendHistory(state.history.past,entry,state.historyLimit),future:[]}}:state;
  }),
  translateSelection: delta => {
      const result=translateSelectedNodes(get(),delta);
      if(!result)return null;
      set(state=>({nodes:result.nodes,history:{past:appendHistory(state.history.past,result.patch,state.historyLimit),future:[]}}));
      return {moved:result.moved,boundaryIds:result.boundaryIds};
  },

  rotateSelection: (axis,angle,pivot) => {
      const result=rotateSelectedNodes(get(),axis,angle,pivot);
      if(!result)return null;
      set(state=>({nodes:result.nodes,history:{past:appendHistory(state.history.past,result.patch,state.historyLimit),future:[]}}));
      return {moved:result.moved,boundaryIds:result.boundaryIds,restraintIds:result.restraintIds};
  },
  undo: () => set((state) => {
      if (state.history.past.length === 0) return state;
      const past = [...state.history.past];
      const previousState = past.pop();
      if(previousState.nodePatch){
          const {nodes,inverse}=swapNodePatch(state.nodes,previousState);
          return {nodes,draftingState:{isDrawing:false,startNodeId:null,currentPos:null},snapNodeId:null,selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},history:{past,future:[...state.history.future,inverse]}};
      }
      const currentSnapshot = {
          ...sketchGraph(state),
          ...(previousState.sketchSettings && { sketchSettings: sketchSettings(state) }),
          ...(previousState.draftingPreferences&&{draftingPreferences:{gridSize:state.gridSize,snapToGrid:state.snapToGrid,routeBore:state.routeBore,historyLimit:state.historyLimit}}),
      };
      return {
          ...sketchGraph(previousState),
          ...previousState.sketchSettings,
          ...previousState.draftingPreferences,
          draftingState:{isDrawing:false,startNodeId:null,currentPos:null},
          selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},
          history: { past, future: [...state.history.future, currentSnapshot] }
      };
  }),

  redo: () => set((state) => {
      if (state.history.future.length === 0) return state;
      const future = [...state.history.future];
      const nextState = future.pop();
      if(nextState.nodePatch){
          const {nodes,inverse}=swapNodePatch(state.nodes,nextState);
          return {nodes,draftingState:{isDrawing:false,startNodeId:null,currentPos:null},snapNodeId:null,selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},history:{past:appendHistory(state.history.past,inverse,state.historyLimit),future}};
      }
      const currentSnapshot = {
          ...sketchGraph(state),
          ...(nextState.sketchSettings && { sketchSettings: sketchSettings(state) }),
          ...(nextState.draftingPreferences&&{draftingPreferences:{gridSize:state.gridSize,snapToGrid:state.snapToGrid,routeBore:state.routeBore,historyLimit:state.historyLimit}}),
      };
      return {
          ...sketchGraph(nextState),
          ...nextState.sketchSettings,
          ...nextState.draftingPreferences,
          draftingState:{isDrawing:false,startNodeId:null,currentPos:null},
          selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},
          history: { past: appendHistory(state.history.past,currentSnapshot,state.historyLimit), future }
      };
  }),

  nodes: {},
  segments: [],
  sourceModel: null,
  routeBore: 100, // existing drafting bore, now exposed as a setting
  setRouteBore: value => set({routeBore:value}),
  workingPlane: 'XY', // 'XY', 'XZ', 'YZ'
  workingElevation: 0,
  activeTool: 'select', // 'select', 'draw_pipe', 'add_node'
  snapToGrid: true,

  draftingState: { isDrawing: false, startNodeId: null, currentPos: null },
  snapNodeId: null, // OSnap feature: ID of the node currently hovered for snapping
  setSnapNodeId: (id) => set({ snapNodeId: id }),
  gridSize: 100,

  ...buildInitialSketchDefaults(),
  setDesignTemperature: (temp) => set({ designTemperature: temp }),
  /** Pull global engineering defaults into Sketcher without clobbering manual overrides. */
  syncDefaultsFromAppStore: ({ force = false, previousDefaults = null } = {}) => set((state) => {
    const next = buildInitialSketchDefaults(useAppStore.getState().getResolvedEngineeringSettings());
    const prev = previousDefaults ? buildInitialSketchDefaults(previousDefaults) : null;
    const pick = (cur, prevVal, nextVal) => (force || !prev || cur === prevVal ? nextVal : cur);
    return {
      designTemperature: pick(state.designTemperature, prev?.designTemperature, next.designTemperature),
      defaultMaterial: pick(state.defaultMaterial, prev?.defaultMaterial, next.defaultMaterial),
      pipeDataSource: pick(state.pipeDataSource, prev?.pipeDataSource, next.pipeDataSource),
      materialDataSource: pick(state.materialDataSource, prev?.materialDataSource, next.materialDataSource),
      projectUnitSystem: pick(state.projectUnitSystem, prev?.projectUnitSystem, next.projectUnitSystem),
    };
  }),

  componentPlacementRatio: 50,
  setComponentPlacementRatio: (ratio) => set({ componentPlacementRatio: ratio }),

  topologyDiagnostics: null,
  showTopologyDiagnostics: false,
  lastDraftingCommand: null,
  topologyValidationSummary: null,

  setWorkingPlane: (plane) => set({ workingPlane: plane, draftingState: { isDrawing: false, startNodeId: null, currentPos: null } }),
  setActiveTool: (tool) => set({ activeTool: tool, draftingState: { isDrawing: false, startNodeId: null, currentPos: null } }),
  setDraftingState: (newState) => set(s => ({ draftingState: { ...s.draftingState, ...newState } })),
  
  importWarnings: [],
  lastImportDiagnostics: [],
  lastImportLossContract: [],
  clearWarnings: () => set({ importWarnings: [] }),

  autoCenterTrigger: 0,
  triggerAutoCenter: () => set(s => ({ autoCenterTrigger: s.autoCenterTrigger + 1 })),

  // Annotation Settings
  annotationScale: 1.0,
  showNodeLabels: true,
  showLengthLabels: true,
  showNodeCoordinates: true,
  showGrid: true,
  labelOpacity: 0.75,
  gridOpacity: 0.32,
  measureMode: false,
  setAnnotationScale: (scale) => set({ annotationScale: scale }),
  toggleNodeLabels: () => set(s => ({ showNodeLabels: !s.showNodeLabels })),
  toggleLengthLabels: () => set(s => ({ showLengthLabels: !s.showLengthLabels })),
  toggleNodeCoordinates: () => set(s => ({ showNodeCoordinates: !s.showNodeCoordinates })),
  toggleGrid: () => set(s => ({ showGrid: !s.showGrid })),
  setLabelOpacity: (labelOpacity) => set({ labelOpacity }),
  setGridOpacity: (gridOpacity) => set({ gridOpacity }),
  setMeasureMode: (measureMode) => set({ measureMode }),

  selectedNodeId: null,
  setSelectedNodeId: (id) => set({ selectedNodeId: id, selectedSegmentId: null }),
  updateNode: (id, updates, skipSnapshot = false) => {
      if(!validNodeUpdate(get().nodes[id],updates))return false;
      set(s=>({
          nodes:{...s.nodes,[id]:{...s.nodes[id],...updates,...(updates.pos?{pos:[...updates.pos]}:{})}},
          ...(!skipSnapshot?{history:{past:appendHistory(s.history.past,captureNodePatch(s.nodes,[id]),s.historyLimit),future:[]}}:{})
      }));
      return true;
  },

  deleteNode: (id) => {
      get().saveSnapshot();
      set((s) => {
          const newNodes = { ...s.nodes };
          delete newNodes[id];
          const newSegments = s.segments.filter(seg => seg.startNode !== id && seg.endNode !== id);
          return {
              nodes: newNodes,
              segments: newSegments,
              selectedNodeId: s.selectedNodeId === id ? null : s.selectedNodeId
          };
      });
  },

  selectedSegmentId: null,
  setSelectedSegmentId: (id) => set({ selectedSegmentId: id, selectedNodeId: null }),
  updateSegment: (id, updates) => {
      get().saveSnapshot();
      set((s) => ({
          segments: s.segments.map(seg => seg.id === id ? { ...seg, ...updates } : seg)
      }));
  },
  deleteSegment: (id) => {
      get().saveSnapshot();
      set((s) => ({
          segments: s.segments.filter(seg => seg.id !== id),
          selectedSegmentId: null,
      }));
  },

  lastMasterDbApplication: null,

  applyMasterDbComponentToSegment: (segmentId, masterDbRowId) => {
      const row = findSketcherMasterComponentRow(masterDbRowId);

      if (!row) {
          const diagnostic = {
              severity: 'error',
              code: 'MASTER_DB_ROW_NOT_FOUND',
              message: `Master DB row was not found: ${masterDbRowId}`,
              data: { masterDbRowId }
          };

          set({
              lastMasterDbApplication: diagnostic,
              topologyDiagnostics: [diagnostic],
              showTopologyDiagnostics: true,
              lastDraftingCommand: 'MASTER_DB_APPLY_FAILED'
          });

          return { ok: false, diagnostic };
      }

      const { segments } = get();
      const target = segments.find((segment) => segment.id === segmentId);

      if (!target) {
          const diagnostic = {
              severity: 'error',
              code: 'MASTER_DB_TARGET_SEGMENT_NOT_FOUND',
              message: `Cannot apply Master DB row ${masterDbRowId}; segment ${segmentId} was not found.`,
              data: { masterDbRowId, segmentId }
          };

          set({
              lastMasterDbApplication: diagnostic,
              topologyDiagnostics: [diagnostic],
              showTopologyDiagnostics: true,
              lastDraftingCommand: 'MASTER_DB_APPLY_FAILED'
          });

          return { ok: false, diagnostic };
      }

      get().saveSnapshot();

      const currentProps = target.properties || {};
      const masterProps = buildMasterDbSegmentProperties(row);

      const updatedSegment = {
          ...target,
          type: masterProps.type,
          properties: {
              ...currentProps,
              ...masterProps
          }
      };

      const diagnostic = {
          severity: 'info',
          code: 'MASTER_DB_COMPONENT_APPLIED',
          message: `Applied ${row.displayName} to segment ${segmentId}.`,
          data: {
              segmentId,
              masterDbRowId: row.id,
              componentLength_mm: row.componentLength_mm,
              componentWeight_kg: row.componentWeight_kg
          }
      };

      set((state) => ({
          segments: state.segments.map((segment) =>
              segment.id === segmentId ? updatedSegment : segment
          ),
          lastMasterDbApplication: diagnostic,
          topologyDiagnostics: [diagnostic],
          showTopologyDiagnostics: true,
          lastDraftingCommand: 'MASTER_DB_APPLY_COMPONENT'
      }));

      return { ok: true, row, segment: updatedSegment, diagnostic };
  },

  splitInsertMasterDbComponentIntoSegment: (segmentId, masterDbRowId, options = {}) => {
      const row = findSketcherMasterComponentRow(masterDbRowId);

      if (!row) {
          const diagnostic = {
              severity: 'error',
              code: 'MASTER_DB_ROW_NOT_FOUND',
              message: `Master DB row was not found: ${masterDbRowId}`,
              data: { masterDbRowId }
          };

          set({
              lastMasterDbApplication: diagnostic,
              topologyDiagnostics: [diagnostic],
              showTopologyDiagnostics: true,
              lastDraftingCommand: 'MASTER_DB_SPLIT_INSERT_FAILED'
          });

          return { ok: false, diagnostic };
      }

      const state = get();
      const target = state.segments.find((segment) => segment.id === segmentId);

      if (!target) {
          const diagnostic = {
              severity: 'error',
              code: 'SPLIT_INSERT_TARGET_SEGMENT_NOT_FOUND',
              message: `Cannot place component; segment ${segmentId} was not found.`,
              data: { segmentId, masterDbRowId }
          };

          set({
              lastMasterDbApplication: diagnostic,
              topologyDiagnostics: [diagnostic],
              showTopologyDiagnostics: true,
              lastDraftingCommand: 'MASTER_DB_SPLIT_INSERT_FAILED'
          });

          return { ok: false, diagnostic };
      }

      const startNode = state.nodes[target.startNode];
      const endNode = state.nodes[target.endNode];

      if (!startNode || !endNode) {
          const diagnostic = {
              severity: 'error',
              code: 'SPLIT_INSERT_SEGMENT_NODE_MISSING',
              message: `Cannot place component on segment ${segmentId}; start or end node is missing.`,
              data: {
                  segmentId,
                  startNode: target.startNode,
                  endNode: target.endNode
              }
          };

          set({
              lastMasterDbApplication: diagnostic,
              topologyDiagnostics: [diagnostic],
              showTopologyDiagnostics: true,
              lastDraftingCommand: 'MASTER_DB_SPLIT_INSERT_FAILED'
          });

          return { ok: false, diagnostic };
      }

      const masterProps = buildMasterDbSegmentProperties(row);
      const segmentLength_mm = vectorLengthMm(startNode.pos, endNode.pos);
      const componentLength_mm = finiteOrNull(masterProps.componentLength_mm);
      const minimumPipeStub_mm = Number(options.minimumPipeStub_mm ?? 1);

      if (!(segmentLength_mm > 0) || !(componentLength_mm > 0)) {
          const diagnostic = {
              severity: 'error',
              code: 'SPLIT_INSERT_INVALID_LENGTH',
              message: `Cannot place component on segment ${segmentId}; segment or component length is invalid.`,
              data: {
                  segmentId,
                  segmentLength_mm,
                  componentLength_mm
              }
          };

          set({
              lastMasterDbApplication: diagnostic,
              topologyDiagnostics: [diagnostic],
              showTopologyDiagnostics: true,
              lastDraftingCommand: 'MASTER_DB_SPLIT_INSERT_FAILED'
          });

          return { ok: false, diagnostic };
      }

      if (componentLength_mm + 2 * minimumPipeStub_mm >= segmentLength_mm) {
          const diagnostic = {
              severity: 'error',
              code: 'SPLIT_INSERT_COMPONENT_TOO_LONG',
              message: `Cannot place ${row.displayName}; component length ${componentLength_mm} mm is too long for selected segment length ${segmentLength_mm.toFixed(3)} mm.`,
              data: {
                  segmentId,
                  masterDbRowId,
                  segmentLength_mm,
                  componentLength_mm,
                  minimumPipeStub_mm
              }
          };

          set({
              lastMasterDbApplication: diagnostic,
              topologyDiagnostics: [diagnostic],
              showTopologyDiagnostics: true,
              lastDraftingCommand: 'MASTER_DB_SPLIT_INSERT_FAILED'
          });

          return { ok: false, diagnostic };
      }

      const requestedPlacementRatioRaw = Number(options.placementRatio ?? 0.5);
      const requestedPlacementRatio = Number.isFinite(requestedPlacementRatioRaw)
          ? requestedPlacementRatioRaw
          : 0.5;

      const halfComponent_mm = componentLength_mm / 2;
      const requestedCenterDistance_mm = segmentLength_mm * requestedPlacementRatio;
      const centerDistance_mm = Math.min(
          Math.max(requestedCenterDistance_mm, halfComponent_mm + minimumPipeStub_mm),
          segmentLength_mm - halfComponent_mm - minimumPipeStub_mm
      );

      const actualPlacementRatio = centerDistance_mm / segmentLength_mm;
      const placementWasClamped = Math.abs(actualPlacementRatio - requestedPlacementRatio) > 1e-6;

      const componentStartDistance_mm = centerDistance_mm - halfComponent_mm;
      const componentEndDistance_mm = centerDistance_mm + halfComponent_mm;

      const componentStartRatio = componentStartDistance_mm / segmentLength_mm;
      const componentEndRatio = componentEndDistance_mm / segmentLength_mm;

      const [componentStartNodeId, componentEndNodeId] = nextPaddedIds(
          Object.keys(state.nodes),
          'N',
          2
      );

      const [upstreamSegmentId, componentSegmentId, downstreamSegmentId] = nextPaddedIds(
          state.segments.map((segment) => segment.id),
          'S',
          3
      );

      const componentStartNode = {
          pos: interpolatePoint(startNode.pos, endNode.pos, componentStartRatio),
          type: 'free',
          generatedBy: 'MASTER_DB_SPLIT_INSERT',
          splitParentSegmentId: target.id,
      };

      const componentEndNode = {
          pos: interpolatePoint(startNode.pos, endNode.pos, componentEndRatio),
          type: 'free',
          generatedBy: 'MASTER_DB_SPLIT_INSERT',
          splitParentSegmentId: target.id,
      };

      const originalProperties = target.properties || {};
      const pipeProperties = sanitizePipeProperties(originalProperties);

      const upstreamPipeSegment = {
          ...target,
          id: upstreamSegmentId,
          type: 'PIPE',
          endNode: componentStartNodeId,
          properties: {
              ...pipeProperties,
              type: 'PIPE',
              splitParentSegmentId: target.id,
              splitRole: 'upstream-pipe',
          }
      };

      const componentSegment = {
          ...target,
          id: componentSegmentId,
          type: masterProps.type,
          startNode: componentStartNodeId,
          endNode: componentEndNodeId,
          properties: buildComponentSegmentProperties(pipeProperties, masterProps, {
              parentSegmentId: target.id,
              placementRatio: actualPlacementRatio,
              requestedPlacementRatio,
              actualPlacementRatio,
              placementWasClamped,
              minimumPipeStub_mm,
              componentCenterDistance_mm: centerDistance_mm,
              componentStartDistance_mm,
              componentEndDistance_mm,
          })
      };

      const downstreamPipeSegment = {
          ...target,
          id: downstreamSegmentId,
          type: 'PIPE',
          startNode: componentEndNodeId,
          properties: {
              ...pipeProperties,
              type: 'PIPE',
              splitParentSegmentId: target.id,
              splitRole: 'downstream-pipe',
          }
      };

      const diagnostic = {
          severity: 'info',
          code: 'MASTER_DB_COMPONENT_SPLIT_INSERTED',
          message: `Placed ${row.displayName} into segment ${segmentId}; segment split into upstream pipe, inline component, and downstream pipe.`,
          data: {
              originalSegmentId: target.id,
              masterDbRowId: row.id,
              upstreamSegmentId,
              componentSegmentId,
              downstreamSegmentId,
              componentStartNodeId,
              componentEndNodeId,
              segmentLength_mm,
              componentLength_mm,
              componentWeight_kg: row.componentWeight_kg,
              requestedPlacementRatio,
              actualPlacementRatio,
              placementWasClamped,
          }
      };

      get().saveSnapshot();

      set((current) => ({
          nodes: {
              ...current.nodes,
              [componentStartNodeId]: componentStartNode,
              [componentEndNodeId]: componentEndNode,
          },
          segments: current.segments.flatMap((segment) =>
              segment.id === target.id
                  ? [upstreamPipeSegment, componentSegment, downstreamPipeSegment]
                  : [segment]
          ),
          selectedSegmentId: componentSegmentId,
          selectedNodeId: null,
          lastMasterDbApplication: diagnostic,
          topologyDiagnostics: [diagnostic],
          showTopologyDiagnostics: true,
          lastDraftingCommand: 'MASTER_DB_SPLIT_INSERT_COMPONENT'
      }));

      return {
          ok: true,
          row,
          diagnostic,
          inserted: {
              originalSegmentId: target.id,
              upstreamSegmentId,
              componentSegmentId,
              downstreamSegmentId,
              componentStartNodeId,
              componentEndNodeId,
          }
      };
  },

  selectedItems: { nodes: [], segments: [] },
  setSelectedItems: (items) => set({ selectedItems: items }),

  importFromComponents: (components) => {
      get().importFromViewerComponents(components);
  },

  importFromViewerComponents: (components, options = {}) => {
      get().saveSnapshot();
      const result = convertViewerComponentsToSketcher(components, {
          source: options.source || 'viewer-components',
          toleranceMm: options.toleranceMm ?? 1.0,
      });

      set({
          nodes: result.nodes || {},
          segments: result.segments || [],
          sourceModel:null,
          importWarnings: (result.diagnostics || []).map((item) => item.message || String(item)),
          lastImportDiagnostics: result.diagnostics || [],
          lastImportLossContract: result.lossContract || [],
          topologyDiagnostics: result.diagnostics || [],
          showTopologyDiagnostics: (result.diagnostics || []).length > 0,
          lastDraftingCommand: 'IMPORT_VIEWER_TO_SKETCHER',
      });

      get().triggerAutoCenter();
      return result;
  },

  importFromCanonicalGeometry: (geometry) => {
      get().saveSnapshot();
      const { nodes, segments, warnings } = canonicalGeometryToSketcher(geometry);
      set({ nodes, segments, sourceModel:null, selectedNodeId: null, selectedSegmentId: null, selectedItems: {nodes: [], segments: []}, importWarnings: warnings || [], ...(Number.isFinite(geometry?.summary?.designTemperature_F) ? { designTemperature: geometry.summary.designTemperature_F } : {}) });
      get().triggerAutoCenter();
  },

  exportToCanonicalGeometry: () => {
      const { nodes, segments, workingPlane, designTemperature } = get();
      return sketcherToCanonicalGeometry(nodes, segments, { source: 'sketcher', unit: 'mm', plane: workingPlane, designTemperature_F: designTemperature });
  },

  exportToComponents: () => {
      const { nodes, segments } = get();
      return buildComponentsFromGraph(nodes, segments);
  },

  // Geometric Actions
  createNode: (pos, type = 'free') => {
      get().saveSnapshot();
      const { nodes } = get();

      let maxNum = 0;
      Object.keys(nodes).forEach(key => {
          if (key.startsWith('N')) {
              const num = parseInt(key.slice(1), 10);
              if (!isNaN(num) && num > maxNum) maxNum = num;
          }
      });

      const nextNumStr = String(maxNum + 1).padStart(3, '0');
      const id = `N${nextNumStr}`;

      set(s => ({ nodes: { ...s.nodes, [id]: { pos, type } } }));
      return id;
  },

  createSegment: (startNodeId, endNodeId, properties = {}) => {
      get().saveSnapshot();
      const { segments, defaultMaterial } = get();

      let maxNum = 0;
      segments.forEach(seg => {
          if (seg.id.startsWith('S')) {
              const num = parseInt(seg.id.slice(1), 10);
              if (!isNaN(num) && num > maxNum) maxNum = num;
          }
      });

      const nextNumStr = String(maxNum + 1).padStart(3, '0');
      const id = `S${nextNumStr}`;
      const segProps = { ...properties };
      if ((segProps.type === undefined || segProps.type === 'PIPE') && segProps.material == null) {
        segProps.material = defaultMaterial || 'CARBON STEEL';
      }

      set(s => ({ segments: [...s.segments, { id, startNode: startNodeId, endNode: endNodeId, ...segProps }] }));
      return id;
  },

  snapCoordinate: (val) => {
      const { snapToGrid, gridSize } = get();
      if (!snapToGrid) return val;
      return Math.round(val / gridSize) * gridSize;
  },

  resolve3DPoint: (point2D) => {
      const { workingPlane, workingElevation, snapCoordinate } = get();
      const x = snapCoordinate(point2D.x);
      const y = snapCoordinate(point2D.y);
      const z = snapCoordinate(point2D.z);
      
      if (workingPlane === 'XY') return [x, y, workingElevation];
      if (workingPlane === 'XZ') return [x, workingElevation, z];
      if (workingPlane === 'YZ') return [workingElevation, y, z];
      return [x, y, z];
  },
  
  clearSketch: () => {
      get().saveSnapshot();
      set({ nodes: {}, segments: [],sourceModel:null,draftingState:{isDrawing:false,startNodeId:null,currentPos:null} });
  },

  exportSketch: (options = {}) => {
      const { nodes, segments, workingPlane, workingElevation, designTemperature, sourceModel } = get();
      const {gridSize,snapToGrid,routeBore,historyLimit}=get();
      const data = { version: 1, workingPlane, workingElevation, designTemperature, nodes, segments, sourceModel, draftingPreferences:{gridSize,snapToGrid,routeBore,historyLimit} };
      const json = JSON.stringify(data, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const stamp = typeof options?.timestamp === 'string' && options.timestamp
        ? options.timestamp
        : `${Object.keys(nodes).length}n-${segments.length}s`;
      a.download = `sketch_${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
  },

  importSketch: (jsonText) => {
      try {
          const data = JSON.parse(jsonText);
          if(data.schema==='inputxml-managed-stage/v1')return get().importStaged(data);
          if (!data.nodes || typeof data.nodes!=='object'||Array.isArray(data.nodes)||!Array.isArray(data.segments)) throw new Error('Invalid sketch file — missing nodes or segments.');
          const prefs=data.draftingPreferences??{};
          set(state=>({history:{past:appendHistory(state.history.past,{...cloneJson({nodes:state.nodes,segments:state.segments,sketchSettings:sketchSettings(state)}),draftingPreferences:{gridSize:state.gridSize,snapToGrid:state.snapToGrid,routeBore:state.routeBore,historyLimit:state.historyLimit},sourceModel:state.sourceModel},state.historyLimit),future:[]}}));
          set({
              nodes: data.nodes,
              segments: data.segments,
              sourceModel:data.sourceModel??null,
              ...(Number.isFinite(prefs.gridSize)&&prefs.gridSize>0?{gridSize:prefs.gridSize}:{}),
              ...(typeof prefs.snapToGrid==='boolean'?{snapToGrid:prefs.snapToGrid}:{}),
              ...(Number.isFinite(prefs.routeBore)&&prefs.routeBore>0?{routeBore:prefs.routeBore}:{}),
              ...(Object.hasOwn(prefs,'historyLimit')?{historyLimit:normalizeHistoryLimit(prefs.historyLimit)}:{}),
              draftingState:{isDrawing:false,startNodeId:null,currentPos:null},selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},
              workingPlane: data.workingPlane || 'XY',
              workingElevation: data.workingElevation ?? 0,
              ...(Number.isFinite(data.designTemperature)?{designTemperature:data.designTemperature}:{}),
              snapNodeId:null,
              importWarnings: [],
          });
          get().triggerAutoCenter();
      } catch (e) {
          alert(`Failed to import sketch: ${e.message}`);
      }
  },

  importStaged: data => get().applyStagedImport(stagedToSketch(data)),
  applyStagedImport: result => {
      get().saveSnapshot();
      set({nodes:result.nodes,segments:result.segments,sourceModel:result.sourceModel,
          selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},
          snapNodeId:null,draftingState:{isDrawing:false,startNodeId:null,currentPos:null},
          importWarnings:result.diagnostics.map(d=>d.message),lastImportDiagnostics:result.diagnostics,
          topologyDiagnostics:result.diagnostics,lastDraftingCommand:'IMPORT_MANAGED_STAGE'});
      get().triggerAutoCenter();return result;
  },
  importUxmlText: async text => {
      const {uxmlToCanonical}=await import('../core/geometry/adapters/uxmlToCanonical.js');
      const result=uxmlToCanonical(text);
      get().importFromCanonicalGeometry(result.geometry);
      set(s=>({sourceModel:{schema:'uxml-source/v1',rawText:text,notes:result.notes},
          importWarnings:[...s.importWarnings,...result.notes],lastDraftingCommand:'IMPORT_UXML'}));
      return result;
  },
  commitRoutePoint: (pos,targetId=null) => {
      const state=get(),next=routePipe(state,pos,targetId);
      if(!next)return false;
      if(next.nodes!==state.nodes||next.segments!==state.segments)get().saveSnapshot();
      set(next);return true;
  },
  setShowTopologyDiagnostics: (show) => set({ showTopologyDiagnostics: show }),

  applyDraftingCommandResult: (result) => {
    const current=get();
    if(result.ok&&((result.nodes&&result.nodes!==current.nodes)||(result.segments&&result.segments!==current.segments)))current.saveSnapshot();
    set({nodes:result.nodes||current.nodes,segments:result.segments||current.segments,
      topologyDiagnostics:result.diagnostics||[],lastDraftingCommand:result.command||null,
      topologyValidationSummary:result.meta?.validationSummary||null,showTopologyDiagnostics:true});
  },

  convertSelectedToBend: () => {
    const { nodes, segments, selectedNodeId } = get();
    const result = convertSelectedNodeToBend({ nodes, segments, selectedNodeId });
    get().applyDraftingCommandResult(result);
  },

  convertSelectedToTee: () => {
    const { nodes, segments, selectedNodeId } = get();
    const result = convertSelectedNodeToTee({ nodes, segments, selectedNodeId });
    get().applyDraftingCommandResult(result);
  },

  convertSelectedToOlet: () => {
    const { nodes, segments, selectedNodeId } = get();
    const result = convertSelectedNodeToOlet({ nodes, segments, selectedNodeId });
    get().applyDraftingCommandResult(result);
  },

  autoConnectPipes: (toleranceMm = 1.0) => {
    const { nodes, segments } = get();
    const result = autoConnectPipesCmd({ nodes, segments, toleranceMm });
    get().applyDraftingCommandResult(result);
  },

  validateTopology: () => {
    const { nodes, segments } = get();
    const result = validateSketchCommand({ nodes, segments });
    get().applyDraftingCommandResult(result);
  },

  lastPCFXRoundtrip: null,

  exportToPCFXObject: () => {
    const state = get();
    return exportSketchGraphToPCFX({ nodes: state.nodes, segments: state.segments, sketchSettings: sketchSettings(state) });
  },

  exportToPCFXFile: () => {
    const pcfx = get().exportToPCFXObject();
    const text = serializePCFX(pcfx);
    downloadTextFile(makePCFXFilename('simplified-analysis-sketch'), text, 'application/json');
    set({ lastPCFXRoundtrip: pcfx, showTopologyDiagnostics: true, lastDraftingCommand: 'EXPORT_PCFX', topologyDiagnostics: pcfx.diagnostics, topologyValidationSummary: null });
  },

  // Replace the graph and edit history only after the complete file has validated.
  importFromPCFXText: (text) => {
    const parsed = parsePCFXText(text);
    const result = parsed.ok ? importPCFXToSketchGraph(parsed.pcfx) : { ok: false, diagnostics: [{ severity: 'error', ...parsed.diagnostic }] };
    const diagnosticState = {
      lastImportDiagnostics: result.diagnostics,
      topologyDiagnostics: result.diagnostics,
      topologyValidationSummary: null,
      showTopologyDiagnostics: true,
    };
    if (!result.ok) {
      set({ ...diagnosticState, lastDraftingCommand: 'IMPORT_PCFX_FAILED' });
      return result;
    }
    set((state) => ({
      ...diagnosticState,
      ...result.sketchSettings,
      nodes: result.nodes,
      segments: result.segments,
      sourceModel:null,
      history: { past: appendHistory(state.history.past,{...cloneJson({nodes:state.nodes,segments:state.segments,sketchSettings:sketchSettings(state)}),sourceModel:state.sourceModel},state.historyLimit), future: [] },
      selectedNodeId: null,
      selectedSegmentId: null,
      selectedItems: { nodes: [], segments: [] },
      snapNodeId: null,
      draftingState: { isDrawing: false, startNodeId: null, currentPos: null },
      autoCenterTrigger: state.autoCenterTrigger + 1,
      importWarnings: [],
      lastImportLossContract: result.lossContract,
      lastPCFXRoundtrip: null,
      lastDraftingCommand: 'IMPORT_PCFX',
    }));
    return result;
  },

  runPCFXRoundtripCheck: () => {
    const state = get();
    const pcfx = get().exportToPCFXObject();
    const parsed = parsePCFXText(serializePCFX(pcfx));
    const imported = parsed.ok ? importPCFXToSketchGraph(parsed.pcfx) : { ok: false, diagnostics: [{ severity: 'error', ...parsed.diagnostic }] };
    const original = { nodes: state.nodes, segments: state.segments, sketchSettings: sketchSettings(state) };
    const validation = validatePCFXRoundtrip(original, imported);
    const diagnostics = imported.ok ? [...imported.diagnostics, ...validation.errors] : validation.errors;
    set({ lastPCFXRoundtrip: { pcfx, imported, validation }, topologyDiagnostics: diagnostics, topologyValidationSummary: null, showTopologyDiagnostics: true, lastDraftingCommand: 'ROUNDTRIP_PCFX' });
  },

  resolveDraftingTarget: (point, targetNodeId, shift, alt) => {
      const s=get(), node=s.nodes[targetNodeId];
      return resolveDraftTarget({point,plane:s.workingPlane,elevation:s.workingElevation,
          start:s.nodes[s.draftingState.startNodeId]?.pos,
          snapNode:node?{id:targetNodeId,pos:node.pos}:null,shift,alt,snap:s.snapCoordinate});
  },
  // Centralized interaction handler for the canvas
  handleInteractionClick: (ePoint, targetNodeId, shiftKey, isAltHeld) => {
      const state = get();
      const { activeTool, createNode, setSelectedNodeId, updateNode } = state;

      const target=state.resolveDraftingTarget(ePoint,targetNodeId,shiftKey,isAltHeld);
      if(!target)return;
      const {targetId,pos:pt3D}=target;

      if (activeTool === 'select') {
           if (targetId) setSelectedNodeId(targetId);
           else setSelectedNodeId(null);
      } else if (activeTool === 'add_node') {
          if (!targetId) {
              createNode(pt3D, 'anchor');
          } else {
              // Convert existing node to anchor
              updateNode(targetId, { type: 'anchor' });
          }
      }
      else if (activeTool === 'draw_pipe') state.commitRoutePoint(pt3D,targetId);
  }
}));

// E2E hook — only exposed when window.__SIMPLIFIED_ANALYSIS_E2E__ is true
if (typeof window !== 'undefined' && window.__SIMPLIFIED_ANALYSIS_E2E__) {
  window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__ = useSketchStore;
}

useSketchStore.subscribe((state, previous) => {
  if(state.transformPreview&&(state.nodes!==previous.nodes||state.segments!==previous.segments||state.selectedItems!==previous.selectedItems||state.selectedNodeId!==previous.selectedNodeId||state.selectedSegmentId!==previous.selectedSegmentId||state.activeTool!==previous.activeTool))useSketchStore.setState({transformPreview:null});
  if (state.nodes === previous.nodes && state.segments === previous.segments && state.designTemperature === previous.designTemperature) return;
  const app = useAppStore.getState();
  app.markResultsStale();
  if (app.analysisPayload?.source === 'sketcher') app.setAnalysisPayload(null);
});

useAppStore.subscribe((state, previous) => {
  if (state.engineeringDefaults !== previous.engineeringDefaults) {
    useSketchStore.getState().syncDefaultsFromAppStore({ previousDefaults: previous.engineeringDefaults });
  }
});
