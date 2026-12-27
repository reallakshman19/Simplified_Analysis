import {browserReplacement,markPortableSaved,replacementWitness,matchesReplacement} from './adapters/replacementProtection.js';
import {useAppStore} from '../store/appStore.js';
import React,{useEffect,useRef,useState} from 'react';
import {FolderOpen} from 'lucide-react';
import {useSketchStore} from './SketcherStore';
export function NativeFileLoad({className}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),active=useRef(null);
 const stop=()=>{active.current?.terminate();active.current=null;};
 useEffect(()=>()=>stop(),[]);
 const load=e=>{
  const file=e.target.files?.[0];e.target.value='';if(!file)return;stop();setBusy(true);setMessage('Reading model…');
  const initial=useSketchStore.getState(),{projectFrame,nextSourceOrientation}=useAppStore.getState();
  const witness=replacementWitness(initial,projectFrame,nextSourceOrientation);
  const unchanged=()=>{const app=useAppStore.getState();return matchesReplacement(witness,useSketchStore.getState(),app.projectFrame,app.nextSourceOrientation);};
  try{
   const worker=new Worker(new URL('./adapters/nativeImport.worker.js',import.meta.url),{type:'module'});active.current=worker;
   const finish=msg=>{if(active.current!==worker)return;stop();setBusy(false);setMessage(msg);};
   worker.onmessage=({data})=>{if(active.current!==worker)return;if(data.error){finish('Load error: '+data.error);return;}if(!unchanged()){finish('Model changed during load; current edits retained.');return;}
    if(data.kind==='staged'&&(useAppStore.getState().nextSourceOrientation!==nextSourceOrientation||useAppStore.getState().projectFrame.upAxis!==projectFrame.upAxis)){finish('Orientation changed during load; try again.');return;}
    const s=useSketchStore.getState();const review=browserReplacement(s,projectFrame,'Loading '+file.name);if(!review.ok){finish(review.message);return;}const result=data.kind==='staged'?s.applyStagedImport(data.document):s.applyNativeDocument(data.document);if(result&&data.kind==='staged')useAppStore.getState().consumeSourceOrientation(nextSourceOrientation);if(result&&data.kind==='native')markPortableSaved(useSketchStore.getState(),useAppStore.getState().projectFrame);finish(result?'Model loaded.':'Model not loaded.');};
   worker.onerror=e=>finish('Load worker error: '+e.message);worker.onmessageerror=()=>finish('Load worker response invalid.');worker.postMessage({file,verticalAxis:projectFrame.upAxis,orientation:nextSourceOrientation});
  }catch(err){stop();setBusy(false);setMessage('Load error: '+err.message);}
 };
 return <><label title="Load Sketch from JSON" className={className+' cursor-pointer'}><FolderOpen size={13} className="text-violet-400"/><span>Load</span><input data-testid="sketcher-native-file-input" type="file" accept=".json" className="hidden" onChange={load}/></label>{busy&&<button className="ws-btn ws-btn-sm" onClick={()=>{stop();setBusy(false);setMessage('Load cancelled; model unchanged.');}}>Cancel load</button>}{message&&<p className="col-span-2 text-[10px]" role="status">{message}</p>}</>;
}
