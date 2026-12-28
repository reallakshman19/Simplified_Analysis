import React,{useEffect,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {previewCii14ContactLawReview,commitCii14ContactLawReview} from './adapters/cii14ContactLawReview.js';
export default function Cii14ContactLawReviewPanel(){
 const source=useSketchStore(s=>s.sourceModel),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode);
 const [confirm,setConfirm]=useState(false),[preview,setPreview]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[line,setLine]=useState('');
 useEffect(()=>{setConfirm(false);setPreview(null);setMessage('');setLine('');},[source?.rawText]);
 const saved=source?.cii14GeometryReview?.contactLawReview,r=saved??(preview?.baseSource===source&&preview?.revision===revision?preview.receipt:null),row=r?.rows.find(x=>String(x.line)===line);
 async function prepare(){setBusy(true);const p=await previewCii14ContactLawReview(useSketchStore.getState(),confirm);setBusy(false);setPreview(p.ok?p:null);setMessage(p.ok?'Preview only; native law evidence, not an active support assignment.':p.reason);}
 function apply(){const t=commitCii14ContactLawReview(useSketchStore.getState(),preview);if(t)useSketchStore.setState(t);setPreview(null);setMessage(t?'Native contact law evidence saved. Production HOLD unchanged.':'Stale review, no change.');}
 return <details className="border border-amber-700 p-1" data-testid="cii14-contact-law-review"><summary>Review actual native REST, guide and line-stop laws</summary>
 <p>Signed native vertical REST, exact carrier-local lateral guide and axial line-stop. Preserve native gap, friction and stiffness, including explicit rigid-sentinel comparison. Unresolved native bilinear and relative restraint laws remain HOLD.</p>
 {!saved&&<><label><input type="checkbox" checked={confirm} onChange={e=>{setConfirm(e.target.checked);setPreview(null);}}/> Confirm native contact law evidence only</label><button className="ws-btn ws-btn-sm" disabled={!confirm||busy||mode!=='edit'} onClick={prepare}>Preview actual native contact laws</button></>}
 {r&&<section data-testid="cii14-contact-law-receipt"><p>{r.totals.rows} original source rows · {r.totals.positiveFriction} positive-friction rests · {r.totals.guides} guides · {r.totals.lineStops} line stops · {r.totals.unresolved} other native rows held.</p>
 <label>Original native contact row <select aria-label="Native contact law row" value={line} className="ws-input w-full" onChange={e=>setLine(e.target.value)}><option value="">Select native contact row</option>{r.rows.map(x=><option key={x.line} value={x.line}>{x.station} · {x.role} · μ {x.frictionCoefficient} · E{x.carrierElement}</option>)}</select></label>
 {row&&<p>Station {row.station} · native line {row.line} · {row.basis} · axis {row.axis.map(x=>x.toFixed(8)).join(' / ')} · gap {row.gapMm} mm · μ {row.frictionCoefficient} · original K {row.normalStiffnessNPerMm} N/mm · {row.stiffnessBasis}.</p>}
 {!saved&&<><button className="ws-btn ws-btn-primary" onClick={apply}>Accept native contact law evidence</button><button className="ws-btn" onClick={()=>setPreview(null)}>Cancel</button></>}<p>{saved?'Saved native contact evidence.':'Preview only.'} Production remains HOLD.</p></section>}{message&&<p role="status">{message}</p>}</details>;
}
