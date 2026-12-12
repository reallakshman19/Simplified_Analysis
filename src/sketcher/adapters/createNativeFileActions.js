import {validateNativeSketch} from './nativeSketchFile.js';
import {stagedToSketch} from './stagedToSketch.js';
import {appendHistory,normalizeHistoryLimit} from '../commands/historyRetention.js';
export function createNativeFileActions(set,get,{cloneJson,sketchSettings}){return ({
  exportSketch: (options = {}) => {
      const { nodes, segments, workingPlane, workingElevation, designTemperature, sourceModel, lastImportDiagnostics } = get();
      const {gridSize,snapToGrid,routeBore,historyLimit,autoConnectSettings}=get();
      const data = { version: 1, savedModelRevision:get().modelRevision, workingPlane, workingElevation, designTemperature, nodes, segments, sourceModel, sourceDiagnostics:lastImportDiagnostics, draftingPreferences:{gridSize,snapToGrid,routeBore,historyLimit,autoConnectSettings} };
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
          return get().applyNativeDocument(data);
      } catch(e){alert('Failed to import sketch: '+e.message);return false;}
  },

  applyNativeDocument: data => {
      try {
          const nativeSettings=validateNativeSketch(data);
          const prefs=data.draftingPreferences??{};
          const diagnostics=Array.isArray(data.sourceDiagnostics)?data.sourceDiagnostics.filter(d=>d&&typeof d.message==='string'):[];
          set(state=>({
              history:{past:appendHistory(state.history.past,{nodes:state.nodes,segments:state.segments,sketchSettings:sketchSettings(state),draftingPreferences:{gridSize:state.gridSize,snapToGrid:state.snapToGrid,routeBore:state.routeBore,historyLimit:state.historyLimit,autoConnectSettings:state.autoConnectSettings},sourceModel:state.sourceModel,sourceDiagnosticState:{lastImportDiagnostics:state.lastImportDiagnostics,importWarnings:state.importWarnings,topologyDiagnostics:state.topologyDiagnostics}},state.historyLimit),future:[]},
              nodes: data.nodes,
              segments: data.segments,
              sourceModel:data.sourceModel??null,
              ...(Number.isFinite(prefs.gridSize)&&prefs.gridSize>0?{gridSize:prefs.gridSize}:{}),
              ...(typeof prefs.snapToGrid==='boolean'?{snapToGrid:prefs.snapToGrid}:{}),
              ...(Number.isFinite(prefs.routeBore)&&prefs.routeBore>0?{routeBore:prefs.routeBore}:{}),
              ...(Object.hasOwn(prefs,'historyLimit')?{historyLimit:normalizeHistoryLimit(prefs.historyLimit)}:{}),
              ...(prefs.autoConnectSettings&&typeof prefs.autoConnectSettings==='object'?{autoConnectSettings:{...state.autoConnectSettings,...Object.fromEntries(Object.entries(prefs.autoConnectSettings).filter(([k,v])=>Object.hasOwn(state.autoConnectSettings,k)&&Number.isFinite(v)&&v>=0&&(k!=='toleranceMm'||v<=25)&&(k!=='angleDeg'||v<=90)&&(k!=='maxPasses'||Number.isInteger(v)&&v>=1&&v<=50)))}}:{}),
              draftingState:{isDrawing:false,startNodeId:null,currentPos:null},selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},
              ...nativeSettings,
              transformPreview:null,
              snapNodeId:null,
              importWarnings: diagnostics.map(d=>d.message),lastImportDiagnostics:diagnostics,topologyDiagnostics:diagnostics.length?diagnostics:null,
          }));
          get().triggerAutoCenter();return true;
      } catch (e) {
          alert(`Failed to import sketch: ${e.message}`);return false;
      }
  },

  importStaged: data => get().applyStagedImport(stagedToSketch(data)),
  applyStagedImport: result => {
      get().saveSnapshot();
      set({nodes:result.nodes,segments:result.segments,sourceModel:result.sourceModel,
          selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},
          snapNodeId:null,transformPreview:null,draftingState:{isDrawing:false,startNodeId:null,currentPos:null},
          importWarnings:result.diagnostics.map(d=>d.message),lastImportDiagnostics:result.diagnostics,
          topologyDiagnostics:result.diagnostics,lastDraftingCommand:'IMPORT_MANAGED_STAGE'});
      get().triggerAutoCenter();return result;
  },
  importUxmlText: async text => {
      const {uxmlToCanonical}=await import('../../core/geometry/adapters/uxmlToCanonical.js');
      const result=uxmlToCanonical(text);
      get().importFromCanonicalGeometry(result.geometry);
      set(s=>({sourceModel:{schema:'uxml-source/v1',rawText:text,notes:result.notes},
          importWarnings:[...s.importWarnings,...result.notes],lastDraftingCommand:'IMPORT_UXML'}));
      return result;
  },

});}
