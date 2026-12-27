import React,{useState,useEffect} from 'react';
import {useAppStore} from '../store/appStore.js';
import {useSketchStore} from './SketcherStore.js';
import {saveRecovery,readRecovery} from './adapters/recoveryCheckpoint.js';
export function RecoveryCheckpoint(){
 const revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode),frame=useAppStore(s=>s.projectFrame);
 const [checkpoint,setCheckpoint]=useState(()=>{try{return readRecovery(localStorage);}catch{return null;}}),[message,setMessage]=useState(''),[review,setReview]=useState(null),[auto,setAuto]=useState(false);
 const dirty=checkpoint?checkpoint.document.savedModelRevision!==revision||JSON.stringify(checkpoint.document.projectFrame)!==JSON.stringify(frame):useSketchStore.getState().segments.length>0;
 const save=()=>{try{const r=saveRecovery(localStorage,useSketchStore.getState(),frame);setCheckpoint(r);setMessage('Recovery checkpoint saved on this device.');}catch(e){setMessage('Checkpoint not saved; previous copy retained: '+e.message);}};
 useEffect(()=>{if(!auto||!dirty||mode==='view')return;const timer=setTimeout(save,1000);return()=>clearTimeout(timer);},[auto,dirty,revision,frame,mode]);
 const preview=()=>{try{const p=readRecovery(localStorage);setReview(p?{p,revision}:null);setMessage(p?'Review checkpoint; current model unchanged.':'No local checkpoint.');}catch(e){setMessage(e.message);}};
 const restore=()=>{if(!review||review.revision!==useSketchStore.getState().modelRevision||mode==='view'){setMessage('Restore preview stale; review again.');setReview(null);return;}const ok=useSketchStore.getState().applyNativeDocument(review.p.document);setMessage(ok?'Recovered checkpoint; previous model remains in Undo.':'Recovery refused.');setReview(null);};
 return <details className="col-span-2 border border-slate-700 rounded p-1"><summary>Local recovery · {dirty?'Unsaved changes':'Checkpoint current'}</summary><p>Checkpoint stored only in this browser/device. Native JSON is the portable backup.</p><button className="ws-btn ws-btn-sm" onClick={save}>Save recovery checkpoint</button><label className="block"><input type="checkbox" checked={auto} disabled={mode==='view'} onChange={e=>setAuto(e.target.checked)}/> Auto checkpoint after edits (opt-in)</label><button className="ws-btn ws-btn-sm" disabled={mode==='view'} onClick={preview}>Preview recovery restore</button>{review&&<div><p>{review.p.savedAt} · {Object.keys(review.p.document.nodes).length} nodes · {review.p.document.segments.length} members; replaces current working model.</p><button className="ws-btn ws-btn-sm" onClick={restore}>Restore reviewed checkpoint</button><button className="ws-btn ws-btn-sm" onClick={()=>setReview(null)}>Cancel</button></div>}{message&&<p role="status">{message}</p>}</details>;
}
