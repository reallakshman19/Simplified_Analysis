import {deleteGraphSelection} from './commands/multiSpanTransaction.js';
import {createNativeFileActions} from './adapters/createNativeFileActions.js';
import {createMasterDbActions} from './commands/createMasterDbActions.js';
import {recordNodeChanges} from './commands/nodeChanges.js';
import {updateSegmentTransaction} from './commands/segmentTransactions.js';
import {createHistoryActions} from './commands/createHistoryActions.js';
import {appendHistory,normalizeHistoryLimit} from './commands/historyRetention.js';
import { create } from 'zustand';
import { routeHistoryTransaction } from './commands/routeTransaction.js';
import {captureNodePatch,validNodeUpdate} from './commands/nodePatchHistory.js';
import { resolveDraftingTarget as resolveDraftTarget } from './commands/draftingCoordinates.js';
import { useAppStore } from '../store/appStore.js';
import { resolveEngineeringSettings } from '../core/settings/resolveEngineeringSettings.js';
import { buildGraphFromComponents, buildComponentsFromGraph } from './GraphTranslator.js';
import { sketcherToCanonicalGeometry, canonicalGeometryToSketcher } from '../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { convertSelectedNodeToBend, convertSelectedNodeToTee, convertSelectedNodeToOlet, autoConnectPipes as autoConnectPipesCmd, AUTO_CONNECT_INITIAL_SETTINGS, validateSketchCommand } from './commands/professionalDraftingCommands.js';
import { exportSketchGraphToPCFX, importPCFXToSketchGraph, validatePCFXRoundtrip } from '../core/pcfx/pcfxRoundtripAdapter.js';
import { serializePCFX, parsePCFXText, downloadTextFile, makePCFXFilename } from '../core/pcfx/pcfxFileUtils.js';
import { convertViewerComponentsToSketcher } from './adapters/viewerToSketcherAdapter.js';


function cloneJson(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}

function sketchSettings({ workingPlane, workingElevation, designTemperature }) {
  return { workingPlane, workingElevation, designTemperature };
}

function sketchGraph({ nodes, segments, sourceModel }) {
  return { nodes, segments, sourceModel: sourceModel ?? null };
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

export const useSketchStore = create((set, get) => ({
  ...createHistoryActions(set,get,{sketchGraph,sketchSettings,cloneJson}),

  nodes: {},
  segments: [],
  sourceModel: null,
  modelRevision: 0,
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
          nodes:recordNodeChanges(s.nodes,{...s.nodes,[id]:{...s.nodes[id],...updates,...(updates.pos?{pos:[...updates.pos]}:{})}},[id]),
          ...(!skipSnapshot?{history:{past:appendHistory(s.history.past,captureNodePatch(s.nodes,[id]),s.historyLimit),future:[]}}:{})
      }));
      return true;
  },

  deleteNode: id => {const next=deleteGraphSelection(get(),[id],[]);if(next)set(next);return !!next;},
  deleteSelection: () => {const s=get(),next=deleteGraphSelection(s,[s.selectedNodeId,...s.selectedItems.nodes].filter(Boolean),[s.selectedSegmentId,...s.selectedItems.segments].filter(Boolean));if(next)set(next);return !!next;},

  selectedSegmentId: null,
  setSelectedSegmentId: (id) => set({ selectedSegmentId: id, selectedNodeId: null }),
  updateSegment: (id, updates) => {
      const next=updateSegmentTransaction(get(),id,updates);
      if(!next)return false;
      set(next);return true;
  },
  deleteSegment: id => {const next=deleteGraphSelection(get(),[],[id]);if(next)set(next);return !!next;},

  ...createMasterDbActions(set,get),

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

  ...createNativeFileActions(set,get,{cloneJson,sketchSettings}),

  commitRoutePoint: (pos,targetId=null) => {
      const state=get(),next=routeHistoryTransaction(state,pos,targetId);
      if(!next)return false;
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

  autoConnectSettings:{...AUTO_CONNECT_INITIAL_SETTINGS},
  setAutoConnectSetting:(key,value)=>set(state=>({autoConnectSettings:{...state.autoConnectSettings,[key]:value}})),
  autoConnectBusy:false,
  autoConnectPipes: async (toleranceMm,selectedOnly=false) => {
    const before=get();if(before.autoConnectBusy)return null;
    const selectedIds=selectedOnly?[before.selectedNodeId,before.selectedSegmentId,...before.selectedItems.nodes,...before.selectedItems.segments].filter(Boolean):null;
    const input={nodes:before.nodes,segments:before.segments,sourceModel:before.sourceModel,config:{...before.autoConnectSettings,...(Number.isFinite(toleranceMm)?{toleranceMm}:{})},selectedIds};
    set({autoConnectBusy:true});
    let worker;
    try{
      const result=typeof Worker==='undefined'?autoConnectPipesCmd(input):await new Promise((resolve,reject)=>{
        worker=new Worker(new URL('./commands/autoConnect.worker.js',import.meta.url),{type:'module'});
        worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.result);
        worker.onerror=event=>reject(Error(event.message||'Auto Connect worker failed'));
        worker.postMessage(input);
      });
      const state=get();if(state.nodes!==before.nodes||state.segments!==before.segments||state.sourceModel!==before.sourceModel){set({topologyDiagnostics:[{severity:'warn',code:'AUTO_CONNECT_MODEL_CHANGED',message:'Model changed while Auto Connect ran; run again on the current geometry.'}],showTopologyDiagnostics:true});return null;}
      if(result.receipts.length){
        state.saveSnapshot();
        const resolve=id=>{while(result.remap[id])id=result.remap[id];return id;};
        set({nodes:result.nodes,segments:result.segments,sourceModel:result.sourceModel,
          selectedNodeId:resolve(state.selectedNodeId),selectedItems:{...state.selectedItems,nodes:[...new Set(state.selectedItems.nodes.map(resolve))]},snapNodeId:null,transformPreview:null,draftingState:{isDrawing:false,startNodeId:null,currentPos:null}});
      }
      set({topologyDiagnostics:result.diagnostics,lastDraftingCommand:result.command,topologyValidationSummary:result.meta.validationSummary,showTopologyDiagnostics:true});return result;
    }catch(error){set({topologyDiagnostics:[{severity:'warn',code:'AUTO_CONNECT_FAILED',message:String(error.message??error)}],showTopologyDiagnostics:true});return null;}
    finally{worker?.terminate();set({autoConnectBusy:false});}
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
  if (state.nodes === previous.nodes && state.segments === previous.segments && state.designTemperature === previous.designTemperature && state.sourceModel===previous.sourceModel) return;
  useSketchStore.setState({modelRevision:(state.modelRevision??0)+1});
  const app = useAppStore.getState();
  app.markResultsStale();
  if (app.analysisPayload?.source === 'sketcher') app.setAnalysisPayload(null);
});

useAppStore.subscribe((state, previous) => {
  if (state.engineeringDefaults !== previous.engineeringDefaults) {
    useSketchStore.getState().syncDefaultsFromAppStore({ previousDefaults: previous.engineeringDefaults });
  }
});
