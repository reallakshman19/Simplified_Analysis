import React, {useState} from 'react';
import { useSketchStore } from './SketcherStore';
import { typedTarget } from './commands/routeTransaction.js';
export function DraftingHUD(){
  const draft=useSketchStore(s=>s.draftingState),tool=useSketchStore(s=>s.activeTool);
  const start=useSketchStore(s=>s.nodes[draft.startNodeId]?.pos);
  const bore=useSketchStore(s=>s.routeBore);
  const [mode,setMode]=useState('xyz'),[axis,setAxis]=useState('X'),[text,setText]=useState(''),[message,setMessage]=useState('');
  if(tool!=='draw_pipe')return null;
  const p=draft.currentPos?[draft.currentPos.x,draft.currentPos.y,draft.currentPos.z]:null;
  const d=p&&start?p.map((v,i)=>v-start[i]):null;
  const submit=e=>{e.preventDefault();const pos=typedTarget(text,mode,start,axis);
    if(!pos){setMessage('Enter a valid XYZ triple or signed axis length.');return;}
    const s=useSketchStore.getState();
    if(s.commitRoutePoint(pos)){setText('');setMessage('Point committed');}else setMessage('Point unchanged or invalid start.');};
  return <div data-testid="sketcher-drafting-hud" className="absolute bottom-10 left-2 z-20 rounded border border-slate-700 bg-slate-900/95 px-3 py-2 text-xs text-slate-100">
    {p&&<div>XYZ: {p.map(v=>v.toFixed(2)).join(' / ')} mm</div>}
    {d&&<div>ΔXYZ: {d.map(v=>v.toFixed(2)).join(' / ')} mm · Length {Math.hypot(...d).toFixed(2)} mm</div>}
    <form className="flex flex-wrap gap-1 items-center" onSubmit={submit}>
      <select aria-label="Drafting input mode" value={mode} onChange={e=>setMode(e.target.value)} className="ws-input"><option value="xyz">Absolute XYZ</option><option value="axis">Signed axis length</option></select>
      {mode==='axis'&&<select aria-label="Drafting axis" value={axis} onChange={e=>setAxis(e.target.value)} className="ws-input">{['X','Y','Z'].map(a=><option key={a}>{a}</option>)}</select>}
      <input data-testid="sketcher-typed-coordinate" aria-label="Drafting coordinate mm" className="ws-input w-36" value={text} placeholder={mode==='xyz'?'X, Y, Z (mm)':'Length (mm)'} onChange={e=>setText(e.target.value)}/>
      <button className="ws-btn ws-btn-sm" type="submit">Commit point</button>
      <label>DN <input aria-label="Drafting nominal bore mm" type="number" min="0" value={bore??''} className="ws-input w-16" onChange={e=>useSketchStore.getState().setRouteBore(e.target.value===''?null:Number(e.target.value))}/></label>
    </form><div role="status">{message}</div>
  </div>;
}
