import {makeNativeSketch} from './adapters/nativeSketchFile.js';
import {portableDirty} from './adapters/replacementProtection.js';
import {pcfxExchangeManifest,readPCFXExchange} from './adapters/neutralExchange.js';
import {withSketchEditGuard,requireSketchEdit} from './commands/sketchEditGuard.js';
import {deleteGraphSelection} from './commands/multiSpanTransaction.js';
import {createNativeFileActions} from './adapters/createNativeFileActions.js';
import {createMasterDbActions} from './commands/createMasterDbActions.js';
import {recordNodeChanges} from './commands/nodeChanges.js';
import {updateSegmentTransaction} from './commands/segmentTransactions.js';
import {bulkSegmentEditTransaction} from './commands/bulkSegmentEdit.js';
import {fillProcessFromFileTransaction} from './commands/fileProcessFill.js';
import {createHistoryActions} from './commands/createHistoryActions.js';
import {appendHistory,normalizeHistoryLimit} from './commands/historyRetention.js';
import { create } from 'zustand';
import {routeWithElbow} from './commands/routeWithElbow.js';
import {captureNodePatch,validNodeUpdate} from './commands/nodePatchHistory.js';
import { resolveDraftingTarget as resolveDraftTarget } from './commands/draftingCoordinates.js';
import { useAppStore } from '../store/appStore.js';
import { resolveEngineeringSettings } from '../core/settings/resolveEngineeringSettings.js';
import { buildGraphFromComponents, buildComponentsFromGraph } from './GraphTranslator.js';
import { sketcherToCanonicalGeometry, canonicalGeometryToSketcher } from '../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import {draftingCommandCommit} from './commands/draftingCommandCommit.js';
import { convertSelectedNodeToBend, convertSelectedNodeToTee, convertSelectedNodeToOlet, autoConnectPipes as autoConnectPipesCmd, commitAutoConnect, validateSketchCommand } from './commands/professionalDraftingCommands.js';
import { exportSketchGraphToPCFX, importPCFXToSketchGraph, validatePCFXRoundtrip } from '../core/pcfx/pcfxRoundtripAdapter.js';
import { serializePCFX, parsePCFXText, downloadTextFile, makePCFXFilename } from '../core/pcfx/pcfxFileUtils.js';
import { convertViewerComponentsToSketcher } from './adapters/viewerToSketcherAdapter.js';


function cloneJson(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}

function sketchSettings({ workingPlane, workingElevation, designTemperature }) {
  return { workingPlane, workingElevation, designTemperature };
}

function sketchGraph({ nodes, segments, sourceModel, sketchCaseProfile }) {
  return { nodes, segments, sourceModel: sourceModel ?? null, ...(sketchCaseProfile!==undefined?{sketchCaseProfile}: {}) };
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

export const useSketchStore = create(withSketchEditGuard((set, get) => ({
  ...createHistoryActions(set,get,{sketchGraph,sketchSettings,cloneJson}),

  interactionMode:'edit', // preserve established authoring entry; View is explicit
  interactionEpoch:0,
  modeNotice:'',
  showEditRequired:()=>set({modeNotice:'View mode is read-only. Enter Edit to change the model.'}),
  cancelActiveOperation:()=>set(s=>({activeTool:'select',draftingState:{isDrawing:false,startNodeId:null,currentPos:null},transformPreview:null,repairPreview:null,snapNodeId:null,interactionEpoch:s.interactionEpoch+1})),
  setInteractionMode:mode=>{if(!['view','edit'].includes(mode))return false;get().cancelActiveOperation();set({interactionMode:mode,modeNotice:''});return true;},
  nodes: {},
  segments: [],
  sourceModel: null,
  sketchCaseProfile:null,
  modelRevision: 0,
  uiRepairReceipts:[],uiRepairReceiptDropped:0,
  routeElbowChoice:null,
  setRouteElbowChoice:choice=>{if(!requireSketchEdit(get()))return false;return set({routeElbowChoice:choice??null});},
  routeBore: 100, // existing drafting bore, now exposed as a setting
  setRouteBore: value => set(s=>({routeBore:value,...(s.draftingSpec && s.draftingSpec.dn!==value?{draftingSpec:null,routeElbowChoice:null}:{})})),
  workingPlane: 'XY', // 'XY', 'XZ', 'YZ'
  workingElevation: 0,
  activeTool: 'select', // 'select', 'draw_pipe', 'add_node'
  snapToGrid: true,
  orthoMode: false,
  draftingSpec: null,

  draftingState: { isDrawing: false, startNodeId: null, currentPos: null },
  snapNodeId: null, // OSnap feature: ID of the node currently hovered for snapping
  setSnapNodeId: (id) => set({ snapNodeId: id }),
  gridSize: 100,
  setSnapToGrid: (snapToGrid) => set({ snapToGrid: Boolean(snapToGrid) }),
  toggleSnapToGrid: () => set((s) => ({ snapToGrid: !s.snapToGrid })),
  setGridSize: (gridSize) => set({ gridSize: Math.max(1, Number(gridSize) || 100) }),
  toggleOrthoMode: () => set((s) => ({ orthoMode: !s.orthoMode })),
  setDraftingSpec: (draftingSpec) => set({
    draftingSpec: draftingSpec ?? null,
    ...(Number.isFinite(draftingSpec?.dn) && draftingSpec.dn > 0 ? { routeBore: draftingSpec.dn } : {}),
    ...(draftingSpec?.material ? { defaultMaterial: draftingSpec.material } : {}),
  }),
  clearSelection: () => set({ selectedNodeId: null, selectedSegmentId: null, selectedStation: null, selectedItems: { nodes: [], segments: [] } }),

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
  showSupportSymbols: true,
  showNodeCoordinates: true,
  showGrid: true,
  labelOpacity: 0.75,
  gridOpacity: 0.32,
  measureMode: false,
  setAnnotationScale: (scale) => set({ annotationScale: scale }),
  toggleNodeLabels: () => set(s => ({ showNodeLabels: !s.showNodeLabels })),
  toggleLengthLabels: () => set(s => ({ showLengthLabels: !s.showLengthLabels })),
  toggleSupportSymbols: () => set(s => ({ showSupportSymbols: !s.showSupportSymbols })),
  toggleNodeCoordinates: () => set(s => ({ showNodeCoordinates: !s.showNodeCoordinates })),
  toggleGrid: () => set(s => ({ showGrid: !s.showGrid })),
  setLabelOpacity: (labelOpacity) => set({ labelOpacity }),
  setGridOpacity: (gridOpacity) => set({ gridOpacity }),
  setMeasureMode: (measureMode) => set({ measureMode }),

  selectedNodeId: null,
  selectedStation:null,
  setSelectedNodeId: (id) => set({ selectedNodeId: id, selectedSegmentId: null,selectedStation:null }),
  updateNode: (id, updates, skipSnapshot = false) => {
      if(!requireSketchEdit(get()))return false;
      if(!validNodeUpdate(get().nodes[id],updates))return false;
      set(s=>({
          nodes:recordNodeChanges(s.nodes,{...s.nodes,[id]:{...s.nodes[id],...updates,...(updates.pos?{pos:[...updates.pos]}:{})}},[id]),
          ...(!skipSnapshot?{history:{past:appendHistory(s.history.past,captureNodePatch(s.nodes,[id]),s.historyLimit),future:[]}}:{})
      }));
      return true;
  },

  deleteNode: id => {if(!requireSketchEdit(get()))return false;const next=deleteGraphSelection(get(),[id],[]);if(next)set(next);return !!next;},
  deleteSelection: () => {if(!requireSketchEdit(get()))return false;const s=get(),next=deleteGraphSelection(s,[s.selectedNodeId,...s.selectedItems.nodes].filter(Boolean),[s.selectedSegmentId,...s.selectedItems.segments].filter(Boolean));if(next)set(next);return !!next;},

  selectedSegmentId: null,
  setSelectedSegmentId: (id,hit=null) => set({ selectedSegmentId: id, selectedNodeId: null,selectedStation:hit?{segmentId:id,hit}:null }),
  updateSegment: (id, updates) => {
      if(!requireSketchEdit(get()))return false;
      const next=updateSegmentTransaction(get(),id,updates);
      if(!next)return false;
      set(next);return true;
  },
  /** WT-01 SP-07: set one field on several segments (Temp, Press, material, schedule, insulation); one undo step. */
  updateSegmentsBulk: (ids, field, value) => {
      if(!requireSketchEdit(get()))return 0;
      const result=bulkSegmentEditTransaction(get(),ids,field,value);
      if(!result)return 0;
      set(result.patch);return result.count;
  },
  fillProcessFromFile: (options = {}) => {
      if(!requireSketchEdit(get()))return 0;
      const result=fillProcessFromFileTransaction(get(),options);
      if(!result)return 0;
      set(result.patch);return result.count;
  },
  deleteSegment: id => {if(!requireSketchEdit(get()))return false;const next=deleteGraphSelection(get(),[],[id]);if(next)set(next);return !!next;},

  ...createMasterDbActions(set,get),

  selectedItems: { nodes: [], segments: [] },
  setSelectedItems: (items) => set({ selectedItems: items }),

  importFromComponents: (components) => {
      get().importFromViewerComponents(components);
  },

  importFromViewerComponents: (components, options = {}) => {
    if(!requireSketchEdit(get()))return false;
      get().saveSnapshot();
      const result = convertViewerComponentsToSketcher(components, {
          source: options.source || 'viewer-components',
          toleranceMm: options.toleranceMm ?? 1.0,
      });

      set({
          nodes: result.nodes || {},
          segments: result.segments || [],
          sourceModel:null,sketchCaseProfile:null,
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
    if(!requireSketchEdit(get()))return false;
      if(geometry?.editableSource?.document?.sourceModel){
        const doc=geometry.editableSource.document,ids=new Set((geometry.segments??[]).map(s=>s.id));
        if(doc.segments.length!==ids.size||doc.segments.some(s=>!ids.has(s.id))){globalThis.alert?.('A source-bearing Viewer selection is not the complete editable source. Open the full source model to preserve custody.');return false;}
        return get().applyNativeDocument(doc);
      }
      get().saveSnapshot();
      const { nodes, segments, warnings } = canonicalGeometryToSketcher(geometry);
      set({ nodes, segments, sourceModel:null,sketchCaseProfile:null,lastImportDiagnostics:[],lastImportLossContract:[],topologyDiagnostics:null, selectedNodeId: null, selectedSegmentId: null, selectedItems: {nodes: [], segments: []}, importWarnings: warnings || [], ...(Number.isFinite(geometry?.summary?.designTemperature_F) ? { designTemperature: geometry.summary.designTemperature_F } : {}) });
      get().triggerAutoCenter();
  },

  exportToCanonicalGeometry: () => {
      const { nodes, segments, workingPlane, designTemperature } = get();
      const geometry=sketcherToCanonicalGeometry(nodes, segments, { source: 'sketcher', unit: 'mm', plane: workingPlane, designTemperature_F: designTemperature });
      return get().sourceModel?{...geometry,editableSource:{scope:'FULL_MODEL',document:makeNativeSketch(get(),useAppStore.getState().projectFrame)}}:geometry;
  },

  exportToComponents: () => {
      const { nodes, segments } = get();
      return buildComponentsFromGraph(nodes, segments);
  },

  // Geometric Actions
  createNode: (pos, type = 'free') => {
    if(!requireSketchEdit(get()))return false;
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
    if(!requireSketchEdit(get()))return false;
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
    if(!requireSketchEdit(get()))return false;
      get().saveSnapshot();
      set({ uiRepairReceipts:[],uiRepairReceiptDropped:0,nodes: {}, segments: [],sourceModel:null,sketchCaseProfile:null,lastImportDiagnostics:[],lastImportLossContract:[],importWarnings:[],topologyDiagnostics:null,selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},draftingState:{isDrawing:false,startNodeId:null,currentPos:null} });
  },

  ...createNativeFileActions(set,get,{cloneJson,sketchSettings}),

  commitRoutePoint: (pos,targetId=null) => {
    if(!requireSketchEdit(get()))return false;
      const state=get(),next=routeWithElbow(state,pos,targetId);
      if(!next)return false;
      set(next);return true;
  },
  setShowTopologyDiagnostics: (show) => set({ showTopologyDiagnostics: show }),

  repairPreview:null,
  cancelRepairPreview:()=>set({repairPreview:null}),
  applyDraftingCommandResult: (result) => set(state=>draftingCommandCommit(state,result)),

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
    if(!requireSketchEdit(get()))return false;
    const state=get(),result=autoConnectPipesCmd({...state,toleranceMm});
    set({...draftingCommandCommit(state,result),repairPreview:result.plan});
  },
  applyRepairPreview:selectedIds=>{
    if(!requireSketchEdit(get()))return false;
    const state=get(),result=commitAutoConnect(state,state.repairPreview,selectedIds);
    set({...draftingCommandCommit(state,result),repairPreview:null});
    return result.ok;
  },

  validateTopology: () => {
    const { nodes, segments } = get();
    const result = validateSketchCommand({ nodes, segments });
    get().applyDraftingCommandResult(result);
  },

  lastPCFXRoundtrip: null,

  exportToPCFXObject: () => {
    const state = get();
    const pcfx=exportSketchGraphToPCFX({ nodes: state.nodes, segments: state.segments, sketchSettings: sketchSettings(state) });
    return pcfxExchangeManifest(state,useAppStore.getState().projectFrame,pcfx);
  },

  exportToPCFXFile: () => {
    const pcfx = get().exportToPCFXObject();
    const text = serializePCFX(pcfx);
    downloadTextFile(makePCFXFilename('simplified-analysis-sketch'), text, 'application/json');
    set({ lastPCFXRoundtrip: pcfx, showTopologyDiagnostics: true, lastDraftingCommand: 'EXPORT_PCFX', topologyDiagnostics: pcfx.diagnostics, topologyValidationSummary: null });
  },

  // Replace the graph and edit history only after the complete file has validated.
  importFromPCFXText: (text,options={}) => {
    if(!requireSketchEdit(get()))return {ok:false,diagnostics:[{severity:'error',message:'Enter Edit to import.'}]};
    const parsed = parsePCFXText(text);
    const result = parsed.ok ? readPCFXExchange(parsed.pcfx,importPCFXToSketchGraph(parsed.pcfx)) : { ok: false, diagnostics: [{ severity: 'error', ...parsed.diagnostic }] };
    const diagnosticState = {
      lastImportDiagnostics: result.diagnostics,
      topologyDiagnostics: result.diagnostics,
      topologyValidationSummary: null,
      showTopologyDiagnostics: true,
    };
    if (!result.ok) {
      set({ topologyDiagnostics:result.diagnostics,topologyValidationSummary:null,showTopologyDiagnostics:true,lastDraftingCommand:'IMPORT_PCFX_FAILED' });
      return result;
    }
    if(options.review&&!options.review().ok)return {ok:false,cancelled:true,diagnostics:[]};
    set((state) => ({
      ...diagnosticState,
      ...result.sketchSettings,
      nodes: result.nodes,
      segments: result.segments,
      sourceModel:null,sketchCaseProfile:null,
      history: { past: appendHistory(state.history.past,{projectFrame:useAppStore.getState().projectFrame,nodes:state.nodes,segments:state.segments,sketchSettings:sketchSettings(state),sourceModel:state.sourceModel,sketchCaseProfile:state.sketchCaseProfile,sourceDiagnosticState:{lastImportDiagnostics:state.lastImportDiagnostics,importWarnings:state.importWarnings,topologyDiagnostics:state.topologyDiagnostics,lastImportLossContract:state.lastImportLossContract}},state.historyLimit), future: [] },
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
    if(result.projectFrame)useAppStore.getState().setProjectFrame(result.projectFrame);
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
          snapNode:node?{id:targetNodeId,pos:node.pos}:null,shift:Boolean(shift||s.orthoMode),alt,snap:s.snapCoordinate});
  },
  // Centralized interaction handler for the canvas
  handleInteractionClick: (ePoint, targetNodeId, shiftKey, isAltHeld) => {
      const state = get();
      const { activeTool, createNode, setSelectedNodeId, updateNode, clearSelection, setSelectedItems } = state;

      const target=state.resolveDraftingTarget(ePoint,targetNodeId,shiftKey,isAltHeld);
      if(!target)return;
      const {targetId,pos:pt3D}=target;

      if (activeTool === 'select') {
           if (targetId) {
               setSelectedNodeId(targetId);
               setSelectedItems({ nodes: [], segments: [] });
           } else {
               clearSelection();
           }
      } else if (activeTool === 'add_node') {
          const matchedId = targetId || Object.entries(state.nodes).find(([, n]) =>
              Math.hypot(n.pos[0] - pt3D[0], n.pos[1] - pt3D[1], n.pos[2] - pt3D[2]) < 0.5
          )?.[0] || null;
          if (!matchedId) {
              createNode(pt3D, 'anchor');
          } else {
              // Convert existing node at this location to anchor instead of creating duplicate node
              updateNode(matchedId, { type: 'anchor' });
          }
      }
      else if (activeTool === 'draw_pipe') state.commitRoutePoint(pt3D,targetId);
  }
})));

// E2E hook — only exposed when window.__SIMPLIFIED_ANALYSIS_E2E__ is true
if (typeof window !== 'undefined' && window.__SIMPLIFIED_ANALYSIS_E2E__) {
  window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__ = useSketchStore;
}

useSketchStore.subscribe((state, previous) => {
  const rules=state.sourceModel?.supportMapping?.rules;
  if(state.sourceModel!==previous.sourceModel&&Array.isArray(rules))useAppStore.getState().setSupportRules(rules);
  if(state.transformPreview&&(state.nodes!==previous.nodes||state.segments!==previous.segments||state.selectedItems!==previous.selectedItems||state.selectedNodeId!==previous.selectedNodeId||state.selectedSegmentId!==previous.selectedSegmentId||state.activeTool!==previous.activeTool))useSketchStore.setState({transformPreview:null});
  if (state.nodes === previous.nodes && state.segments === previous.segments && state.designTemperature === previous.designTemperature && state.sourceModel===previous.sourceModel && state.sketchCaseProfile===previous.sketchCaseProfile) return;
  useSketchStore.setState({modelRevision:(state.modelRevision??0)+1,repairPreview:null,selectedStation:null});
  const app = useAppStore.getState();
  if(app.activeReportContext?.moduleId!=='3d-guided-cantilever')app.markResultsStale();
  if(app.analysisPayload?.source==='sketcher'){
    if(app.activeReportContext?.moduleId==='3d-guided-cantilever')useAppStore.setState({analysisPayload:null});
    else app.setAnalysisPayload(null);
  }
});

useAppStore.subscribe((state, previous) => {
  if (state.engineeringDefaults !== previous.engineeringDefaults) {
    useSketchStore.getState().syncDefaultsFromAppStore({ previousDefaults: previous.engineeringDefaults });
  }
});

if(typeof window!=='undefined'){
 const warn=e=>{if(portableDirty(useSketchStore.getState(),useAppStore.getState().projectFrame)){e.preventDefault();e.returnValue='';}};
 window.addEventListener('beforeunload',warn);
}
