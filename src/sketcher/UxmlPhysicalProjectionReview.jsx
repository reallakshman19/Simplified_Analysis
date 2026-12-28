import {recordUiRepair} from './adapters/recordUiRepair.js';
import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {previewUxmlPhysicalProjection,commitUxmlPhysicalProjection} from './adapters/reviewUxmlPhysicalProjection.js';
export function UxmlPhysicalProjectionReview(){
 const source=useSketchStore(s=>s.sourceModel),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),mode=useSketchStore(s=>s.interactionMode);
 const [preview,setPreview]=useState(null),[message,setMessage]=useState('');
 if(source?.schema!=='uxml-source/v1')return null;
 const current=preview&&preview.baseNodes===nodes&&preview.baseSegments===segments&&preview.baseSource===source;
 return <details className="rounded border border-slate-700 p-1" data-testid="iso05-source-physical"><summary>UXML physical fitting review</summary>
 <p>Exact original tangent, tee and outlet witnesses only. Pristine imported geometry, up to 2 MB / 5,000 members. No proximity repair or solver-law adoption.</p>
 {source.physicalProjection?<p role="status">{source.physicalProjection.receipts.length} reviewed fitting records. Geometry only; mechanics HOLD.</p>:<button className="ws-btn ws-btn-sm w-full" disabled={mode!=='edit'} onClick={()=>{const p=previewUxmlPhysicalProjection(useSketchStore.getState());setPreview(p);setMessage(p?'Review the exact source fitting geometry.':'No eligible source geometry or the imported graph was edited.');}}>Preview physical source fittings</button>}
 {current&&<div data-testid="iso05-preview"><p>{preview.receipts.length} fitting records · {preview.before.nodeCount} → {preview.counts.nodeCount} nodes · {preview.before.segmentCount} → {preview.counts.segmentCount} members · {preview.counts.groupCount} groups</p>
 <div className="max-h-32 overflow-auto">{preview.receipts.map(r=><p key={r.recordId} className="break-all">{r.type}: {r.recordId}{r.radiusMm?'; R '+r.radiusMm+' mm':''}{r.bodyMm?'; radial offset '+r.offsetMm.toFixed(3)+' mm, body '+r.bodyMm.toFixed(3)+' mm':''}</p>)}</div>
 <p>Source support custody and raw UXML unchanged; geometry only. Analysis remains HOLD.</p>
 <button className="ws-btn ws-btn-sm w-full" disabled={mode!=='edit'} onClick={()=>{const before=useSketchStore.getState(),x=commitUxmlPhysicalProjection(before,preview);if(x){useSketchStore.setState(x);recordUiRepair(before,'UXML physical fitting review',preview.receipts);setMessage('Applied as one undoable geometry edit.');}else setMessage('Stale or invalid preview.');setPreview(null);}}>Apply physical source fittings</button></div>}
 <p>{message}</p></details>;
}
