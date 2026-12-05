import React,{useState} from 'react';
import {FlaskConical,Download,X} from 'lucide-react';
import {useSketchStore} from '../../sketcher/SketcherStore.js';
import {useAppStore} from '../../store/appStore.js';
import {loadBM01,compareBM01} from './bm01.js';
import {compareBM01Frame} from './bm01Frame.js';
import {loadBM02,bm02Settings,compareBM02} from './bm02.js';
import {loadBM03,compareBM03} from './bm03.js';
import {loadBM05,compareBM05} from './bm05.js';
import {loadBM06,compareBM06} from './bm06.js';
import {usePipeRackStore} from '../../piperack/store/usePipeRackStore.js';
import {useExtendedStore} from '../../calc-extended/store/useExtendedStore.js';
import {usePipeSolverMockSession} from '../../calc-extended/store/usePipeSolverMockSession.js';
import {sketcherToCanonicalGeometry} from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import {downloadTextFile} from '../../core/pcfx/pcfxFileUtils.js';

const defaults01={tInstall:100,tOperate:300,componentFactors:{VALVE:10,FLANGE:5}};
const defaults=id=>id==='BM-06'?loadBM06().project:id==='BM-05'?loadBM05().project:id==='BM-03'?loadBM03().globalSettings:id==='BM-02'?bm02Settings():structuredClone(defaults01);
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
    const p=loadBM03();usePipeRackStore.getState().importState(p);
    useExtendedStore.getState().setMethodology(p.globalSettings.methodology);useExtendedStore.getState().setActiveSubTab('piperack');useAppStore.getState().setActiveTab('simpAnalysis');
    setSettingsText(pretty(p.globalSettings));setRecord(compareBM03(p));setError('');return;
   }
   const sample=sampleId==='BM-06'?loadBM06().geometry:sampleId==='BM-05'?loadBM05().geometry:sampleId==='BM-02'?loadBM02():loadBM01(),sketch=useSketchStore.getState();
   if(Object.keys(sketch.nodes).length&&!window.confirm('Replace current Sketcher geometry with '+sampleId+'? You can undo the load.'))return;
   sketch.importFromCanonicalGeometry(sample);
   useSketchStore.getState().triggerAutoCenter();
   const geometry=useSketchStore.getState().exportToCanonicalGeometry();
   useAppStore.getState().setSketcherGeometry(geometry);
   useAppStore.getState().setActiveTab('sketcher');
   const s=defaults(sampleId);setSettingsText(pretty(s));setError('');
   if(sampleId==='BM-06'){usePipeRackStore.getState().importState(s.rack);useExtendedStore.getState().setMethodology(s.rack.globalSettings.methodology);useExtendedStore.getState().updateEngineeringProject({frameSettings:s.frameSettings,equipment:s.equipment,primaryCase:s.primaryCase,includeRack:true});}
   else if(sampleId==='BM-05')useExtendedStore.getState().updateEngineeringProject({equipment:s,frameSettings:s.frameSettings,primaryCase:'OPERATING'});
   else useExtendedStore.getState().updateEngineeringProject({frameSettings:s,equipment:null,primaryCase:null,includeRack:false});
   setRecord(sampleId==='BM-06'?compareBM06(geometry,s):sampleId==='BM-05'?compareBM05(geometry,s):sampleId==='BM-02'?compareBM02(geometry,s):compareBM01(geometry,s));
  }catch(e){setError(e.message);}
 }
 function calculate(frame=false){
  try{if(sampleId==='BM-03'){const r=usePipeRackStore.getState();setRecord(compareBM03({lines:r.lines,structuralSettings:r.structuralSettings,globalSettings:{...r.globalSettings,methodology:useExtendedStore.getState().methodology}}));setError('');return;}
   const s=useSketchStore.getState(),g=sketcherToCanonicalGeometry(s.nodes,s.segments),p=settings();
   if(sampleId==='BM-06'){const r=usePipeRackStore.getState();p.rack={lines:r.lines,globalSettings:{...r.globalSettings,methodology:useExtendedStore.getState().methodology},structuralSettings:r.structuralSettings};useExtendedStore.getState().updateEngineeringProject({frameSettings:p.frameSettings,equipment:p.equipment,primaryCase:p.primaryCase,includeRack:true});}else if(sampleId==='BM-05')useExtendedStore.getState().updateEngineeringProject({equipment:p});else useExtendedStore.getState().updateEngineeringProject({frameSettings:p});
   setRecord(sampleId==='BM-06'?compareBM06(g,p):sampleId==='BM-05'?compareBM05(g,p):sampleId==='BM-02'?compareBM02(g,p):frame?compareBM01Frame(g,p):compareBM01(g,p));setError('');
  }catch(e){setError(e.message);}
 }
 function updateSetting(key,value){try{setSettingsText(pretty({...settings(),[key]:Number(value)}));setError('');}catch(e){setError(e.message);}}
 let preview;try{preview=settings();}catch{preview={};}
 const rows=(record?.rows||[]).filter(r=>(!differencesOnly||!r.passed)&&r.key.toLowerCase().includes(filter.toLowerCase()));
 return <div className="shrink-0"><button type="button" title="Load engineering sample / benchmark" aria-label="Load engineering sample" data-testid="load-engineering-sample" onClick={()=>setOpen(v=>!v)} className="ws-btn ws-btn-sm"><FlaskConical size={15}/><span>Sample</span></button>
 {open&&<section className="fixed right-3 top-12 z-50 w-[min(760px,95vw)] max-h-[85vh] overflow-auto bg-slate-900 border border-slate-600 rounded-md p-3 shadow-xl text-slate-100 text-xs" data-testid="engineering-sample-panel">
 <div className="flex justify-between items-center"><strong>Engineering sample and reference comparison</strong><button className="ws-btn ws-btn-sm" aria-label="Close sample panel" onClick={()=>setOpen(false)}><X size={14}/></button></div>
 <select aria-label="Engineering sample" value={sampleId} onChange={e=>changeSample(e.target.value)} className="ws-input my-2"><option value="BM-01">BM-01 — complex planar piping</option><option value="BM-02">BM-02 — spatial piping, gravity and movement</option><option value="BM-03">BM-03 — six-line multi-bay rack</option><option value="BM-05">BM-05 — equipment and flange loads</option><option value="BM-06">BM-06 — integrated 63-element process network</option></select>
 <p>{sampleId==='BM-06'?'Four-anchor, 64-node network with two branches, equipment and separate rack calculations.':sampleId==='BM-05'?'Three equipment nozzles on the complex BM-02 network, four load combinations each.':sampleId==='BM-03'?'Six lines, three tiers and two anchor bays. Loads the editable Pipe Rack project.':sampleId==='BM-02'?'40 nodes, 39 elements, three anchors, mixed sizes and three flanged valves.':'20 nodes, 19 segments, reducer, tee, valves, flanges, anchors and guides.'}{sampleId!=='BM-03'?' Loads an editable production Sketcher graph.':''}</p>
 <div className="flex gap-2 flex-wrap items-center">
 <button className="ws-btn ws-btn-sm ws-btn-primary" data-testid={sampleId==='BM-06'?'sample-bm06-load':sampleId==='BM-05'?'sample-bm05-load':sampleId==='BM-03'?'sample-bm03-load':sampleId==='BM-02'?'sample-bm02-load':'sample-bm01-load'} onClick={load}>Load / restore {sampleId}</button>
 <button className="ws-btn ws-btn-sm" onClick={()=>calculate(false)}>{sampleId==='BM-03'?'Compare current rack':'Compare current sketch'}</button>
 {sampleId==='BM-06'?<button className="ws-btn ws-btn-sm" onClick={()=>calculate(true)}>Calculate integrated project</button>:sampleId==='BM-05'?<button className="ws-btn ws-btn-sm" onClick={()=>calculate(true)}>Calculate equipment loads</button>:sampleId==='BM-03'?null:sampleId==='BM-01'?<button className="ws-btn ws-btn-sm" data-testid="sample-frame-calculate" onClick={()=>calculate(true)}>Calculate planar frame</button>:<button className="ws-btn ws-btn-sm" data-testid="sample-spatial-calculate" onClick={()=>calculate(true)}>Calculate spatial frame</button>}
 </div>
 <div className="flex gap-2 py-2 flex-wrap">{(['BM-03','BM-05','BM-06'].includes(sampleId)?[]:[['tInstall','Install °F'],['tOperate','Operate °F'],...(sampleId==='BM-02'?[['fluidDensityKgM3','Fluid kg/m³'],['insulationMm','Insulation mm']]:[])]).map(([k,label])=><label key={k}>{label} <input className="ws-input w-24" type="number" value={preview[k]??''} onChange={e=>updateSetting(k,e.target.value)}/></label>)}</div>
 {sampleId==='BM-03'?<p>Change the actual rack inputs in Pipe Rack Calc → Multi-bay rack / spatial loads → Edit complete project JSON.</p>:<details><summary>Open calculation settings (JSON)</summary><p>Edit material overrides, component stiffness, acceleration, density, support springs, movements and nodal loads. Values are in N/mm/MPa and kg/m³; acceleration mm/s².</p><textarea aria-label="Open calculation settings" rows={12} className="w-full font-mono bg-slate-950 border border-slate-700 p-2" value={settingsText} onChange={e=>setSettingsText(e.target.value)}/><div className="flex gap-2"><button className="ws-btn ws-btn-sm" onClick={()=>setSettingsText(pretty(defaults(sampleId)))}>Restore settings</button><button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile(sampleId+'-settings.json',settingsText,'application/json')}>Export settings</button></div></details>}
 {error&&<p role="alert">{error}</p>}
 {record&&<><p data-testid="sample-validation-summary">{record.passed}/{record.total} comparisons passed ({record.percent.toFixed(1)}%). Snapshot of last comparison against fixed sample reference.</p><p>{record.scope}</p>
 {record.result&&<details><summary>Calculation results and assumptions</summary>{record.result.warnings.map((w,i)=><p key={i}>{w}</p>)}<p>Solver: {record.result.status}; total mass (kg): {record.result.totalMassKg??'—'}; free DOF residual: {record.result.freeResidualMax??'—'}</p>{record.result.globalEquilibrium&&<p>Global equilibrium residual: {record.result.globalEquilibrium.map(v=>v.toExponential(3)).join(', ')}</p>}</details>}
 <button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile(record.id+'-validation.json',JSON.stringify(record,null,2),'application/json')}><Download size={12}/> Export complete record</button>
 <div className="flex gap-2 items-center my-2"><input aria-label="Filter comparison rows" className="ws-input" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Filter by node, element or result"/><label><input type="checkbox" checked={differencesOnly} onChange={e=>setDifferencesOnly(e.target.checked)}/> Differences only</label></div>
 <div className="ws-table-wrap max-h-80"><table className="ws-table"><thead><tr><th>Parameter</th><th>Expected</th><th>Actual</th><th>Error</th><th>Result</th></tr></thead><tbody>{rows.map(r=><tr key={r.key}><td>{r.key}</td><td>{r.expected}</td><td>{r.actual??'—'}</td><td>{r.error?.toPrecision(3)??'—'}</td><td>{r.passed?'PASS':'DIFFERENCE'}</td></tr>)}</tbody></table></div></>}
 </section>}</div>;
}
