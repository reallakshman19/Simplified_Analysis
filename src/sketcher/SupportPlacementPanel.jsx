import React,{useState} from 'react';
import {useAppStore} from '../store/appStore.js';
import {useSketchStore} from './SketcherStore.js';
import {previewAuthoredSupport,commitAuthoredSupport} from './commands/authoredSupport.js';
export function SupportPlacementPanel({target,onApplied}){
 const up=useAppStore(s=>s.projectFrame.upAxis);
 const [input,setInput]=useState({kind:'ANCHOR',tag:'',axis:up,positiveGap:'',negativeGap:'',friction:'',rate:'',preload:''}),[p,setP]=useState(null),[msg,setMsg]=useState('');
 const set=(k,v)=>{setInput(x=>({...x,[k]:v}));setP(null);setMsg('');};
 const num=(k,label)=><label>{label}<input aria-label={label} className="ws-input w-full" type="number" step="any" min="0" value={input[k]} onChange={e=>set(k,e.target.value)}/></label>;
 return <div data-testid="sketcher-support-placement" className="grid gap-1 border border-slate-700 rounded p-1">
 <strong>Place reviewed support · {target.nodeId||target.segmentId}</strong>
 <input className="ws-input w-full" aria-label="New support tag" placeholder="Unique support tag" value={input.tag} onChange={e=>set('tag',e.target.value)}/>
 <select className="ws-input" aria-label="New support law" value={input.kind} onChange={e=>{setInput(x=>({...x,kind:e.target.value,positiveGap:'',negativeGap:'',friction:'',rate:'',preload:''}));setP(null);}}>{['ANCHOR','REST','GUIDE','LINE_STOP','HOLD_DOWN','SPRING'].map(k=><option key={k}>{k}</option>)}</select>
 {input.kind!=='ANCHOR'&&<><label>Global axis (project up {up}) <select aria-label="New support global axis" className="ws-input" value={input.axis} onChange={e=>set('axis',e.target.value)}>{['X','Y','Z'].map(k=><option key={k}>{k}</option>)}</select></label>
 {input.kind==='SPRING'?<>{num('rate','Spring rate N/mm')}{num('preload','Installed preload N')}</>:<>{num('positiveGap','Positive movement gap mm')}{num('negativeGap','Negative movement gap mm')}{num('friction','Friction coefficient')}<span>Blank = unspecified/no declared face; 0 = explicit zero. Distances are positive magnitudes on signed faces.</span></>}</>}
 <button className="ws-btn ws-btn-sm" onClick={()=>{const q=previewAuthoredSupport(useSketchStore.getState(),target,input,up);setP(q);setMsg(q?'Preview only; no geometry or restraint committed.':'Refused: source-owned, duplicate, occupied, non-pipe or invalid support fields.');}}>Preview support</button>
 {p&&<div data-testid="support-law-preview"><b>{p.review.status}</b> · XYZ {p.position.map(v=>v.toFixed(3)).join(' / ')} mm<p>{p.review.reason}</p><button className="ws-btn ws-btn-sm ws-btn-primary" onClick={()=>{const tx=commitAuthoredSupport(useSketchStore.getState(),p);if(!tx){setMsg('Stale placement; preview again.');setP(null);return;}useSketchStore.setState(tx);setP(null);onApplied?.(tx.selectedNodeId);}}>Apply reviewed support</button></div>}
 {msg&&<p role="status">{msg}</p>}
 </div>;
}
