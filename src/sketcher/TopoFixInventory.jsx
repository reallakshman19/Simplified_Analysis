import React,{useMemo,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {connectivityInventory} from './topology/spatialEndIndex.js';
export function TopoFixInventory(){const [open,setOpen]=useState(false);return <details onToggle={e=>setOpen(e.currentTarget.open)} className="border rounded border-slate-700"><summary className="p-1">TopoFix · connectivity inventory</summary>{open&&<Inventory/>}</details>;}
function Inventory(){
 const nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),sourceModel=useSketchStore(s=>s.sourceModel);
 const [tol,setTol]=useState('1'),[filter,setFilter]=useState(''),[page,setPage]=useState(0),[mode,setMode]=useState('nearby');
 const r=useMemo(()=>connectivityInventory({nodes,segments,sourceModel},tol.trim()?Number(tol):NaN),[nodes,segments,sourceModel,tol]);
 if(!r)return <label>Tolerance (0–7 mm)<input aria-label="TopoFix audit tolerance" value={tol} onChange={e=>setTol(e.target.value)}/></label>;
 const rows=mode==='groups'?r.groups.map((g,i)=>({label:'Group '+(i+1)+' · '+g.segmentIds.length+' members / '+g.nodeIds.length+' nodes',ids:g.nodeIds})):mode==='ends'?r.ends.map(e=>({label:e.id+' · group '+e.group+(e.protectedPort?' · PROTECTED':''),ids:[e.id]})):mode==='orphans'?r.orphans.map(e=>({label:e.id+' · orphan'+(e.protectedPort?' · PROTECTED':''),ids:[e.id]})):r.nearby.map(e=>({label:e.a+' / '+e.b+' · '+e.distanceMm.toFixed(3)+' mm · '+e.status,ids:[e.a,e.b]}));
 const visible=rows.filter(e=>e.label.toLowerCase().includes(filter.toLowerCase())),pages=Math.max(1,Math.ceil(visible.length/15)),current=Math.min(page,pages-1);
 const focus=ids=>{const s=useSketchStore.getState();s.setSelectedNodeId(null);s.setSelectedSegmentId(null);s.setSelectedItems({nodes:ids,segments:[]});};
 return <div data-testid="topofix-inventory" className="p-1 space-y-1"><div>{r.groups.length} groups · {r.ends.length} ends · {r.orphans.length} orphans · {r.nearby.length} close pairs</div><div>{r.references.filter(x=>!x.status.startsWith('CONNECTED_')).length} unresolved source links · {r.custody.filter(x=>x.status!=='CONNECTED').length} support custody issues</div><p>Read-only inventory. {sourceModel?'Source model: use explicit source reference/support review, not proximity.':'Use Commands → Preview Auto Connect to review eligible pairs.'}</p>{r.truncated&&<p className="text-amber-300">Dense scan capped; not a complete inventory. Reduce tolerance.</p>}
 <input aria-label="TopoFix audit tolerance" className="ws-input w-full" type="number" min="0" max="7" step="any" value={tol} onChange={e=>{setTol(e.target.value);setPage(0);}}/>
 <select aria-label="TopoFix inventory type" className="ws-input" value={mode} onChange={e=>{setMode(e.target.value);setPage(0);}}>{['nearby','groups','ends','orphans'].map(m=><option key={m}>{m}</option>)}</select>
 <input aria-label="Find topology row" className="ws-input w-full" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}/>
 <div className="max-h-40 overflow-auto">{visible.slice(current*15,(current+1)*15).map((e,i)=><div key={i} className="border-t border-slate-700"><span>{e.label}</span> <button className="ws-btn ws-btn-sm" onClick={()=>focus(e.ids)}>Focus</button></div>)}</div><div className="flex justify-between"><button className="ws-btn ws-btn-sm" disabled={!current} onClick={()=>setPage(current-1)}>Previous</button><span>{current+1}/{pages}</span><button className="ws-btn ws-btn-sm" disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Next</button></div></div>;
}
