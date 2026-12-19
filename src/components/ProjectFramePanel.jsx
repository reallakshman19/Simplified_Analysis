import React,{useState} from 'react';
import {useAppStore} from '../store/appStore.js';
import {PROJECT_AXES,axisMappingText,sourceOrientation} from '../core/geometry/projectFrame.js';

export function ProjectFramePanel({sourceFrame,appliedOrientation,left=false,onOpenSupportMapper}){
  const frame=useAppStore(s=>s.projectFrame);
  const setFrame=useAppStore(s=>s.setProjectFrame);
  const next=useAppStore(s=>s.nextSourceOrientation);
  const arm=useAppStore(s=>s.armSourceOrientation);
  const [selected,setSelected]=useState('');
  const [draftAxis,setDraftAxis]=useState(null);
  const up=draftAxis??frame.upAxis;
  const map=selected?sourceOrientation(selected,frame.upAxis):null;
  return <details className="relative text-xs" data-testid="project-frame">
    <summary className="ws-btn ws-btn-sm cursor-pointer select-none">Project settings · {frame.upAxis} up · {frame.lengthUnit}</summary>
    <section aria-label="Orientation and units" className={`absolute ${left?'left-0':'right-0'} top-full mt-1 z-50 w-72 max-w-[85vw] grid gap-2 rounded border border-slate-600 bg-slate-900 p-3 shadow-xl text-slate-100`}>
      <div className="font-semibold text-sky-300">Orientation &amp; Units</div>
      {onOpenSupportMapper&&<button type="button" className="ws-btn ws-btn-sm" onClick={e=>{e.currentTarget.closest('details').open=false;onOpenSupportMapper();}}>Support Mapper</button>}
      <label>Project up-axis <select aria-label="Project up-axis" data-testid="3d-simplified-support-load-vertical-axis" className="ws-select ml-2" value={up} onChange={e=>setDraftAxis(e.target.value)}>
        {PROJECT_AXES.map(a=><option key={a} value={a}>{a}</option>)}
      </select></label>
      <div aria-label="Project gravity">{frame.upAxis} up · Gravity −{frame.upAxis}</div>
      {up!==frame.upAxis&&<div className="grid gap-1">
        <p>Changing gravity to −{up} leaves coordinates unchanged and clears previous 3D Calc results.</p>
        <button type="button" className="ws-btn ws-btn-sm" onClick={()=>{setFrame({...frame,upAxis:up});setDraftAxis(null);}}>Apply project up-axis</button>
      </div>}
      <label>Geometry table/coordinates <select aria-label="Geometry display units" className="ws-select ml-2" value={frame.lengthUnit} onChange={e=>setFrame({...frame,lengthUnit:e.target.value})}>
        <option value="mm">mm</option><option value="in">in</option>
      </select></label>
      <p className="text-slate-400">Canvas view and internal millimetres do not change.</p>
      <div className="border-t border-slate-700 pt-2">Source file orientation</div>
      {sourceFrame&&<p>Loaded source: {sourceFrame.verticalAxis?sourceFrame.verticalAxis+' up':'up-axis not declared'} · {sourceFrame.coordinates??'source units not declared'}</p>}
      {appliedOrientation&&<p>Applied on import: {axisMappingText(appliedOrientation)}</p>}
      <label>Up-axis for next source file <select aria-label="Source up-axis for next file" className="ws-select ml-2" value={selected} onChange={e=>setSelected(e.target.value)}>
        <option value="">Not declared</option>
        {PROJECT_AXES.map(a=><option key={a} value={a}>{a}</option>)}
      </select></label>
      <p className="text-slate-400">For PCF and staged JSON. A UXML always stores Z up and is turned to the project by itself.</p>
      {map&&<div aria-label="Preview source axes">{axisMappingText(map)}</div>}
      <button type="button" className="ws-btn ws-btn-sm" disabled={!map} onClick={()=>arm(selected)}>Use for next source import</button>
      {next&&<p role="status">Next successful source import: {next.sourceUpAxis} up → {next.projectUpAxis} up. <button type="button" className="underline" onClick={()=>arm(null)}>Clear</button></p>}
    </section>
  </details>;
}
