import React,{useState} from 'react';
import {useAnalysisStore} from '../AnalysisStore';
import {downloadTextFile} from '../../core/pcfx/pcfxFileUtils.js';
import {exportWarnings} from './pcfExport.js';
import {buildPcfExport} from './pcfCommand.js';
export function PcfExportButton(){
 const [open,setOpen]=useState(false),[notice,setNotice]=useState('');
 const has=useAnalysisStore(s=>s.segments.length>0);
 const exportNow=()=>{const s=useAnalysisStore.getState();try{
  const output=buildPcfExport(s.nodes,s.segments);
  downloadTextFile(output.filename,output.text,'text/plain;charset=utf-8');setNotice(output.notice);
 }catch(e){setNotice(`PCF export: ${e.message} Keep the native project file.`);}};
 return <div className="relative"><button type="button" className="ws-btn ws-btn-sm" data-testid="3d-simplified-pcf-export" disabled={!has} onClick={()=>setOpen(v=>!v)}>PCF</button>{open&&<div className="absolute z-30 right-0 w-72 bg-slate-900 p-2 text-xs border border-slate-600 rounded space-y-2">{exportWarnings(useAnalysisStore.getState()).map(t=><p key={t}>{t}</p>)}<button type="button" className="ws-btn ws-btn-sm" data-testid="3d-simplified-pcf-download" onClick={exportNow}>Export engineering PCF</button><button type="button" className="ws-btn ws-btn-sm" onClick={()=>setOpen(false)}>Close</button><p role="status">{notice}</p></div>}</div>;
}
