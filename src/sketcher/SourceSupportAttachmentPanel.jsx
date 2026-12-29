import {previewSourceSupportBatch,commitSourceSupportBatch} from './commands/reviewedSourceRepair.js';
import React,{useMemo,useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {sourceSupportCandidates,attachSourceSupport} from './commands/attachSourceSupport.js';
export function SourceSupportAttachmentPanel({nodeId,nodes,segments}){
 const rows=useMemo(()=>sourceSupportCandidates({nodes,segments},nodeId),[nodes,segments,nodeId]);
 const [pipe,setPipe]=useState(''),[limit,setLimit]=useState(''),[message,setMessage]=useState(''),[preview,setPreview]=useState(null);
 const candidate=rows.find(r=>r.segmentId===pipe);
 if(!rows.length)return null;
 const prepare=()=>{const p=limit.trim()&&candidate?previewSourceSupportBatch(useSketchStore.getState(),[{nodeId,segmentId:pipe}],Number(limit)):null;setPreview(p);setMessage(p?'Review original and proposed position; no restraint inferred.':'No eligible attachment.');};
 const attach=()=>{const next=preview&&preview.limit===Number(limit)&&preview.choices[0].segmentId===pipe?commitSourceSupportBatch(useSketchStore.getState(),preview):null;if(!next){setMessage('Current candidate or entered displacement changed; preview again.');setPreview(null);return;}useSketchStore.setState({...next,selectedNodeId:nodeId});setPreview(null);};
 return <details className="border border-slate-700 rounded p-2 space-y-1"><summary>Reconcile source support location</summary><p className="text-amber-200">Explicitly choose a live same-branch pipe. The original position is retained in provenance. No restraint is assigned.</p><select aria-label="Support attachment pipe" className="ws-input w-full" value={pipe} onChange={e=>{setPipe(e.target.value);setMessage('');}}><option value="">Choose pipe</option>{rows.map(r=><option key={r.segmentId} value={r.segmentId}>{r.segmentId} · {r.distanceMm.toPrecision(6)} mm</option>)}</select>{candidate&&<div>Move to [{candidate.position.map(v=>v.toFixed(6)).join(', ')}] mm</div>}<input aria-label="Maximum support displacement mm" type="number" min="0" step="any" className="ws-input w-full" value={limit} placeholder="Maximum displacement (mm)" onChange={e=>setLimit(e.target.value)}/><button className="ws-btn ws-btn-sm" onClick={prepare}>Preview support location</button>{preview&&<><p>{preview.details[0].original.join(' / ')} → {preview.details[0].position.join(' / ')} mm; {preview.details[0].distanceMm.toFixed(3)} mm</p><button className="ws-btn ws-btn-sm" onClick={attach}>Attach selected support to chosen pipe</button></>}<div role="status">{message}</div></details>;
}
