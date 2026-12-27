import React,{useState,useEffect,useMemo} from 'react';
import {useShallow} from 'zustand/react/shallow';
import {useAppStore} from '../store/appStore.js';
import {useSketchStore} from './SketcherStore.js';
import {saveRecovery,readRecovery,recoveryDirty,RECOVERY_KEY,REPLACEMENT_KEY} from './adapters/recoveryCheckpoint.js';
import {browserReplacement,replacementWitness,matchesReplacement} from './adapters/replacementProtection.js';
export function RecoveryCheckpoint(){
 const frame=useAppStore(s=>s.projectFrame),orientation=useAppStore(s=>s.nextSourceOrientation);
 const state=useSketchStore(useShallow(s=>({nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,sketchCaseProfile:s.sketchCaseProfile,workingPlane:s.workingPlane,workingElevation:s.workingElevation,designTemperature:s.designTemperature,gridSize:s.gridSize,snapToGrid:s.snapToGrid,routeBore:s.routeBore,historyLimit:s.historyLimit,lastImportDiagnostics:s.lastImportDiagnostics,lastImportLossContract:s.lastImportLossContract,modelRevision:s.modelRevision,interactionEpoch:s.interactionEpoch,interactionMode:s.interactionMode})));
 const [initial]=useState(()=>{try{return {checkpoint:readRecovery(localStorage)};}catch(e){return {checkpoint:null,error:'Checkpoint could not be read: '+e.message};}});
 const [checkpoint,setCheckpoint]=useState(initial.checkpoint),[message,setMessage]=useState(initial.error??''),[review,setReview]=useState(null),[auto,setAuto]=useState(false),[expanded,setExpanded]=useState(false);
 // Compare actual persisted content, never revision numbers across reloads.
 // Avoid serializing industrial graphs in a closed panel on every pointer edit.
 const dirty=useMemo(()=>expanded||auto?recoveryDirty(state,frame,checkpoint):null,[state,frame,checkpoint,expanded,auto]);
 const save=()=>{try{const r=saveRecovery(localStorage,useSketchStore.getState(),useAppStore.getState().projectFrame);setCheckpoint(r);setMessage('Recovery checkpoint saved on this device.');}catch(e){setMessage('Checkpoint not saved; previous copy retained: '+e.message);}};
 useEffect(()=>{if(!auto||!dirty||state.interactionMode==='view')return;const timer=setTimeout(save,1000);return()=>clearTimeout(timer);},[auto,dirty,state,frame]);
 useEffect(()=>{const onStorage=e=>{if(e.key===RECOVERY_KEY||e.key===REPLACEMENT_KEY){setReview(null);try{setCheckpoint(readRecovery(localStorage));setMessage('Local checkpoint changed in another tab. Review again.');}catch(err){setMessage('Checkpoint unreadable: '+err.message);}}};window.addEventListener('storage',onStorage);return()=>window.removeEventListener('storage',onStorage);},[]);
 const preview=(key=RECOVERY_KEY)=>{setAuto(false);try{const p=readRecovery(localStorage,key);setReview(p?{p,key,raw:localStorage.getItem(key),witness:replacementWitness(useSketchStore.getState(),frame,orientation)}:null);setMessage(p?'Review checkpoint; current model unchanged.':'No local checkpoint.');}catch(e){setMessage(e.message);}};
 const restore=()=>{try{
  if(!review||!matchesReplacement(review.witness,useSketchStore.getState(),useAppStore.getState().projectFrame,useAppStore.getState().nextSourceOrientation)||localStorage.getItem(review.key)!==review.raw){setMessage('Restore preview stale; review again.');setReview(null);return;}
  // Restoring pre-replacement backup snapshots the current model into the same
  // key, but the already-reviewed target is captured and cannot change.
  const protection=browserReplacement(useSketchStore.getState(),frame,'Recovery restore',true);if(!protection.ok){setMessage(protection.message);return;}
  const ok=useSketchStore.getState().applyNativeDocument(review.p.document);setMessage(ok?'Recovered checkpoint; previous model remains in Undo.':'Recovery refused.');setReview(null);
 }catch(e){setMessage('Recovery refused: '+e.message);setReview(null);}};
 return <details className="col-span-2 border border-slate-700 rounded p-1" onToggle={e=>setExpanded(e.currentTarget.open)}><summary>Local recovery · {dirty===null?'Review checkpoint':dirty?'Unsaved changes':'Checkpoint current'}</summary><p>Checkpoint stored only in this browser/device. Native JSON is the portable backup. Before-replace backup is separate.</p><button className="ws-btn ws-btn-sm" onClick={save}>Save recovery checkpoint</button><label className="block"><input type="checkbox" checked={auto} disabled={state.interactionMode==='view'} onChange={e=>setAuto(e.target.checked)}/> Auto checkpoint after edits (opt-in)</label><button className="ws-btn ws-btn-sm" disabled={state.interactionMode==='view'} onClick={()=>preview()}>Preview recovery restore</button><button className="ws-btn ws-btn-sm" disabled={state.interactionMode==='view'} onClick={()=>preview(REPLACEMENT_KEY)}>Preview before-replace backup</button>{review&&<div><p>{review.p.savedAt} · {Object.keys(review.p.document.nodes).length} nodes · {review.p.document.segments.length} members; replaces current working model.</p><button className="ws-btn ws-btn-sm" onClick={restore}>Restore reviewed checkpoint</button><button className="ws-btn ws-btn-sm" onClick={()=>setReview(null)}>Cancel</button></div>}{message&&<p role="status">{message}</p>}</details>;
}
