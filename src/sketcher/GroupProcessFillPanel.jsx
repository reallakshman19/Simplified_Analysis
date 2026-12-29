import React,{useMemo,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {groupProcessInventory,previewGroupProcessFill,groupProcessCurrent,commitGroupProcessFill} from './commands/groupProcessFill.js';
const labels={temperature_C:'Operating °C',pressure_barg:'Pressure bar(g)',fluidDensity_kg_m3:'Fluid density kg/m³',insulation_mm:'Insulation mm',insulationDensity_kg_m3:'Insulation density kg/m³'};
export function GroupProcessFillPanel(){
 const segments=useSketchStore(s=>s.segments),mode=useSketchStore(s=>s.interactionMode),revision=useSketchStore(s=>s.modelRevision),epoch=useSketchStore(s=>s.interactionEpoch);
 const {groups,ungrouped}=useMemo(()=>groupProcessInventory(segments),[segments]);
 const [key,setKey]=useState(''),[values,setValues]=useState({}),[preview,setPreview]=useState(null),[message,setMessage]=useState(''),[page,setPage]=useState(0);
 const current=preview&&preview.revision===revision&&preview.epoch===epoch&&groupProcessCurrent(useSketchStore.getState(),preview);
 const reset=()=>{setPreview(null);setMessage('');setPage(0);};
 const stage=()=>{const p=previewGroupProcessFill(useSketchStore.getState(),{key,caseId:'OPE1',values});setPreview(p);setPage(0);setMessage(p.ok?p.changes.length+' changes · '+p.skipped.length+' preserved or held · No edits yet.':p.error);};
 const apply=()=>{const tx=commitGroupProcessFill(useSketchStore.getState(),preview);if(tx){useSketchStore.setState(tx);reset();setMessage('Applied one undoable group fill.');}else{reset();setMessage('Stale preview; no model change.');}};
 const rows=[...(preview?.changes??[]),...(preview?.skipped??[])],pages=Math.max(1,Math.ceil(rows.length/20));
 return <details data-testid="group-process-fill" className="border-t border-slate-600 pt-1"><summary>Bulk process fill by line / exact OD &amp; schedule</summary>
 <p>OPE1 working fields only. Existing declared source values and explicit zeros are retained; OPE2 and code allowables remain outside this operation. Working T/P does not replace immutable source or global Calc case authority.</p><p>{groups.length} groups · {ungrouped.length} ungrouped (no declared line or complete OD/schedule)</p>
 {mode==='edit'&&<div className="flex gap-2 flex-wrap items-center"><select className="ws-input" aria-label="Bulk process group" value={key} onChange={e=>{setKey(e.target.value);reset();}}><option value="">Choose group</option>{groups.map(g=><option key={g.key} value={g.key}>{g.label} · {g.ids.length} members</option>)}</select>{Object.entries(labels).map(([k,l])=><label key={k}>{l}<input type="number" step="any" className="ws-input w-20" aria-label={'Group '+l} value={values[k]??''} onChange={e=>{setValues(v=>({...v,[k]:e.target.value}));reset();}}/></label>)}<button className="ws-btn" onClick={stage} disabled={!key}>Preview group blank fill</button>{preview?.ok&&<button className="ws-btn ws-btn-primary" disabled={!current} onClick={apply}>Apply group fill</button>}{preview&&<button className="ws-btn" onClick={reset}>Cancel group preview</button>}</div>}
 {message&&<p role="status">{message}{preview?.ok&&!current?' · STALE':''}</p>}{rows.length>0&&<div data-testid="group-process-ledger"><button className="ws-btn ws-btn-sm" disabled={page===0} onClick={()=>setPage(v=>v-1)}>Previous</button> {page+1}/{pages} <button className="ws-btn ws-btn-sm" disabled={page+1>=pages} onClick={()=>setPage(v=>v+1)}>Next</button>{rows.slice(page*20,(page+1)*20).map((r,i)=><div key={JSON.stringify([r.id,r.field,i])}><button className="ws-btn ws-btn-sm" onClick={()=>useSketchStore.setState({selectedSegmentId:r.id,selectedItems:{nodes:[],segments:[r.id]}})}>{r.id}</button> · {labels[r.field]??'owner'} · {r.reason??('blank → '+r.after)} {r.value!=null?' ('+r.value+')':''}</div>)}</div>}
 </details>;
}
