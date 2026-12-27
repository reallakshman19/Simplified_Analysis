import React,{useLayoutEffect,useRef,useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {contextEditReceipt,previewContextExact,applyContextExact} from './commands/contextExactEdit.js';
const defaults={xyz:'',datum:'start',distance:'',fixed:'start',length:'',axis:'Y',offset:'',lead:'',tail:''};
export function ContextExactEditor({kind,id,onClose}){
 const initial=useRef(contextEditReceipt(useSketchStore.getState(),kind,id));
 const [fields,setFields]=useState(defaults),[preview,setPreview]=useState(null),[message,setMessage]=useState('');
 const input=useRef(null);
 useLayoutEffect(()=>{input.current?.focus({preventScroll:true});},[]);
 const set=(k,v)=>{setFields(f=>({...f,[k]:v}));setPreview(null);setMessage('');};
 const review=kind==='split'||kind==='reroute';
 const submit=e=>{e.preventDefault();const s=useSketchStore.getState();
  if(review&&!preview){const p=previewContextExact(s,initial.current,fields);setPreview(p);setMessage(p?'Preview only. Review and apply.':'Invalid or stale selection; enter valid exact dimensions.');return;}
  const tx=applyContextExact(s,initial.current,fields,preview);
  if(!tx){setMessage('Refused: invalid dimensions, stale selection or rigid closure. No edit.');setPreview(null);return;}
  const warnings=tx.supportIds?.length?['Exact edit moved '+tx.supportIds.length+' support locations; restraint definitions unchanged.']:[];
  useSketchStore.setState({...tx.next,...(warnings.length?{importWarnings:[...s.importWarnings,...warnings]}:{})});onClose();
 };
 const field=(k,label,first=false,type='number')=><label className="grid gap-1">{label}<input ref={first?input:null} data-testid={'sketcher-context-exact-'+k} aria-label={label} type={type} step={type==='number'?'any':undefined} className="ws-input w-full" value={fields[k]} onChange={e=>set(k,e.target.value)}/></label>;
 return <form data-testid="sketcher-context-exact-editor" className="grid gap-1 mt-1 border-t border-slate-700 pt-1" onSubmit={submit} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}}}>
 <strong>{{move:'Move selected node · XYZ mm',split:'Insert exact shared station',resize:'Change pipe length · connected rigid ports follow',reroute:'Offset selected pipe · endpoints stay fixed'}[kind]}</strong>
 {kind==='move'&&field('xyz','Exact absolute XYZ mm',true,'text')}
 {kind==='split'&&<><label>Datum <select aria-label="Exact split datum" className="ws-input" value={fields.datum} onChange={e=>set('datum',e.target.value)}><option value="start">Start port</option><option value="end">End port</option></select></label>{field('distance','Exact split distance mm',true)}</>}
 {kind==='resize'&&<><label>Hold endpoint <select aria-label="Exact resize fixed endpoint" className="ws-input" value={fields.fixed} onChange={e=>set('fixed',e.target.value)}><option value="start">Start port</option><option value="end">End port</option></select></label>{field('length','Exact new pipe length mm',true)}</>}
 {kind==='reroute'&&<><label>Offset axis <select aria-label="Exact reroute axis" className="ws-input" value={fields.axis} onChange={e=>set('axis',e.target.value)}>{['X','Y','Z'].map(x=><option key={x}>{x}</option>)}</select></label>{field('offset','Exact offset mm',true)}{field('lead','Exact start distance mm')}{field('tail','Exact end distance mm')}<span className="text-amber-200">Bend geometry remains unassigned.</span></>}
 {preview&&<div data-testid="sketcher-context-exact-preview">{kind==='split'?'XYZ '+preview.position.map(v=>v.toFixed(3)).join(' / ')+' mm':'Length '+preview.originalLength.toFixed(3)+' → '+preview.newLength.toFixed(3)+' mm'}</div>}
 <div className="flex gap-1"><button type="submit" className="ws-btn ws-btn-sm ws-btn-primary">{review&&!preview?'Preview exact edit':'Apply exact edit'}</button><button type="button" className="ws-btn ws-btn-sm" onClick={onClose}>Cancel</button></div>
 <p role="status">{message}</p>
 </form>;
}
