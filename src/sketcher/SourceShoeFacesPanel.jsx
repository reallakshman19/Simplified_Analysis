import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {previewSourceShoeFaces,commitSourceShoeFaces} from './commands/sourceShoeFaces.js';
export function SourceShoeFacesPanel({row}){
 const saved=useSketchStore(s=>s.sourceModel?.shoeFaceReviews?.[row.recordId]);
 const [values,setValues]=useState(['','','']),[p,setP]=useState(null),[note,setNote]=useState('');
 if(row.shoe?.kind!=='GUIDE'||row.shoe.error)return null;
 const r=p?.receipt??saved;
 return <section aria-label="SHOE signed face review" className="grid gap-1 border border-amber-700 p-2">
 <strong>Separate guide contact input · HOLD</strong><p>Explicit opposing clearances and friction. Does not assign a hard restraint or authorize a solve.</p>
 {['Negative clearance (mm)','Positive clearance (mm)','Face friction coefficient'].map((label,i)=><label key={label}>{label}<input aria-label={label} className="ws-input" type="number" min="0" step="any" value={values[i]} onChange={e=>{setValues(v=>v.map((x,j)=>i===j?e.target.value:x));setP(null);}}/></label>)}
 <button className="ws-btn ws-btn-sm" onClick={()=>{const q=previewSourceShoeFaces(useSketchStore.getState(),row.recordId,row.upAxis,...values.map(x=>x.trim()===''?null:Number(x)));setP(q);setNote(q?'':'Explicit numeric values and unchanged exact interior station required.');}}>Preview signed faces</button>
 <button className="ws-btn ws-btn-sm" disabled={!p} onClick={()=>{const tx=commitSourceShoeFaces(useSketchStore.getState(),p);if(!tx){setNote('Preview expired; review again.');return;}useSketchStore.setState(tx);setP(null);setNote('Input saved; mechanics HOLD.');}}>Save signed faces</button>
 {r&&<div data-testid="shoe-signed-faces">{r.faces.map(f=><div key={f.side}>{f.side} · normal {f.sign>0?'+':'−'}{r.axis} · gap {f.gapMm} mm · μ {f.frictionCoefficient}</div>)}</div>}
 <p aria-live="polite">{note}</p></section>;
}
