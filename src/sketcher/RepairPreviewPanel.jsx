import {recordUiRepair} from './adapters/recordUiRepair.js';
import React,{useEffect,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
export function RepairPreviewPanel(){
  const plan=useSketchStore(s=>s.repairPreview);
  const [selected,setSelected]=useState([]),[query,setQuery]=useState(''),[page,setPage]=useState(0);
  const [tolerance,setTolerance]=useState('1');
  useEffect(()=>{setSelected([]);setPage(0);},[plan]);
  const rows=plan?[...plan.pairs.map(p=>({...p,eligible:true})),...plan.rejected].filter(p=>[p.keep,p.drop,p.reason].join(" ").toLowerCase().includes(query.toLowerCase())):[],pages=Math.max(1,Math.ceil(rows.length/20)),current=Math.min(page,pages-1);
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
      <input aria-label="Filter repair pairs" className="ws-input w-full" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
      <div className="max-h-48 overflow-auto">{rows.slice(current*20,(current+1)*20).map(p=><div key={p.id} className={p.eligible?'':'text-amber-300'}>{p.eligible&&<label><input type="checkbox" checked={selected.includes(p.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id))}/> Select </label>}{p.drop} → {p.keep} · {p.distanceMm.toFixed(3)} mm {p.reason??'eligible'} <button className="ws-btn ws-btn-sm" onClick={()=>{const s=useSketchStore.getState();s.setSelectedItems({nodes:[p.keep,p.drop],segments:[]});}}>Focus</button></div>)}</div>
      <div className="flex justify-between"><button className="ws-btn ws-btn-sm" disabled={!current} onClick={()=>setPage(current-1)}>Previous</button><span>{current+1}/{pages} · {selected.length} selected</span><button className="ws-btn ws-btn-sm" disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Next</button></div>
      <button data-testid="sketcher-apply-repair" className="ws-btn ws-btn-sm ws-btn-primary w-full" disabled={!selected.length}
        onClick={()=>{const before=useSketchStore.getState(),pairs=plan.pairs.filter(p=>selected.includes(p.id));if(before.applyRepairPreview(selected))recordUiRepair(before,'Reviewed authored connection',pairs);}}>Apply selected</button>
      <button className="ws-btn ws-btn-sm w-full" onClick={()=>useSketchStore.getState().cancelRepairPreview()}>Cancel repair</button>
    </div>}
  </div>;
}
