import React,{useState} from 'react';
import {FlaskConical,Download,X} from 'lucide-react';
import {useSketchStore} from '../../sketcher/SketcherStore.js';
import {useAppStore} from '../../store/appStore.js';
import {sampleRegistry,sampleIds,loadSample,compareSample} from './sampleRegistry.js';
import {usePipeRackStore} from '../../piperack/store/usePipeRackStore.js';
import {useExtendedStore} from '../../calc-extended/store/useExtendedStore.js';
import {usePipeSolverMockSession} from '../../calc-extended/store/usePipeSolverMockSession.js';
import {sketcherToCanonicalGeometry} from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import {downloadTextFile} from '../../core/pcfx/pcfxFileUtils.js';

const defaults=id=>loadSample(id).settings;
const defaults01=defaults('BM-01');
const pretty=s=>JSON.stringify(s,null,2);
export function SampleTool(){
 const [open,setOpen]=useState(false),[sampleId,setSampleId]=useState('BM-01'),[record,setRecord]=useState(null),[error,setError]=useState(''),[settingsText,setSettingsText]=useState(pretty(defaults01)),[filter,setFilter]=useState(''),[differencesOnly,setDifferencesOnly]=useState(false);
 function settings(){const s=JSON.parse(settingsText);if(!s||typeof s!=='object'||Array.isArray(s))throw Error('Settings must be a JSON object.');return s;}
 function changeSample(id){setSampleId(id);setSettingsText(pretty(defaults(id)));setRecord(null);setError('');setFilter('');}
 function load(){
  try {
   if(sampleId==='BM-03'){
    if(!window.confirm('Replace current Pipe Rack project with BM-03?'))return;
    usePipeSolverMockSession.getState().restore();useAppStore.getState().clearBenchmarkMock();
    const p=loadSample('BM-03').rack;usePipeRackStore.getState().importState(p);
    useExtendedStore.getState().setMethodology(p.globalSettings.methodology);useExtendedStore.getState().setActiveSubTab('piperack');useAppStore.getState().setActiveTab('simpAnalysis');
    setSettingsText(pretty(p.globalSettings));setRecord(compareSample('BM-03',null,p));setError('');return;
   }
   const sample=loadSample(sampleId).geometry,sketch=useSketchStore.getState();
   if(Object.keys(sketch.nodes).length&&!window.confirm('Replace current Sketcher geometry with '+sampleId+'? You can undo the load.'))return;
   usePipeSolverMockSession.getState().restore();useAppStore.getState().clearBenchmarkMock();
   useSketchStore.getState().importFromCanonicalGeometry(sample);
   useSketchStore.getState().triggerAutoCenter();
   const geometry=useSketchStore.getState().exportToCanonicalGeometry();
   useAppStore.getState().setSketcherGeometry(geometry);
   useAppStore.getState().setActiveTab('sketcher');
   const s=defaults(sampleId);setSettingsText(pretty(s));setError('');
   if(['BM-06','BM-15'].includes(sampleId)){usePipeRackStore.getState().importState(s.rack);useExtendedStore.getState().setMethodology(s.rack.globalSettings.methodology);useExtendedStore.getState().updateEngineeringProject({frameSettings:s.frameSettings,equipment:s.equipment,primaryCase:s.primaryCase,includeRack:true});}
   else if(sampleId==='BM-05')useExtendedStore.getState().updateEngineeringProject({equipment:s,frameSettings:s.frameSettings,primaryCase:'OPERATING',includeRack:false});
   else useExtendedStore.getState().updateEngineeringProject({frameSettings:s,equipment:null,primaryCase:null,includeRack:false});
   setRecord(compareSample(sampleId,geometry,s));
  }catch(e){setError(e.message);}
 }
 function calculate(frame=false){
  try{if(sampleId==='BM-03'){const r=usePipeRackStore.getState();setRecord(compareSample('BM-03',null,{lines:r.lines,structuralSettings:r.structuralSettings,globalSettings:{...r.globalSettings,methodology:useExtendedStore.getState().methodology}}));setError('');return;}
   const s=useSketchStore.getState(),g=sketcherToCanonicalGeometry(s.nodes,s.segments),p=settings();
   if(['BM-06','BM-15'].includes(sampleId)){const r=usePipeRackStore.getState();p.rack={lines:r.lines,globalSettings:{...r.globalSettings,methodology:useExtendedStore.getState().methodology},structuralSettings:r.structuralSettings};useExtendedStore.getState().updateEngineeringProject({frameSettings:p.frameSettings,equipment:p.equipment,primaryCase:p.primaryCase,includeRack:true});}else if(sampleId==='BM-05')useExtendedStore.getState().updateEngineeringProject({equipment:p});else useExtendedStore.getState().updateEngineeringProject({frameSettings:p});
   setRecord(compareSample(sampleId,g,p,frame));setError('');
  }catch(e){setError(e.message);}
 }
 function updateSetting(key,value){try{setSettingsText(pretty({...settings(),[key]:Number(value)}));setError('');}catch(e){setError(e.message);}}
 let preview;try{preview=settings();}catch{preview={};}
 const [page,setPage]=useState(0); const pageSize=100;
 const rows=(record?.rows||[]).filter(r=>(!differencesOnly||!r.passed)&&r.key.toLowerCase().includes(filter.toLowerCase()));
 const pageCount=Math.max(1,Math.ceil(rows.length/pageSize)),currentPage=Math.min(page,pageCount-1);
 return <div className="shrink-0"><button type="button" title="Load engineering sample / benchmark" aria-label="Load engineering sample" data-testid="load-engineering-sample" onClick={()=>setOpen(v=>!v)} className="ws-btn ws-btn-sm"><FlaskConical size={15}/><span className="hidden sm:inline">Sample</span></button>
 {open&&<section className="fixed right-3 top-12 z-50 w-[min(760px,95vw)] max-h-[85vh] overflow-auto bg-slate-900 border border-slate-600 rounded-md p-3 shadow-xl text-slate-100 text-xs" data-testid="engineering-sample-panel">
 <div className="flex justify-between items-center"><strong>Engineering sample and reference comparison</strong><button className="ws-btn ws-btn-sm" aria-label="Close sample panel" onClick={()=>setOpen(false)}><X size={14}/></button></div>
 <select aria-label="Engineering sample" value={sampleId} onChange={e=>changeSample(e.target.value)} className="ws-input my-2">{sampleIds.map(id=><option key={id} value={id}>{id} — {sampleRegistry[id].title}</option>)}</select>
 <p>{sampleRegistry[sampleId].title}. {sampleRegistry[sampleId].kind==='rack'?'Loads the editable rack project.':'Loads the editable production Sketcher graph.'}</p>
 <div className="flex gap-2 flex-wrap items-center">
 <button className="ws-btn ws-btn-sm ws-btn-primary" data-testid={'sample-'+sampleId.toLowerCase().replace('-','')+'-load'} onClick={load}>Load / restore {sampleId}</button>
 <button className="ws-btn ws-btn-sm" onClick={()=>calculate(false)}>{sampleId==='BM-03'?'Compare current rack':'Compare current sketch'}</button>
 {['BM-06','BM-15'].includes(sampleId)?<button className="ws-btn ws-btn-sm" onClick={()=>calculate(true)}>Calculate integrated project</button>:sampleId==='BM-05'?<button className="ws-btn ws-btn-sm" onClick={()=>calculate(true)}>Calculate equipment loads</button>:sampleId==='BM-03'?null:sampleId==='BM-01'?<button className="ws-btn ws-btn-sm" data-testid="sample-frame-calculate" onClick={()=>calculate(true)}>Calculate planar frame</button>:<button className="ws-btn ws-btn-sm" data-testid="sample-spatial-calculate" onClick={()=>calculate(true)}>Calculate spatial frame</button>}
 </div>
 <div className="flex gap-2 py-2 flex-wrap">{(['BM-03','BM-05','BM-06','BM-11','BM-15'].includes(sampleId)?[]:[['tInstall','Install °F'],['tOperate','Operate °F'],...(sampleId==='BM-02'?[['fluidDensityKgM3','Fluid kg/m³'],['insulationMm','Insulation mm']]:[])]).map(([k,label])=><label key={k}>{label} <input className="ws-input w-24" type="number" value={preview[k]??''} onChange={e=>updateSetting(k,e.target.value)}/></label>)}</div>
 {sampleId==='BM-03'?<p>Change the actual rack inputs in Pipe Rack Calc → Multi-bay rack / spatial loads → Edit complete project JSON.</p>:<details><summary>Open calculation settings (JSON)</summary><p>Edit material overrides, component stiffness, acceleration, density, support springs, movements and nodal loads. Values are in N/mm/MPa and kg/m³; acceleration mm/s².</p><textarea aria-label="Open calculation settings" rows={12} className="w-full font-mono bg-slate-950 border border-slate-700 p-2" value={settingsText} onChange={e=>setSettingsText(e.target.value)}/><div className="flex gap-2"><button className="ws-btn ws-btn-sm" onClick={()=>setSettingsText(pretty(defaults(sampleId)))}>Restore settings</button><button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile(sampleId+'-settings.json',settingsText,'application/json')}>Export settings</button></div></details>}
 {error&&<p role="alert">{error}</p>}
 {record&&<><p data-testid="sample-validation-summary">{record.passed}/{record.total} comparisons passed ({record.percent.toFixed(1)}%). Snapshot of last comparison against fixed sample reference.</p><p>{record.scope}</p>
 {record.result&&<details><summary>Calculation results and assumptions</summary>{(record.result.warnings??[]).map((w,i)=><p key={i}>{w}</p>)}<p>Solver: {record.result.status}; total mass (kg): {record.result.totalMassKg??'—'}; free DOF residual: {record.result.freeResidualMax??'—'}</p>{record.result.globalEquilibrium&&<p>Global equilibrium residual: {record.result.globalEquilibrium.map(v=>v.toExponential(3)).join(', ')}</p>}</details>}
 <button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile(record.id+'-validation.json',JSON.stringify(record,null,2),'application/json')}><Download size={12}/> Export complete record</button>
 <div className="flex gap-2 items-center my-2"><input aria-label="Filter comparison rows" className="ws-input" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}} placeholder="Filter by node, element or result"/><label><input type="checkbox" checked={differencesOnly} onChange={e=>{setDifferencesOnly(e.target.checked);setPage(0);}}/> Differences only</label></div>
 <div className="flex items-center gap-2"><button className="ws-btn ws-btn-sm" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Previous</button><span>Page {currentPage+1} of {pageCount} · {rows.length} rows</span><button className="ws-btn ws-btn-sm" disabled={currentPage+1>=pageCount} onClick={()=>setPage(currentPage+1)}>Next</button></div><div className="ws-table-wrap max-h-80"><table className="ws-table"><thead><tr><th>Parameter</th><th>Expected</th><th>Actual</th><th>Error</th><th>Result</th></tr></thead><tbody>{rows.slice(currentPage*pageSize,(currentPage+1)*pageSize).map(r=><tr key={r.key}><td>{r.key}</td><td>{r.expected}</td><td>{r.actual??'—'}</td><td>{r.error?.toPrecision(3)??'—'}</td><td>{r.passed?'PASS':'DIFFERENCE'}</td></tr>)}</tbody></table></div></>}
 </section>}</div>;
}
