import React,{useEffect,useMemo,useRef,useState} from 'react';
import {formatStagedSupportCounts} from './adapters/stagedSupportRecognition.js';
import {useSketchStore} from './SketcherStore';
import {downloadTextFile} from '../core/pcfx/pcfxFileUtils.js';
export function SourceImport(){
  const uxmlLoaded=useSketchStore(s=>s.sourceModel?.schema==='uxml-source/v1');
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),worker=useRef(null),ticket=useRef(0);
  const stop=()=>{ticket.current++;worker.current?.terminate();worker.current=null;};
  useEffect(()=>()=>stop(),[]);
  const cancel=()=>{stop();setBusy(false);setMessage('Import cancelled; existing model unchanged.');};
  const load=async e=>{
    const file=e.target.files?.[0];e.target.value='';if(!file)return;
    stop();const token=ticket.current,initial=useSketchStore.getState();
    setBusy(true);setMessage('Reading source...');
    const current=()=>token===ticket.current;
    const unchanged=()=>{const s=useSketchStore.getState();return s.nodes===initial.nodes&&s.segments===initial.segments&&s.sourceModel===initial.sourceModel;};
    const finish=msg=>{if(!current())return;worker.current?.terminate();worker.current=null;setBusy(false);setMessage(msg);};
    try{
      if(/\.(uxml|xml)$/i.test(file.name)){
        const text=await file.text();if(!current())return;
        if(!unchanged()){finish('Model changed during import; source not applied. Reopen source to replace current model.');return;}
        const {uxmlToCanonical}=await import('../core/geometry/adapters/uxmlToCanonical.js');if(!current())return;
        if(!unchanged()){finish('Model changed during import; source not applied.');return;}
        const r=uxmlToCanonical(text),s=useSketchStore.getState();s.importFromCanonicalGeometry(r.geometry);
        useSketchStore.setState(v=>({sourceModel:{schema:'uxml-source/v1',rawText:text,notes:r.notes},importWarnings:[...v.importWarnings,...r.notes],lastDraftingCommand:'IMPORT_UXML'}));
        finish('Imported '+r.geometry.segments.length+' UXML pieces; '+r.notes.length+' notes');return;
      }
      const w=new Worker(new URL('./adapters/stagedImport.worker.js',import.meta.url),{type:'module'});worker.current=w;
      w.onmessage=({data})=>{
        if(!current())return;
        if(data.stage){setMessage(data.stage);return;}
        if(data.error){finish('Import error: '+data.error);return;}
        if(!unchanged()){finish('Model changed during import; source not applied. Reopen source to replace current model.');return;}
        try{const r=useSketchStore.getState().applyStagedImport(data.result);
          finish(r.summary.records+' source records / '+r.summary.branches+' branches; '+r.summary.represented+' represented; '+r.summary.unrepresented+' retained without geometry; '+r.summary.unresolvedLinks+' unresolved links; '+r.summary.supportRecords+' supports; '+r.summary.supportTopology.attachedInterior+' exact interior attachments; '+formatStagedSupportCounts(r.summary.supportRecognition));}
        catch(error){finish('Import error: '+error.message);}
      };
      w.onerror=e=>finish('Import worker error: '+e.message);w.onmessageerror=()=>finish('Import worker response could not be decoded.');w.postMessage({file});
    }catch(err){finish('Import error: '+err.message);}
  };
  const exportUxml=async()=>{
    const {exportEditedUxml}=await import('./adapters/exportEditedUxml.js');
    try{
      const result=exportEditedUxml(useSketchStore.getState());
      downloadTextFile('sketcher-edited.uxml',result.text,'application/xml');
      setMessage('Exported UXML: '+result.changedComponents+' pipe section edits and '+result.changedNodes+' node position edits.');
    }catch(err){setMessage('UXML export not saved: '+err.message);}
  };
  return <div className="space-y-1"><label className="ws-btn ws-btn-sm w-full cursor-pointer">Import UXML / staged JSON<input data-testid="sketcher-source-import" type="file" accept=".uxml,.xml,.json" className="hidden" onChange={load}/></label>{uxmlLoaded&&<><UxmlSupportLocator/><button type="button" className="ws-btn ws-btn-sm w-full" onClick={exportUxml} disabled={busy} title="Export pipe OD, wall and supported straight-run position edits">Export UXML</button></>}{busy&&<button className="ws-btn ws-btn-sm" onClick={cancel}>Cancel import</button>}<div data-testid="sketcher-import-summary" role="status" className="text-xs text-slate-300">{message}</div></div>;
}

function UxmlSupportLocator(){
  const nodes=useSketchStore(s=>s.nodes),selected=useSketchStore(s=>s.selectedNodeId);
  const stations=useMemo(()=>Object.entries(nodes).flatMap(([id,n])=>{
    const rows=n.meta?.uxmlSupportRecords;
    return rows?.length?[{id,label:rows.map(r=>r.name||r.componentId).join(' / ')+' ('+id+')'}]:[];
  }),[nodes]);
  if(!stations.length)return null;
  return <label className="grid gap-1 text-xs">
    <span>Find UXML support</span>
    <select className="ws-input w-full" value={stations.some(s=>s.id===selected)?selected:''} onChange={e=>{
      const id=e.target.value||null;
      useSketchStore.setState({activeTool:'select',selectedNodeId:id,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},snapNodeId:null});
    }}>
      <option value="">Select support station</option>
      {stations.map(({id,label})=><option key={id} value={id}>{label}</option>)}
    </select>
  </label>;
}