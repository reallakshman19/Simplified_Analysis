import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
export function SourceImport(){
  const [message,setMessage]=useState('');
  const load=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;
    try{const s=useSketchStore.getState(),text=await file.text();
      if(/\.(uxml|xml)$/i.test(file.name)){const r=await s.importUxmlText(text);setMessage('Imported '+r.geometry.segments.length+' UXML pieces; '+r.notes.length+' notes');}
      else{const r=s.importStaged(JSON.parse(text));setMessage(r.summary.records+' source records / '+r.summary.branches+' branches; '+r.summary.represented+' represented; '+r.summary.unrepresented+' retained without geometry');}
    }catch(err){setMessage('Import error: '+err.message);}};
  return <div className="space-y-1"><label className="ws-btn ws-btn-sm w-full cursor-pointer">Import UXML / staged JSON<input data-testid="sketcher-source-import" type="file" accept=".uxml,.xml,.json" className="hidden" onChange={load}/></label><div data-testid="sketcher-import-summary" role="status" className="text-xs text-slate-300">{message}</div></div>;
}
