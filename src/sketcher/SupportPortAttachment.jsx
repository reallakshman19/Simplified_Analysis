import React,{useMemo,useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {supportPortCandidates,attachSupportAtPort} from './commands/attachSupportAtPort.js';
export function SupportPortAttachment({nodeId,nodes,segments}){
 const candidates=useMemo(()=>supportPortCandidates({nodes,segments},nodeId),[nodes,segments,nodeId]);
 const [id,setId]=useState(''),[limit,setLimit]=useState(''),[basis,setBasis]=useState(''),[message,setMessage]=useState('');
 if(!candidates.length)return null;
 const apply=()=>{const next=limit.trim()?attachSupportAtPort(useSketchStore.getState(),nodeId,id,Number(limit),basis):null;if(next)useSketchStore.setState(next);else setMessage('No attachment applied: verify live port, displacement and source basis.');};
 return <details className="border border-slate-700 rounded p-2 space-y-1"><summary>Attach to existing source branch port</summary><p>Choose a live same-branch port using drawing evidence. Existing target restraints stay unchanged; no new restraint is inferred.</p><select className="ws-input w-full" aria-label="Existing support target port" value={id} onChange={e=>setId(e.target.value)}><option value="">Choose port</option>{candidates.map(c=><option key={c.id} value={c.id}>{c.id} · {c.distanceMm.toPrecision(6)} mm</option>)}</select><input className="ws-input w-full" aria-label="Existing port displacement limit mm" type="number" min="0" step="any" placeholder="Maximum displacement (mm)" value={limit} onChange={e=>setLimit(e.target.value)}/><input className="ws-input w-full" aria-label="Support port engineering basis" placeholder="Drawing / source evidence" value={basis} onChange={e=>setBasis(e.target.value)}/><button className="ws-btn ws-btn-sm" onClick={apply}>Attach to chosen existing port</button><p role="status">{message}</p></details>;
}
