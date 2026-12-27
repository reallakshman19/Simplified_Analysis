import React from 'react';
import {useSketchStore} from './SketcherStore.js';
import {SourceImport} from './SourceImport.jsx';
export function ReadOnlySketcherToolbar(){
 const store=useSketchStore;
 return <aside className="w-[196px] max-[1100px]:w-[160px] shrink-0 [&_button]:whitespace-normal [&_button]:break-words bg-[#0f172a] border-r border-slate-700 p-2 flex flex-col gap-2 overflow-y-auto text-xs">
  <p className="text-sky-200 font-semibold">View mode · model locked</p>
  <button className="ws-btn ws-btn-sm" onClick={()=>store.getState().setInteractionMode('edit')}>Enter Edit</button>
  <button className="ws-btn ws-btn-sm" onClick={()=>store.getState().toggleNodeLabels()}>Toggle node labels</button>
  <button className="ws-btn ws-btn-sm" onClick={()=>store.getState().toggleLengthLabels()}>Toggle lengths</button>
  <button className="ws-btn ws-btn-sm" onClick={()=>store.getState().toggleSupportSymbols()}>Toggle support symbols</button>
  <button className="ws-btn ws-btn-sm" onClick={()=>store.getState().exportSketch()}>Save native project</button>
  <button className="ws-btn ws-btn-sm" onClick={()=>store.getState().exportToPCFXFile()}>Export PCFX</button>
  <button className="ws-btn ws-btn-sm" onClick={()=>store.getState().validateTopology()}>Validate geometry</button>
  <SourceImport readOnly/>
 </aside>;
}
