import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {previewSourceShoeCorner,commitSourceShoeCorner} from './commands/sourceShoeCornerReview.js';
export function SourceShoeCornerReviewPanel({row}){
 const node=useSketchStore(s=>s.nodes[row.nodeId]);
 const [choice,setChoice]=useState('midpoint'),[preview,setPreview]=useState(null),[note,setNote]=useState('');
 const applied=node?.meta?.reviewedShoeCorner;
 if(!applied&&(!node?.meta?.uxmlElbows?.length||row.shoe?.kind!=='ANCHOR'))return null;
 const receipt=applied??preview?.receipt;
 return <section aria-label="SHOE corner geometry review" className="grid gap-1 border border-amber-700 p-2">
 <strong>Exact elbow corner anchor · geometry only / HOLD</strong>
 <p>Keep the original anchor position; explicitly choose the attachment to the curved pipe. Bend/offset mechanics are not qualified.</p>
 {!applied&&<><label>Attachment <select aria-label="SHOE corner attachment" className="ws-select" value={choice} onChange={e=>{setChoice(e.target.value);setPreview(null);setNote('');}}>
 {['inlet','midpoint','outlet'].map(v=><option key={v}>{v}</option>)}</select></label>
 <button className="ws-btn ws-btn-sm" onClick={()=>{const p=previewSourceShoeCorner(useSketchStore.getState(),row.recordId,choice);setPreview(p);setNote(p?'':'Exact source geometry or restraint evidence is not eligible.');}}>Preview corner attachment</button>
 <button className="ws-btn ws-btn-sm" disabled={!preview} onClick={()=>{const tx=commitSourceShoeCorner(useSketchStore.getState(),preview);if(!tx){setNote('Review expired or evidence changed. Preview again.');return;}useSketchStore.setState(tx);setPreview(null);setNote('Geometry applied; mechanics HOLD.');}}>Apply corner attachment</button></>}
 {receipt&&<p data-testid="shoe-corner-receipt">{receipt.attachment} · offset {receipt.armLengthMm.toFixed(6)} mm · radius {receipt.radiusMm} mm · {applied?'Applied':'Preview only'}</p>}
 <p aria-live="polite">{note}</p></section>;
}
