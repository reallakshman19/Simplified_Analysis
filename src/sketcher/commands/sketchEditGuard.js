// Guard both the store's own setter and public setState: the Sketcher has
// command closures AND panels that apply pure transaction patches directly.
const protectedKeys=new Set(['nodes','segments','sourceModel','sketchCaseProfile','designTemperature','history','historyLimit','defaultMaterial','pipeDataSource','materialDataSource','projectUnitSystem','routeBore','routeElbowChoice','draftingSpec']);
export function canApplySketchPatch(state,patch,replace=false){
 if(state?.interactionMode!=='view')return true;
 if(replace||!patch||typeof patch!=='object')return false;
 return !Object.entries(patch).some(([k,v])=>protectedKeys.has(k)&&v!==state[k]||
  k==='activeTool'&&v!=='select'||k==='transformPreview'&&v!=null||k==='repairPreview'&&v!=null||
  k==='draftingState'&&v?.isDrawing);
}
export function withSketchEditGuard(creator){
 return (rawSet,get,api)=>{
   const guardedSet=(update,replace=false)=>{
     const prev=get();const next=typeof update==='function'?update(prev):update;
     if(!canApplySketchPatch(prev,next,replace)){
       rawSet({modeNotice:'View mode is read-only. Enter Edit to change the model.'});return false;
     }
     rawSet(next,replace);return true;
   };
   api.setState=guardedSet;
   return creator(guardedSet,get,api);
 };
}
export function requireSketchEdit(state){
 if(state.interactionMode==='view'){state.showEditRequired?.();return false;}
 return true;
}
