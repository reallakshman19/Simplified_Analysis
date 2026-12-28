import {uiRepairReceipt,appendUiRepairEvidence} from './uiRepairReceipt.js';
import {useAppStore} from '../../store/appStore.js';
import {appendHistory,normalizeHistoryLimit,trimHistory} from './historyRetention.js';
import {captureNodePatch,swapNodePatch,translateSelectedNodes} from './nodePatchHistory.js';
import {previewTransform,commitTransform} from './transformPreview.js';
import {swapGraphPatch} from './graphPatchHistory.js';
function sourceDiagnostics(s){return {lastImportDiagnostics:s.lastImportDiagnostics??[],importWarnings:s.importWarnings??[],topologyDiagnostics:s.topologyDiagnostics??null,lastImportLossContract:s.lastImportLossContract??[]};}
export function createHistoryActions(set,get,{sketchGraph,sketchSettings,cloneJson}){return ({
  history: { past: [], future: [] },
  historyLimit:null,
  setHistoryLimit:value=>set(state=>{const historyLimit=normalizeHistoryLimit(value);return {historyLimit,history:{past:trimHistory(state.history.past,historyLimit),future:trimHistory(state.history.future,historyLimit)}};}),
  transformPreview:null,
  saveSnapshot: () => set((state) => {
      const {sourceModel,...graph}=sketchGraph(state);
      const snapshot = {...cloneJson(graph),sourceModel,sourceDiagnosticState:sourceDiagnostics(state)}; // raw source custody shared; editing commands do not mutate it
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
      const state=get(),preview=previewTransform(state,{kind:'rotate',axis,angle,pivot});
      if(!preview)return null;
      set(commitTransform(state,preview));
      const result=preview.result;return {moved:result.moved,boundaryIds:result.boundaryIds,restraintIds:result.restraintIds};
  },
  undo: () => {if(get().interactionMode==='view')return false;const before=get();let frame;const committed=set((state) => {
      if (state.history.past.length === 0) return state;
      const past = [...state.history.past];
      const previousState = past.pop();
      if(Object.hasOwn(previousState,'caseProfilePatch'))return {sketchCaseProfile:previousState.caseProfilePatch,history:{past,future:[...state.history.future,{caseProfilePatch:state.sketchCaseProfile??null}]}};
      if(previousState.spanPatches||previousState.spanPatch||previousState.segmentReplacements){
          const r=swapGraphPatch(state.nodes,state.segments,previousState);if(!r)return {importWarnings:[...state.importWarnings,'Undo topology no longer matches the recorded transaction. Model unchanged.']};
          return {nodes:r.nodes,segments:r.segments,draftingState:{isDrawing:false,startNodeId:null,currentPos:null},snapNodeId:null,selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},transformPreview:null,history:{past,future:[...state.history.future,r.inverse]}};
      }
      if(previousState.nodePatch){
          const {nodes,inverse}=swapNodePatch(state.nodes,previousState);
          return {nodes,draftingState:{isDrawing:false,startNodeId:null,currentPos:null},snapNodeId:null,selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},transformPreview:null,history:{past,future:[...state.history.future,inverse]}};
      }
      const currentSnapshot = {
          ...sketchGraph(state),
          sourceDiagnosticState:sourceDiagnostics(state),
          ...(previousState.projectFrame&&{projectFrame:useAppStore.getState().projectFrame}),
          ...(previousState.sketchSettings && { sketchSettings: sketchSettings(state) }),
          ...(previousState.draftingPreferences&&{draftingPreferences:{gridSize:state.gridSize,snapToGrid:state.snapToGrid,routeBore:state.routeBore,historyLimit:state.historyLimit}}),
      };
      frame=previousState.projectFrame;
      return {
          ...sketchGraph(previousState),
          ...previousState.sketchSettings,
          ...previousState.draftingPreferences,
          ...(previousState.sourceDiagnosticState||{}),
          draftingState:{isDrawing:false,startNodeId:null,currentPos:null},
          selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},snapNodeId:null,transformPreview:null,
          history: { past, future: [...state.history.future, currentSnapshot] }
      };
  });if(committed&&frame)useAppStore.getState().setProjectFrame(frame);if(before.uiRepairReceipts?.length){const after=get(),p=appendUiRepairEvidence(after,uiRepairReceipt(before,after,'Model history',[],'UNDO'));if(p)set(p);}return committed;},

  redo: () => {if(get().interactionMode==='view')return false;const before=get();let frame;const committed=set((state) => {
      if (state.history.future.length === 0) return state;
      const future = [...state.history.future];
      const nextState = future.pop();
      if(Object.hasOwn(nextState,'caseProfilePatch'))return {sketchCaseProfile:nextState.caseProfilePatch,history:{past:appendHistory(state.history.past,{caseProfilePatch:state.sketchCaseProfile??null},state.historyLimit),future}};
      if(nextState.spanPatches||nextState.spanPatch||nextState.segmentReplacements){
          const r=swapGraphPatch(state.nodes,state.segments,nextState);if(!r)return {importWarnings:[...state.importWarnings,'Redo topology no longer matches the recorded transaction. Model unchanged.']};
          return {nodes:r.nodes,segments:r.segments,draftingState:{isDrawing:false,startNodeId:null,currentPos:null},snapNodeId:null,selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},transformPreview:null,history:{past:appendHistory(state.history.past,r.inverse,state.historyLimit),future}};
      }
      if(nextState.nodePatch){
          const {nodes,inverse}=swapNodePatch(state.nodes,nextState);
          return {nodes,draftingState:{isDrawing:false,startNodeId:null,currentPos:null},snapNodeId:null,selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},history:{past:appendHistory(state.history.past,inverse,state.historyLimit),future}};
      }
      const currentSnapshot = {
          ...sketchGraph(state),
          sourceDiagnosticState:sourceDiagnostics(state),
          ...(nextState.projectFrame&&{projectFrame:useAppStore.getState().projectFrame}),
          ...(nextState.sketchSettings && { sketchSettings: sketchSettings(state) }),
          ...(nextState.draftingPreferences&&{draftingPreferences:{gridSize:state.gridSize,snapToGrid:state.snapToGrid,routeBore:state.routeBore,historyLimit:state.historyLimit}}),
      };
      frame=nextState.projectFrame;
      return {
          ...sketchGraph(nextState),
          ...nextState.sketchSettings,
          ...nextState.draftingPreferences,
          ...(nextState.sourceDiagnosticState||{}),
          draftingState:{isDrawing:false,startNodeId:null,currentPos:null},
          selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},snapNodeId:null,transformPreview:null,
          history: { past: appendHistory(state.history.past,currentSnapshot,state.historyLimit), future }
      };
  });if(committed&&frame)useAppStore.getState().setProjectFrame(frame);if(before.uiRepairReceipts?.length){const after=get(),p=appendUiRepairEvidence(after,uiRepairReceipt(before,after,'Model history',[],'REDO'));if(p)set(p);}return committed;},

});}
