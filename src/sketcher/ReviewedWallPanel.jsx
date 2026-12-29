import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {previewReviewedWall,commitReviewedWall,reviewedWallEvidence} from './commands/reviewedWall.js';
export function ReviewedWallPanel({segmentId}){
 const m=useSketchStore(s=>s.segments.find(x=>x.id===segmentId)),mode=useSketchStore(s=>s.interactionMode),r=reviewedWallEvidence(m?.properties);
 const [ca,setCa]=useState(r?.corrosion_mm??''),[mill,setMill]=useState(r?.millTolerance_pct??''),[p,setP]=useState(null),[msg,setMsg]=useState('');
 if(!m||!['PIPE','TUBE'].includes(m.properties?.type??m.type))return null;
 const prepare=input=>{const next=previewReviewedWall(useSketchStore.getState(),segmentId,input);setP(next);setMsg(next?'Review the explicit wall basis.':'No change or invalid/locked member.');};
 return <details className="rounded border border-slate-700 p-2" data-testid="reviewed-gc3d-wall"><summary>GC3D local wall review</summary>
 <p>Raw file corrosion: {m.properties?.sourceProcess?.corrosion_mm??'unknown'} mm. Enter explicit working values, including zero. GC3D per-leg screen only; code stress and other methods not qualified.</p>
 {r&&<p>{r.valid?'Reviewed wall: '+r.effectiveWall_mm.toFixed(4)+' mm':'STALE: section has changed. Review again.'}</p>}
 {mode==='edit'&&<><label>Corrosion allowance mm <input className="ws-input w-24" type="number" min="0" step="any" aria-label="Reviewed corrosion mm" value={ca} onChange={e=>{setCa(e.target.value);setP(null);}}/></label><label>Mill tolerance % <input className="ws-input w-24" type="number" min="0" max="99.9" step="any" aria-label="Reviewed mill tolerance percent" value={mill} onChange={e=>{setMill(e.target.value);setP(null);}}/></label>
 <button className="ws-btn ws-btn-sm" onClick={()=>prepare({corrosion_mm:ca,millTolerance_pct:mill})}>Preview wall</button>{r&&<button className="ws-btn ws-btn-sm" onClick={()=>prepare(null)}>Preview remove review</button>}
 {p&&<div data-testid="reviewed-wall-preview">{p.review?'Effective wall '+p.review.effectiveWall_mm.toFixed(4)+' mm':'Remove local review; existing Calc project settings will govern.'}<button className="ws-btn ws-btn-sm" onClick={()=>{const tx=commitReviewedWall(useSketchStore.getState(),p);if(tx){useSketchStore.setState(tx);setMsg('Applied as one undoable edit.');}else setMsg('Stale preview; no change.');setP(null);}}>Apply wall review</button></div>}</>}
 <p role="status">{msg}</p></details>;
}
