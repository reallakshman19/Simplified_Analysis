import React,{useEffect,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
export function RepairPreviewPanel(){
  const plan=useSketchStore(s=>s.repairPreview);
  const [selected,setSelected]=useState([]);
  const [tolerance,setTolerance]=useState('1');
  useEffect(()=>{setSelected([]);},[plan]);
  return <div className="space-y-1 text-xs">
    <label className="flex items-center gap-1">Tolerance mm
      <input aria-label="Connection tolerance mm" type="number" min="0" max="7" step="any" value={tolerance}
        className="ws-input w-20" onChange={e=>{setTolerance(e.target.value);useSketchStore.getState().cancelRepairPreview();}}/>
    </label>
    <button data-testid="sketcher-auto-connect" className="ws-btn ws-btn-sm w-full"
      onClick={()=>useSketchStore.getState().autoConnectPipes(tolerance.trim()?Number(tolerance):NaN)}>Preview Auto Connect</button>
    {plan&&<div data-testid="sketcher-repair-preview" className="rounded border border-slate-600 p-2 space-y-1">
      <p role="status">{plan.reason}</p>
      <p>{plan.pairs.length} eligible · {plan.rejected.length} rejected · {plan.groupCount??'–'} groups</p>
      <div className="max-h-48 overflow-auto">
        {plan.pairs.map(p=><label key={p.id} className="block">
          <input type="checkbox" checked={selected.includes(p.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id))}/>
          {' '+p.drop+' → '+p.keep+' · '+p.distanceMm.toFixed(3)+' mm'}
        </label>)}
        {plan.rejected.slice(0,100).map(p=><div key={p.id} className="text-amber-300">{p.keep} / {p.drop}: {p.reason}</div>)}
      </div>
      <button data-testid="sketcher-apply-repair" className="ws-btn ws-btn-sm ws-btn-primary w-full" disabled={!selected.length}
        onClick={()=>useSketchStore.getState().applyRepairPreview(selected)}>Apply selected</button>
      <button className="ws-btn ws-btn-sm w-full" onClick={()=>useSketchStore.getState().cancelRepairPreview()}>Cancel repair</button>
    </div>}
  </div>;
}
