import React from 'react';
import {MousePointer2,PenTool,Triangle} from 'lucide-react';
import {useSketchStore} from './SketcherStore';
export function WorkspaceRibbon(){
  const tool=useSketchStore(s=>s.activeTool),setTool=useSketchStore(s=>s.setActiveTool),plane=useSketchStore(s=>s.workingPlane),setPlane=useSketchStore(s=>s.setWorkingPlane);
  const mode=useSketchStore(s=>s.interactionMode);
  return <nav aria-label="Model drafting ribbon" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-700 bg-[#111c2d] px-2 py-1.5 text-xs text-slate-200">
    <span className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Draft</span>
    {[[MousePointer2,'select','Select / Edit'],[PenTool,'draw_pipe','Draw Pipe'],[Triangle,'add_node','Place Anchor']].map(([Icon,id,label])=><button key={id} type="button" title={label} disabled={mode==='view'&&id!=='select'} aria-pressed={tool===id} className={'ws-btn ws-btn-sm '+(tool===id?'ws-btn-primary':'')} onClick={()=>setTool(id)}><Icon size={14} aria-hidden="true"/><span>{label}</span></button>)}
    <div className="w-px self-stretch bg-slate-700"/>
    <label className="flex items-center gap-1"><span className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Working plane</span><select aria-label="Working plane" className="ws-select" value={plane} onChange={e=>setPlane(e.target.value)}>{['XY','XZ','YZ'].map(p=><option key={p}>{p}</option>)}</select></label>
    <span className="ml-auto text-slate-400">{mode==='view'?'Read-only inspection. Enter Edit to modify geometry.':'Select an entity to edit its engineering properties.'}</span>
  </nav>;
}
