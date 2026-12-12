import {liveSupportCustody} from './commands/liveSupportCustody.js';
import {uniqueSupportChoices} from './commands/supportReviewChoices.js';
import React,{useMemo,useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {sourceSupportReviewRows,attachSourceSupports} from './commands/attachSourceSupport.js';
export function SourceSupportReview(){
 const [open,setOpen]=useState(false);
 return <section className="border border-slate-700 rounded p-1"><button className="ws-btn ws-btn-sm w-full" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>Review unattached source supports</button>{open&&<Review/>}</section>;
}
function Review(){
 const nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments);
 const source=useSketchStore(s=>s.sourceModel);
 const custody=useMemo(()=>liveSupportCustody(nodes,segments,source),[nodes,segments,source]);
 const rows=useMemo(()=>sourceSupportReviewRows({nodes,segments}),[nodes,segments]);
 const [choices,setChoices]=useState({}),[limit,setLimit]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0),[message,setMessage]=useState('');
 const visible=rows.filter(r=>[r.nodeId,r.branchId,...r.recordIds].join(' ').toLowerCase().includes(query.toLowerCase())),size=12,current=Math.min(page,Math.max(0,Math.ceil(visible.length/size)-1));
 const apply=()=>{
  const s=useSketchStore.getState(),selected=Object.entries(choices).filter(([,id])=>id).map(([nodeId,segmentId])=>({nodeId,segmentId}));
  const result=attachSourceSupports(s,selected,limit.trim()?Number(limit):NaN);
  if(result.transaction){useSketchStore.setState(result.transaction);setChoices({});}
  setMessage(result.attached+' support locations attached. Restraints unchanged. '+result.issues.join('; '));
 };
 return <div className="space-y-1 text-[11px]"><p>{custody.filter(r=>r.status==='CONNECTED').length}/{custody.length} source records connected; {custody.filter(r=>r.restraintAssigned).length} assigned restraints; {custody.filter(r=>r.status==='NO_LIVE_NODE'||r.status==='DUPLICATE').length} missing/duplicate owners.</p><p>{rows.length} unattached locations / {rows.reduce((n,r)=>n+r.recordIds.length,0)} source records. Choose a live pipe for each location; no automatic joins.</p><input aria-label="Find source support" className="ws-input w-full" placeholder="Branch, node or record" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/><input aria-label="Batch maximum displacement mm" type="number" min="0" step="any" value={limit} onChange={e=>setLimit(e.target.value)} placeholder="Maximum displacement mm" className="ws-input w-full"/><button className="ws-btn ws-btn-sm w-full" onClick={()=>{if(!limit.trim()||!Number.isFinite(Number(limit))||Number(limit)<0){setMessage("Enter a nonnegative displacement limit first.");return;}const r=uniqueSupportChoices(visible,Number(limit));setChoices(old=>({...old,...r.choices}));setMessage(Object.keys(r.choices).length+" unique choices prepared for review; "+r.ambiguous+" ambiguous and "+r.missing+" outside limit. Nothing attached until Apply.");}}>Prepare unique choices in filtered rows</button><div className="max-h-64 overflow-y-auto">{visible.slice(current*size,(current+1)*size).map(r=><div key={r.nodeId} className="border-t border-slate-700 py-1"><div>{r.nodeId} · {r.recordIds.length} record(s) <button className="ws-btn ws-btn-sm" onClick={()=>{const st=useSketchStore.getState();st.setSelectedItems({nodes:[],segments:[]});st.setSelectedNodeId(r.nodeId);}}>Inspect node</button></div>{r.candidates.length?<select aria-label={'Target pipe '+r.nodeId} className="ws-input w-full" value={choices[r.nodeId]??''} onChange={e=>setChoices(old=>({...old,[r.nodeId]:e.target.value}))}><option value="">Do not attach</option>{r.candidates.map(c=><option key={c.segmentId} value={c.segmentId}>{c.segmentId} · {c.distanceMm.toPrecision(5)} mm</option>)}</select>:<div className="text-amber-200">No same-branch interior candidate</div>}</div>)}</div><div className="flex justify-between"><button className="ws-btn ws-btn-sm" onClick={()=>setPage(Math.max(0,current-1))}>Previous</button><span>{current+1}/{Math.max(1,Math.ceil(visible.length/size))}</span><button className="ws-btn ws-btn-sm" onClick={()=>setPage(Math.min(current+1,Math.max(0,Math.ceil(visible.length/size)-1)))}>Next</button></div><button className="ws-btn ws-btn-sm w-full" onClick={apply}>Apply chosen attachments ({Object.values(choices).filter(Boolean).length})</button><p role="status" className="text-amber-200 break-words">{message}</p></div>;
}
