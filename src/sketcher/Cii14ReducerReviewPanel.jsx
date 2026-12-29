import React,{useEffect,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {previewCii14ReducerReview,commitCii14ReducerReview} from './adapters/cii14ReducerReview.js';
export default function Cii14ReducerReviewPanel({native}){
 const source=useSketchStore(s=>s.sourceModel),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode);
 const [confirm,setConfirm]=useState(false),[preview,setPreview]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{setConfirm(false);setPreview(null);setMessage('');},[source?.rawText]);
 if(!native.reducers?.rows.length)return null;
 const saved=source?.cii14GeometryReview?.reducerReview,r=saved??(preview?.baseSource===source&&preview?.revision===revision?preview.receipt:null);
 async function prepare(){setBusy(true);const p=await previewCii14ReducerReview(useSketchStore.getState(),confirm);setBusy(false);setPreview(p.ok?p:null);setMessage(p.ok?'Preview only. Original native directed inlet/outlet evidence.':p.reason);}
 function apply(){const t=commitCii14ReducerReview(useSketchStore.getState(),preview);if(t)useSketchStore.setState(t);setPreview(null);setMessage(t?'Native directed reducer sections applied; original source and production HOLD unchanged.':'Stale review, no change.');}
 return <details className="border border-amber-700 p-1" data-testid="cii14-reducer-review"><summary>Review original native reducer inlet and outlet annuli</summary>
 <p>Read exact v14 reducer auxiliary owner and outlet dimensions. Restore native directed port order for enlarging reducers. No inferred shape, SIF, flexibility or engineering release.</p>
 {!saved&&<><label><input type="checkbox" checked={confirm} onChange={e=>{setConfirm(e.target.checked);setPreview(null);}}/> Confirm original directed reducer section review only</label><button className="ws-btn ws-btn-sm" disabled={!confirm||busy||mode!=='edit'} onClick={prepare}>Preview native reducer annuli</button></>}
 {r&&<section data-testid="cii14-reducer-receipt"><p>{r.rows.length} original directed reducers · {r.rows.filter(x=>x.reverse).length} restored native port orientations.</p>{r.rows.map(x=><p key={x.element}>E{x.element} {x.from} → {x.to} · {x.inletOdMm} × {x.inletWallMm} → {x.outletOdMm} × {x.outletWallMm} mm · alpha {x.alphaRawDegrees}° source raw {x.reverse?'· reverse normalized working member':''}.</p>)}
 {!saved&&<><button className="ws-btn ws-btn-primary" onClick={apply}>Apply reviewed reducer annuli</button><button className="ws-btn" onClick={()=>setPreview(null)}>Cancel</button></>}<p>{saved?'Saved directed sections.':'Preview only.'} Production remains HOLD.</p></section>}{message&&<p role="status">{message}</p>}</details>;
}
