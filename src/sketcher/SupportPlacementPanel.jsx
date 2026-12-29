import React,{useEffect,useRef,useState} from 'react';
import {useAppStore} from '../store/appStore.js';
import {useSketchStore} from './SketcherStore.js';
import {previewAuthoredSupport,commitAuthoredSupport,supportDraft} from './commands/authoredSupport.js';
const kinds=['ANCHOR','REST','GUIDE','LINE_STOP','HOLD_DOWN','SPRING'];
const blank=(up,id='R1',kind='ANCHOR')=>({id,kind,axis:up,positiveGap:'',negativeGap:'',friction:'',rate:'',preload:''});
const format=v=>v===null||v===undefined?'Not declared':String(v);
export function SupportPlacementPanel({target,onApplied,initialReview}){
 const up=useAppStore(s=>s.projectFrame.upAxis),rev=useSketchStore(s=>s.modelRevision),epoch=useSketchStore(s=>s.interactionEpoch);
 const initial=supportDraft(initialReview);
 const [input,setInput]=useState({kind:'ANCHOR',tag:initial?.tag??'',axis:up,positiveGap:'',negativeGap:'',friction:'',rate:'',preload:''}),[rows,setRows]=useState(initial?.rows??null),[p,setP]=useState(null),[msg,setMsg]=useState('');
 const nextId=useRef(Math.max(initial?.nextRowNumber??2,Math.max(1,...(initial?.rows??[]).map(r=>Number(r.id.slice(1))||1))+1));
 const clear=()=>{setP(null);setMsg('');};
 const set=(k,v)=>{setInput(x=>({...x,[k]:v}));clear();};
 const update=(id,k,v)=>{setRows(rs=>rs.map(r=>r.id===id?(k==='kind'?{...blank(up,id,v),axis:r.axis??up}:{...r,[k]:v}):r));clear();};
 const add=()=>{
  // Allocate once in the event handler. React StrictMode can call a functional
  // state updater twice; mutating a ref inside it skipped physical row IDs.
  const id='R'+nextId.current++,next=blank(up,id,'GUIDE');
  setRows(rs=>rs?[...rs,next]:[{...input,id:'R1'},next]);clear();
 };
 useEffect(()=>{if(p&&(p.verticalAxis!==up||p.revision!==rev||p.epoch!==epoch)){setP(null);setMsg('Support preview stale; review again.');}},[up,rev,epoch,p]);
 const num=(k,label,r=null)=><label>{label}<input aria-label={r?r.id+' '+label:label} className="ws-input w-full" type="number" step="any" min="0" value={(r?r[k]:input[k])??''} onChange={e=>r?update(r.id,k,e.target.value):set(k,e.target.value)}/></label>;
 const fields=(r=null)=>{const v=r??input,change=(k,value)=>r?update(r.id,k,value):k==='kind'?(setInput(x=>({...blank(up,'R1',value),tag:x.tag,axis:x.axis})),clear()):set(k,value);return <>
 <select className="ws-input" aria-label={r?r.id+' support law':'New support law'} value={v.kind} onChange={e=>change('kind',e.target.value)}>{kinds.map(k=><option key={k}>{k}</option>)}</select>
 {v.kind!=='ANCHOR'&&<><label>Global axis (project up {up}) <select aria-label={r?r.id+' global axis':'New support global axis'} className="ws-input" value={v.axis??up} onChange={e=>change('axis',e.target.value)}>{['X','Y','Z'].map(k=><option key={k}>{k}</option>)}</select></label>
 {v.kind==='SPRING'?<>{num('rate','Spring rate N/mm',r)}{num('preload','Installed preload N',r)}</>:<>{num('positiveGap','Positive movement gap mm',r)}{num('negativeGap','Negative movement gap mm',r)}{num('friction','Friction coefficient',r)}</>}</>}
 </>;};
 const preview=()=>{const request=rows?{tag:input.tag,rows,nextRowNumber:nextId.current}:input;const q=previewAuthoredSupport(useSketchStore.getState(),target,request,up);setP(q);setMsg(q?'Preview only; no geometry or restraint committed.':'Refused: source-owned, occupied/duplicate station, overlapping signed face, locked host, invalid or duplicate support fields.');};
 return <div data-testid="sketcher-support-placement" className="grid gap-1 border border-slate-700 rounded p-1">
 <strong>{initialReview?'Revise reviewed support':'Place reviewed support'} · {target.nodeId||target.segmentId}</strong>
 <input className="ws-input w-full" aria-label="New support tag" placeholder="Unique support tag" value={input.tag} onChange={e=>set('tag',e.target.value)}/>
 {rows?<div data-testid="sk14-restraint-rows" className="grid gap-2">{rows.map(r=><fieldset key={r.id} data-testid={'sk14-row-'+r.id} className="grid gap-1 rounded border border-slate-600 p-2"><legend>Restraint {r.id}</legend>{fields(r)}<button className="ws-btn ws-btn-sm" disabled={rows.length===1} onClick={()=>{setRows(rs=>rs.filter(x=>x.id!==r.id));clear();}}>Remove {r.id}</button></fieldset>)}</div>:fields()}
 <button className="ws-btn ws-btn-sm" disabled={rows?.length>=12} onClick={add}>Add restraint row</button>
 <p>One physical support owner. Blank = unspecified/no declared face; 0 = explicit zero. Signed gaps are positive magnitudes. Mixed independent contact/spring laws may require mechanical review.</p>
 <button className="ws-btn ws-btn-sm" onClick={preview}>Preview support</button>
 {p&&<div data-testid="support-law-preview"><b>{p.review.status}</b> · XYZ {p.position.map(v=>v.toFixed(3)).join(' / ')} mm<p>{p.review.reason}</p>
 {p.review.law.version===2&&<div data-testid="sk14-row-preview">{p.review.law.rows.map(r=><div key={r.id} className="border-t border-slate-600">{r.id} · {r.kind} {r.axis??'all DOFs'} · + {format(r.positiveGap_mm)} / − {format(r.negativeGap_mm)} mm · μ {format(r.frictionCoefficient)} · rate {format(r.springRate_N_per_mm)} N/mm · preload {format(r.preload_N)} N · {p.review.rowReviews.find(x=>x.id===r.id)?.status}</div>)}</div>}
 <button className="ws-btn ws-btn-sm ws-btn-primary" onClick={()=>{const tx=p.verticalAxis===up?commitAuthoredSupport(useSketchStore.getState(),p):null;if(!tx){setMsg('Stale placement; preview again.');setP(null);return;}useSketchStore.setState(tx);setP(null);setMsg('Support review applied in one edit.');onApplied?.(tx.selectedNodeId);}}>Apply reviewed support</button></div>}
 {msg&&<p role="status">{msg}</p>}
 </div>;
}
