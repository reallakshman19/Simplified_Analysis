import React,{useEffect,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {previewCii14RigidSpanRepair,commitCii14RigidSpanRepair} from './adapters/cii14RigidSpanRepair.js';
export default function Cii14RigidSpanRepairPanel({native}){
 const source=useSketchStore(s=>s.sourceModel),rev=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode),nodes=useSketchStore(s=>s.nodes);
 const [element,setElement]=useState(''),[station,setStation]=useState(''),[tol,setTol]=useState(''),[confirm,setConfirm]=useState(false),[preview,setPreview]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{setElement('');setStation('');setTol('');setConfirm(false);setPreview(null);setMessage('');},[source?.rawText]);
 const candidates=native.rigids?.rows.filter(r=>{const a=Object.values(nodes).filter(n=>Number(n.meta?.sourceNodeId)===r.from),b=Object.values(nodes).filter(n=>Number(n.meta?.sourceNodeId)===r.to);return a.length===1&&b.length===1&&Math.abs(Math.hypot(...b[0].pos.map((x,i)=>x-a[0].pos[i]))-r.lengthMm)>.02;})??[];
 const r=candidates.find(x=>String(x.element)===element),p=preview?.baseSource===source&&preview?.revision===rev?preview.receipt:null,saved=source?.cii14GeometryReview?.rigidSpanReviews??[];
 if(!candidates.length&&!saved.length)return null;
 async function prepare(){setBusy(true);const q=await previewCii14RigidSpanRepair(useSketchStore.getState(),Number(element),Number(station),Number(tol),confirm);setBusy(false);setPreview(q.ok?q:null);setMessage(q.ok?'Preview only; review exact signed coordinate shift and changed straight length.':q.reason);}
 function apply(){const t=commitCii14RigidSpanRepair(useSketchStore.getState(),preview);if(t)useSketchStore.setState(t);setPreview(null);setMessage(t?'Reviewed rigid-span correction applied to working model. Source and production HOLD preserved.':'Stale preview, no change.');}
 function focus(){if(!p)return;const s=useSketchStore.getState();s.setSelectedNodeId(null);s.setSelectedSegmentId(null);s.setSelectedItems({nodes:[p.nodeId],segments:[p.rigidMemberId,p.pipeMemberId]});}
 return <details className="border border-amber-700 p-1" data-testid="cii14-rigid-span-repair"><summary>Correct native rigid span via an adjacent straight carrier</summary>
 <p>Move only one unrestrained, unanchored internal station. Maintain rigid native length, preserve far endpoint and support, transfer difference onto straight pipe. Explicit model alternative, not engineering approval.</p>
 {saved.map(x=><p key={x.element} data-testid="cii14-rigid-span-saved">E{x.element}: {x.oldRigidLengthMm.toFixed(6)} → {x.newRigidLengthMm.toFixed(6)} mm; carrier E{x.pipeElement} {x.oldPipeLengthMm.toFixed(6)} → {x.newPipeLengthMm.toFixed(6)} mm. Production HOLD.</p>)}
 {candidates.length>0&&<><label>Native rigid <select aria-label="Native rigid length discrepancy" className="ws-input w-full" value={element} onChange={e=>{setElement(e.target.value);setStation('');setPreview(null);}}><option value="">Select discrepancy</option>{candidates.map(x=><option key={x.element} value={x.element}>E{x.element} · {x.from} → {x.to} · native {x.lengthMm} mm</option>)}</select></label>
 {r&&<label>Move endpoint station <select aria-label="Rigid endpoint to move" className="ws-input w-full" value={station} onChange={e=>{setStation(e.target.value);setPreview(null);}}><option value="">Select endpoint</option><option>{r.from}</option><option>{r.to}</option></select></label>}
 <label>Maximum explicit correction (mm) <input aria-label="Rigid span correction tolerance" type="number" className="ws-input w-full" value={tol} onChange={e=>{setTol(e.target.value);setPreview(null);}}/></label>
 <label><input type="checkbox" checked={confirm} onChange={e=>{setConfirm(e.target.checked);setPreview(null);}}/> Confirm reviewed working geometry alternative only</label>
 <button className="ws-btn ws-btn-sm" disabled={busy||mode!=='edit'||!element||!station||!tol||!confirm} onClick={prepare}>Preview rigid span correction</button></>}
 {p&&<section data-testid="cii14-rigid-span-preview"><p>Move station {p.station}: Δ {p.correctionMm.map(x=>x.toFixed(6)).join(' / ')} mm; E{p.element} rigid {p.oldRigidLengthMm.toFixed(6)} → {p.newRigidLengthMm.toFixed(6)} mm; E{p.pipeElement} straight {p.oldPipeLengthMm.toFixed(6)} → {p.newPipeLengthMm.toFixed(6)} mm.</p><button className="ws-btn ws-btn-sm" onClick={focus}>Focus affected carrier</button><button className="ws-btn ws-btn-primary" onClick={apply}>Apply reviewed rigid span correction</button><button className="ws-btn" onClick={()=>setPreview(null)}>Cancel</button></section>}
 {message&&<p role="status">{message}</p>}</details>;
}
