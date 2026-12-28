import React,{useEffect,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {previewCii14DisplayClosure,commitCii14DisplayClosure} from './adapters/cii14DisplayClosureReview.js';
export default function Cii14DisplayClosurePanel(){
 const source=useSketchStore(s=>s.sourceModel),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode);
 const [confirm,setConfirm]=useState(false),[preview,setPreview]=useState(null),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{setPreview(null);setConfirm(false);setStatus('');},[source?.rawText]);
 const saved=source?.cii14GeometryReview?.displayClosureReview,r=saved??(preview?.baseSource===source&&preview?.revision===revision?preview.receipt:null);
 const fmt=v=>v.map(x=>Number(x.toFixed(6))).join(' / ');
 async function prepare(){setBusy(true);const p=await previewCii14DisplayClosure(useSketchStore.getState(),confirm);setBusy(false);setPreview(p.ok?p:null);setStatus(p.ok?'Preview only. No native or displayed dimension changed.':p.reason);}
 function apply(){const t=commitCii14DisplayClosure(useSketchStore.getState(),preview);if(t)useSketchStore.setState(t);setPreview(null);setStatus(t?'Source discrepancy evidence saved. No solve release.':'Stale preview; no changes.');}
 function focus(row){const s=useSketchStore.getState(),ids=Object.entries(s.nodes).filter(([,n])=>[row.from,row.to].includes(Number(n.meta?.sourceNodeId))).map(([id])=>id),members=s.sourceModel.records.filter(x=>Number(x.raw?.rawAttributes?.['CII-ELEMENT'])===row.element).flatMap(x=>x.entityIds).filter(id=>s.segments.some(m=>m.id===id));s.setSelectedNodeId(null);s.setSelectedSegmentId(null);s.setSelectedItems({nodes:ids,segments:[...new Set(members)]});}
 return <details className="border border-amber-700 p-1" data-testid="cii14-display-closure-review"><summary>Reconcile displayed loop dimensions against original native deltas</summary>
 <p>Show every native-versus-displayed member delta and actual loop closure. A closed display does not identify the correct physical dimension. Protected bend/rigid discrepancies remain HOLD.</p>
 {!saved&&<><label><input type="checkbox" checked={confirm} onChange={e=>{setConfirm(e.target.checked);setPreview(null);}}/> Review displayed geometry evidence only</label><button className="ws-btn ws-btn-sm" disabled={!confirm||busy||mode!=='edit'} onClick={prepare}>Preview displayed loop reconciliation</button></>}
 {r&&<section data-testid="cii14-display-closure-receipt"><p>{r.elementCount} native elements · {r.stationCount} exact stations · {r.cycles.length} loops · {r.discrepancies.length} dimension discrepancies above 0.002 mm.</p>
 {r.cycles.map(c=><p key={c.id}>Cycle via E{c.chordElement}: native {c.sourceMagnitudeMm.toFixed(6)} mm → displayed {c.displayMagnitudeMm.toFixed(6)} mm; differing elements {c.discrepancyElements.join(', ')||'rounding only'}.</p>)}
 {r.discrepancies.map(x=><div key={x.element} className="border-t border-slate-700"><p>E{x.element} · {x.from} → {x.to} · {x.classification} · {x.magnitudeMm.toFixed(6)} mm.</p><p>Native Δ {fmt(x.sourceDeltaMm)} → displayed Δ {fmt(x.displayDeltaMm)} mm; signed change {fmt(x.correctionMm)}.</p><button className="ws-btn ws-btn-sm" onClick={()=>focus(x)}>Focus E{x.element} in canvas</button></div>)}
 {!saved&&<><button className="ws-btn ws-btn-primary" onClick={apply}>Accept display evidence only</button><button className="ws-btn" onClick={()=>setPreview(null)}>Cancel</button></>}
 <p>{saved?'Saved review only.':'Preview only.'} Original production HOLD unchanged.</p></section>}{status&&<p role="status">{status}</p>}</details>;
}
