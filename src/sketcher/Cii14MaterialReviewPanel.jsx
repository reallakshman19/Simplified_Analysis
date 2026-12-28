import React,{useEffect,useRef,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {previewCii14MaterialReview,commitCii14MaterialReview} from './adapters/cii14MaterialReview.js';
import {loadMaterialPack} from './material/materialPackLoader.js';
export default function Cii14MaterialReviewPanel(){
 const source=useSketchStore(s=>s.sourceModel),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode);
 const [confirmed,setConfirmed]=useState(false),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[filter,setFilter]=useState(''),[element,setElement]=useState('');
 const generation=useRef(0);
 useEffect(()=>{generation.current++;setConfirmed(false);setPreview(null);setBusy(false);setMessage('');setFilter('');setElement('');},[source?.rawText]);
 const saved=source?.cii14GeometryReview?.materialReview,receipt=saved??(preview?.baseSource===source&&preview?.revision===revision?preview.receipt:null);
 const rows=receipt?.rows.filter(r=>!filter||[r.element,r.materialId,r.nativeCode,r.codeDisposition,...Object.values(r.properties).map(p=>p.basis)].join(' ').toLowerCase().includes(filter.toLowerCase()))??[];
 const r=rows.find(r=>String(r.element)===element);
 async function prepare(){const g=++generation.current;setBusy(true);setPreview(null);const p=await previewCii14MaterialReview(useSketchStore.getState(),confirmed,loadMaterialPack);if(g!==generation.current)return;setBusy(false);setMessage(p.ok?'Preview only. No material assignment or model edit.':p.reason);if(p.ok)setPreview(p);}
 function apply(){const tx=commitCii14MaterialReview(useSketchStore.getState(),preview);setMessage(tx?'Cold property evidence recorded. Original values and production HOLD unchanged.':'Stale preview; no change.');if(tx)useSketchStore.setState(tx);setPreview(null);}
 return <details data-testid="cii14-material-group-review" className="border border-amber-700 p-1"><summary>Review missing native cold material properties (all shards)</summary>
 <p>Review exact original material IDs using all 23 hash-verified data shards. Native nonzero values, including tiny values, remain unchanged. Missing fields require an exact native code record or identical values across all matching shards. No code edition or allowable inferred.</p>
 {!saved&&<><label><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setPreview(null);}}/> Confirm cold-property evidence only</label><button className="ws-btn ws-btn-sm" disabled={!confirmed||busy||mode!=='edit'} onClick={prepare}>{busy?'Checking data shards…':'Preview missing material properties'}</button></>}
 {receipt&&<div data-testid="cii14-material-group-receipt"><p>{receipt.totals.elements} original elements · {receipt.totals.proposed} proposed missing fields · {receipt.totals.preserved} preserved explicit fields · {receipt.totals.tiny} tiny explicit fields · {receipt.totals.unresolved} unresolved fields · {receipt.totals.codeMismatch} native code mismatches.</p>
 <label>Filter review rows <input aria-label="Filter native material review" className="ws-input w-full" value={filter} onChange={e=>{setFilter(e.target.value);setElement('');}}/></label>
 <select aria-label="Reviewed native material element" className="ws-input w-full" value={element} onChange={e=>setElement(e.target.value)}><option value="">Select element ({rows.length})</option>{rows.map(x=><option key={x.element} value={x.element}>E{x.element} · material #{x.materialId} · {x.codeDisposition}</option>)}</select>
 {r&&<section data-testid="cii14-material-group-row"><p>E{r.element} · source line {r.sourceLine} · native code {r.nativeCode??'not declared'}</p>{Object.entries(r.properties).map(([k,v])=><p key={k}>{k}: {v.value??'HOLD'} · {v.basis} {v.candidates.join(' / ')}</p>)}<p>Matching records: {r.records.map(x=>x.code+'/#'+x.ordinal+' '+x.name).join(' · ')||'none'}</p></section>}
 {!saved&&<><button className="ws-btn ws-btn-primary" onClick={apply}>Accept material evidence</button><button className="ws-btn" onClick={()=>{setPreview(null);setMessage('Preview cancelled.');}}>Cancel</button></>}
 <p>{saved?'Saved review evidence.':'Review preview.'} Production analysis remains HOLD.</p></div>}
 {message&&<p role="status">{message}</p>}</details>;
}
