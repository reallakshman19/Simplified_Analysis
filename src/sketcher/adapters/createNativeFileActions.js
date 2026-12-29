import {markPortableSaved} from './replacementProtection.js';
import {requireSketchEdit} from '../commands/sketchEditGuard.js';
import {withSupportProfile} from '../commands/supportMapper.js';
import {useAppStore} from '../../store/appStore.js';
import {makeNativeSketch,validateNativeSketch} from './nativeSketchFile.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {appendHistory,normalizeHistoryLimit} from '../commands/historyRetention.js';
export function createNativeFileActions(set,get,{cloneJson,sketchSettings}){return ({
  exportSketch: (options = {}) => {
      const data=makeNativeSketch(get(),useAppStore.getState().projectFrame);
      const {nodes,segments}=data;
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
      markPortableSaved(get(),useAppStore.getState().projectFrame);
  },

  importSketch: (jsonText) => {
      try {
          const data = JSON.parse(jsonText);
          if(data.schema==='inputxml-managed-stage/v1')return get().importStaged(data);
          return get().applyNativeDocument(data);
      } catch(e){alert('Failed to import sketch: '+e.message);return false;}
  },

  applyNativeDocument: data => {
      if(!requireSketchEdit(get()))return false;
      try {
          const nativeSettings=validateNativeSketch(data);
          const prefs=data.draftingPreferences??{};
          const diagnostics=Array.isArray(data.sourceDiagnostics)?data.sourceDiagnostics.filter(d=>d&&typeof d.message==='string'):[];
          set(state=>({
              history:{past:appendHistory(state.history.past,{projectFrame:useAppStore.getState().projectFrame,nodes:state.nodes,segments:state.segments,sketchSettings:sketchSettings(state),draftingPreferences:{gridSize:state.gridSize,snapToGrid:state.snapToGrid,routeBore:state.routeBore,historyLimit:state.historyLimit},sourceModel:state.sourceModel,sketchCaseProfile:state.sketchCaseProfile??null,sourceDiagnosticState:{lastImportDiagnostics:state.lastImportDiagnostics,importWarnings:state.importWarnings,topologyDiagnostics:state.topologyDiagnostics,lastImportLossContract:state.lastImportLossContract}},state.historyLimit),future:[]},
              uiRepairReceipts:[],uiRepairReceiptDropped:0,
              nodes: data.nodes,
              segments: data.segments,
              sourceModel:data.sourceModel??null,
              ...(Number.isFinite(prefs.gridSize)&&prefs.gridSize>0?{gridSize:prefs.gridSize}:{}),
              ...(typeof prefs.snapToGrid==='boolean'?{snapToGrid:prefs.snapToGrid}:{}),
              ...(Number.isFinite(prefs.routeBore)&&prefs.routeBore>0?{routeBore:prefs.routeBore}:{}),
              ...(Object.hasOwn(prefs,'historyLimit')?{historyLimit:normalizeHistoryLimit(prefs.historyLimit)}:{}),
              draftingState:{isDrawing:false,startNodeId:null,currentPos:null},selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},
              sketchCaseProfile:null,...nativeSettings,
              transformPreview:null,
              snapNodeId:null,
              importWarnings: diagnostics.map(d=>d.message),lastImportDiagnostics:diagnostics,lastImportLossContract:data.sourceLossContract??[],topologyDiagnostics:diagnostics.length?diagnostics:null,
          }));
          if(data.projectFrame)useAppStore.getState().setProjectFrame(data.projectFrame);
          get().triggerAutoCenter();return true;
      } catch (e) {
          alert(`Failed to import sketch: ${e.message}`);return false;
      }
  },

  importStaged: data => importWithFrame(get,'staged',data),
  applyStagedImport: result => get().applySourceImport(result),
  applySourceImport: input => {
      if(!requireSketchEdit(get()))return false;
      if(input.authoredDocument){const ok=get().applyNativeDocument({...input.authoredDocument,sourceDiagnostics:input.diagnostics});return ok?input:false;}
      const result=withSupportProfile(input,input.sourceModel?.supportMapping?.rules??useAppStore.getState().supportRules);
      get().saveSnapshot();
      set({uiRepairReceipts:[],uiRepairReceiptDropped:0,nodes:result.nodes,segments:result.segments,sketchCaseProfile:null,sourceModel:{...result.sourceModel,initialSketchDesignTemperature:get().designTemperature},
          selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},
          snapNodeId:null,transformPreview:null,draftingState:{isDrawing:false,startNodeId:null,currentPos:null},
          importWarnings:result.diagnostics.map(d=>d.message),lastImportDiagnostics:result.diagnostics,
          topologyDiagnostics:result.diagnostics,lastImportLossContract:result.lossContract??[],lastDraftingCommand:result.summary?.sourceFormat==='uxml'?'IMPORT_UXML':result.summary?.sourceFormat==='pcf'?'IMPORT_PCF':'IMPORT_MANAGED_STAGE'});
      get().triggerAutoCenter();return result;
  },
  importUxmlText: async text => {const {isCii14ReviewedExchange,prepareCii14ReviewedExchange}=await import('./cii14ReviewedExchange.js');if(!isCii14ReviewedExchange(text))return importWithFrame(get,'uxml',text);if(!requireSketchEdit(get()))return false;const app=useAppStore.getState(),before=get(),r=await prepareCii14ReviewedExchange(text,{verticalAxis:app.projectFrame.upAxis,orientation:app.nextSourceOrientation});if(get().nodes!==before.nodes||get().segments!==before.segments||get().sourceModel!==before.sourceModel)return false;return get().applySourceImport(r);},

});}
function importWithFrame(get,format,payload){
  if(!requireSketchEdit(get()))return false;
  const app=useAppStore.getState(),orientation=app.nextSourceOrientation;
  const result=get().applySourceImport(prepareSourceImport(format,payload,{verticalAxis:app.projectFrame.upAxis,orientation}));
  if(result)app.consumeSourceOrientation(orientation);
  return result;
}
