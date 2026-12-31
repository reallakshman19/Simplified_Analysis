import React, {useState,useLayoutEffect,useRef} from 'react';
import { useSketchStore } from './SketcherStore';
import {exactRouteTarget,routeDirection} from './commands/routeStation.js';
export function DraftingHUD(){
  const draft=useSketchStore(s=>s.draftingState),tool=useSketchStore(s=>s.activeTool);
  const start=useSketchStore(s=>s.nodes[draft.startNodeId]?.pos);
  const bore=useSketchStore(s=>s.routeBore),draftingSpec=useSketchStore(s=>s.draftingSpec),autoElbow=useSketchStore(s=>s.routeElbowChoice);
  const [mode,setMode]=useState('xyz'),[axis,setAxis]=useState('X'),[units,setUnits]=useState('mm'),[text,setText]=useState(''),[message,setMessage]=useState('');
  const coordinate=useRef(null),focusedRoute=useRef(false);
  useLayoutEffect(()=>{
    if(tool!=='draw_pipe'){focusedRoute.current=false;return;}
    if(draft.startNodeId&&!focusedRoute.current){coordinate.current?.focus({preventScroll:true});focusedRoute.current=true;}
  },[tool,draft.startNodeId]);
  if(tool!=='draw_pipe')return null;
  const p=draft.currentPos?[draft.currentPos.x,draft.currentPos.y,draft.currentPos.z]:null;
  const d=p&&start?p.map((v,i)=>v-start[i]):null;
  const resolve=()=>exactRouteTarget({text,inputMode:mode,axis,units,start,direction:routeDirection(useSketchStore.getState(),draft.startNodeId)});
  const typed=resolve();
  const submit=e=>{e.preventDefault();const pos=resolve();
    if(!pos){setMessage('Enter a valid XYZ triple or signed axis length.');return;}
    const s=useSketchStore.getState();
    if(s.commitRoutePoint(pos)){setText('');setMessage('Point committed');}else setMessage(autoElbow?'Route refused: exact elbow angle, dimensional compatibility or clearance invalid. No geometry changed.':'Point unchanged or invalid start.');};
  return <div data-testid="sketcher-drafting-hud" className="absolute bottom-10 left-2 max-w-[calc(100%-16px)] z-20 rounded border border-slate-700 bg-slate-900/95 px-3 py-2 text-xs text-slate-100">
    {p&&<div>XYZ: {p.map(v=>v.toFixed(2)).join(' / ')} mm</div>}
    {d&&<div>ΔXYZ: {d.map(v=>v.toFixed(2)).join(' / ')} mm · Length {Math.hypot(...d).toFixed(2)} mm</div>}
    {autoElbow?<div className="text-amber-200">Exact auto elbow: {autoElbow.query.componentType} · {autoElbow.row.id}<button className="ws-btn ws-btn-sm ml-1" onClick={()=>useSketchStore.getState().setRouteElbowChoice(null)}>Turn auto elbow off</button></div>:<div className="text-slate-400">Auto elbow off · use an exact catalogue row to opt in</div>}
    {draftingSpec&&<div className="text-sky-200">Catalogue NPS {draftingSpec.nps} Sch {draftingSpec.schedule}. Editing DN switches to Manual bore.</div>}
    <form className="flex flex-wrap gap-1 items-center" onSubmit={submit}>
      <select aria-label="Drafting input mode" value={mode} onChange={e=>setMode(e.target.value)} className="ws-input"><option value="xyz">Absolute XYZ</option><option value="axis">Signed axis length</option></select>
      {mode==='axis'&&<select aria-label="Drafting axis" value={axis} onChange={e=>setAxis(e.target.value)} className="ws-input">{['X','Y','Z','-X','-Y','-Z','AUTO','AUTO_CARDINAL'].map(a=><option key={a} value={a}>{a==='AUTO'?'Auto tangent':a==='AUTO_CARDINAL'?'Auto signed cardinal':a}</option>)}</select>}
      <select aria-label="Drafting length units" value={units} onChange={e=>setUnits(e.target.value)} className="ws-input">{['mm','m','in'].map(u=><option key={u}>{u}</option>)}</select>
      <input ref={coordinate} data-testid="sketcher-typed-coordinate" aria-label="Drafting coordinate mm" className="ws-input w-36" value={text} placeholder={mode==='xyz'?'X, Y, Z ('+units+')':'Length ('+units+')'} onChange={e=>setText(e.target.value)}/>
      <button className="ws-btn ws-btn-sm" type="submit" disabled={!typed}>Commit point</button><button className="ws-btn ws-btn-sm" type="button" onClick={()=>useSketchStore.getState().cancelActiveOperation()}>Cancel route</button>
      <label>DN <input aria-label="Drafting nominal bore mm" type="number" min="0" value={bore??''} className="ws-input w-16" onChange={e=>useSketchStore.getState().setRouteBore(e.target.value===''?null:Number(e.target.value))}/></label>
    </form>{typed&&<div data-testid="typed-route-preview">Preview XYZ {typed.map(v=>v.toFixed(3)).join(" / ")} mm{start?" · length "+Math.hypot(...typed.map((v,i)=>v-start[i])).toFixed(3)+" mm":""}</div>}<div role="status">{message}</div>
  </div>;
}
