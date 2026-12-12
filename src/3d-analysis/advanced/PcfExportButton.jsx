import React,{useRef,useState} from 'react';
import {useAnalysisStore} from '../AnalysisStore';
import {downloadTextFile} from '../../core/pcfx/pcfxFileUtils.js';
import {exportSketchGraphToPCFX,importPCFXToSketchGraph} from '../../core/pcfx/pcfxRoundtripAdapter.js';
import {importEngineeringPcf} from '../../core/pcfx/engineeringPcf.js';
import {analysisToSketcher} from '../project/analysisToSketcher.js';
import {exportWarnings} from './pcfExport.js';
import {buildPcfExport} from './pcfCommand.js';
export function PcfExportButton(){
 const [open,setOpen]=useState(false),[notice,setNotice]=useState('');
 const fileInput=useRef(null);
 const has=useAnalysisStore(s=>s.segments.length>0);
 const exportNow=()=>{const s=useAnalysisStore.getState();try{
  const output=buildPcfExport(s.nodes,s.segments);
  downloadTextFile(output.filename,output.text,'text/plain;charset=utf-8');setNotice(output.notice);
 }catch(e){setNotice(`PCF export: ${e.message} Keep the native project file.`);}};
 const exportPcfx = () => {
   try {
     const {nodes, segments, params} = useAnalysisStore.getState();
     const graph = analysisToSketcher(nodes, segments);
     const doc = exportSketchGraphToPCFX({ ...graph, sketchSettings: { workingPlane: 'XY', workingElevation: 0, designTemperature: params.designTemp_F } });
     downloadTextFile('3d-calc-geometry.pcfx', `${JSON.stringify(doc, null, 2)}\n`, 'application/json');
     setNotice('Exported PCFX geometry. Use Save for calculations and equipment settings.');
   } catch (error) { setNotice(`PCFX export: ${error.message}`); }
 };
 const importFile = async (event) => {
   const file = event.target.files?.[0];
   event.target.value = '';
   if (!file) return;
   try {
     const content = await file.text();
     const state = useAnalysisStore.getState();
     if (file.name.toLowerCase().endsWith('.pcf')) {
       const {geometry, warnings} = importEngineeringPcf(content);
       if (!state.importFromCanonicalGeometry(geometry)) throw new Error('The file has no valid piping model.');
       setNotice([`Opened ${file.name}.`, ...warnings].join(' '));
     } else {
       const graph = importPCFXToSketchGraph(JSON.parse(content));
       if (!graph.ok) throw new Error(graph.diagnostics.map((item) => item.message).join('; '));
       if (!graph.segments.length) throw new Error('The file has no piping members.');
       state.importFromSketcher(graph.nodes, graph.segments, { designTemperature: graph.sketchSettings?.designTemperature });
       setNotice(`Opened ${file.name}. Use an analysis project to load solver and equipment settings.`);
     }
   } catch (error) { setNotice(`Could not open ${file.name}: ${error.message}`); }
 };
 return <div className="relative">
   <button type="button" className="ws-btn ws-btn-sm" data-testid="3d-simplified-pcf-export" onClick={()=>setOpen(v=>!v)}>PCF / PCFX</button>
   {open&&<div className="absolute z-30 left-0 w-72 whitespace-normal bg-slate-900 p-2 text-xs border border-slate-600 rounded space-y-2">
     <button type="button" className="ws-btn ws-btn-sm" onClick={() => fileInput.current?.click()}>Open PCF / PCFX</button>
     <input ref={fileInput} type="file" accept=".pcf,.pcfx" hidden onChange={importFile} data-testid="3d-simplified-pcf-input" />
     {has&&<>{exportWarnings(useAnalysisStore.getState()).map(t=><p key={t}>{t}</p>)}
       <button type="button" className="ws-btn ws-btn-sm" data-testid="3d-simplified-pcf-download" onClick={exportNow}>Export engineering PCF</button>
       <button type="button" className="ws-btn ws-btn-sm" onClick={exportPcfx}>Export PCFX</button>
     </>}
     <button type="button" className="ws-btn ws-btn-sm" onClick={()=>setOpen(false)}>Close</button>
     <p role="status">{notice}</p>
   </div>}
 </div>;
}
