import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {previewDesignations,commitDesignations,previewNodeName,commitNodeName} from './commands/designationReview.js';
export function DesignationPanel({segmentId}){
 const s=useSketchStore(),m=s.segments.find(x=>x.id===segmentId),p=m?.properties??{};
 const [line,setLine]=useState(p.lineId??p.lineName??p.lineClass?.lineId??p.pipelineRef??''),[rating,setRating]=useState(p.lineClass?.ratingClass??p.ratingClass??p.rating??''),[fields,setFields]=useState({lineId:false,ratingClass:false}),[cascade,setCascade]=useState(false),[pv,setPv]=useState(null),[msg,setMsg]=useState('');
 const set=(k,b)=>{setFields(o=>({...o,[k]:b}));setPv(null);};
 const preview=()=>{const values={...(fields.lineId?{lineId:line}:{}),...(fields.ratingClass?{ratingClass:rating}:{})},r=previewDesignations(useSketchStore.getState(),{id:segmentId,values,cascade});setPv(r.ok?r:null);setMsg(r.ok?'Review selected physical owners; no change yet.':r.reason);};
 const apply=()=>{const tx=commitDesignations(useSketchStore.getState(),pv);if(tx){useSketchStore.setState(tx);setMsg('Applied working designations; one Undo.');}else setMsg('Stale preview; no change.');setPv(null);};
 if(!m)return null;
 return <details data-testid="designation-review" className="border border-slate-700 p-2 rounded"><summary>Line / rating designations</summary><p>Current physical owner and downstream same-line traversal, explicit preview. Catalogue ratings and locks protected. Raw imported source identity remains unchanged; existing edited-source UXML export cannot write these overrides.</p>
 <label><input type="checkbox" checked={fields.lineId} onChange={e=>set('lineId',e.target.checked)}/> Edit Line No</label><input aria-label="Reviewed Line No" disabled={!fields.lineId} className="ws-input w-full" value={line} onChange={e=>{setLine(e.target.value);setPv(null);}}/>
 <label><input type="checkbox" checked={fields.ratingClass} onChange={e=>set('ratingClass',e.target.checked)}/> Edit Class</label><input aria-label="Reviewed rating Class" disabled={!fields.ratingClass} className="ws-input w-full" value={rating} onChange={e=>{setRating(e.target.value);setPv(null);}}/>
 <label><input type="checkbox" checked={cascade} onChange={e=>{setCascade(e.target.checked);setPv(null);}}/> Cascade downstream within same line</label>
 <button className="ws-btn" onClick={preview} disabled={s.interactionMode!=='edit'}>Preview designations</button>
 {pv&&<div data-testid="designation-preview" className="max-h-36 overflow-auto">{pv.changes.map(c=><div key={c.id}>{c.id}: {c.before.lineId||'unset'} / {c.before.ratingClass||'unset'} → {c.after.lineId||'unset'} / {c.after.ratingClass||'unset'}</div>)}{pv.skipped.map((c,i)=><div key={i}>{c.id} retained: {c.reason}</div>)}<button className="ws-btn" onClick={apply}>Apply designations</button><button onClick={()=>setPv(null)}>Cancel</button></div>}
 <div role="status">{msg}</div></details>;
}
export function NodeNameReview({nodeId}){
 const name=useSketchStore(s=>s.nodes[nodeId]?.meta?.nodeName??''),mode=useSketchStore(s=>s.interactionMode),[draft,setDraft]=useState(name),[pv,setPv]=useState(null),[msg,setMsg]=useState('');
 return <div data-testid="node-name-review" className="border rounded border-slate-700 p-1"><label>Working node name <input className="ws-input w-full" aria-label="Working node name" value={draft} disabled={mode!=='edit'} onChange={e=>{setDraft(e.target.value);setPv(null);}}/></label><button className="ws-btn" disabled={mode!=='edit'} onClick={()=>{const r=previewNodeName(useSketchStore.getState(),nodeId,draft);setPv(r.ok?r:null);setMsg(r.ok?'Review name; node ID / coordinates unchanged.':r.reason);}}>Preview node name</button>{pv&&<div>{pv.before||'unset'} → {pv.name||'unset'} <button className="ws-btn" onClick={()=>{const tx=commitNodeName(useSketchStore.getState(),pv);if(tx){useSketchStore.setState(tx);setMsg('Applied name.');}else setMsg('Stale preview; no change.');setPv(null);}}>Apply name</button><button onClick={()=>setPv(null)}>Cancel</button></div>}{msg&&<p role="status">{msg}</p>}</div>;
}
