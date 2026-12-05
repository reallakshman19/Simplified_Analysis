import React,{useState} from 'react';
import { FlaskConical, Download, X } from 'lucide-react';
import { useSketchStore } from '../../sketcher/SketcherStore.js';
import { useAppStore } from '../../store/appStore.js';
import { loadBM01,compareBM01 } from './bm01.js';
import { compareBM01Frame } from './bm01Frame.js';
import { sketcherToCanonicalGeometry } from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { downloadTextFile } from '../../core/pcfx/pcfxFileUtils.js';

export function SampleTool(){
 const [open,setOpen]=useState(false),[record,setRecord]=useState(null),[error,setError]=useState(''),[tInstall,setInstall]=useState(100),[tOperate,setOperate]=useState(300),[valve,setValve]=useState(10),[flange,setFlange]=useState(5);
 function load(){
  try {
   const sample=loadBM01(), sketch=useSketchStore.getState();
   if(Object.keys(sketch.nodes).length && !window.confirm('Replace current Sketcher geometry with BM-01? You can undo the load.'))return;
   sketch.importFromCanonicalGeometry(sample);
   useSketchStore.getState().triggerAutoCenter();
   const geometry=useSketchStore.getState().exportToCanonicalGeometry();
   useAppStore.getState().setSketcherGeometry(geometry);
   useAppStore.getState().setActiveTab('sketcher');
   setInstall(sample.tInstall);setOperate(sample.tOperate);
   setRecord(compareBM01(geometry,{tInstall:sample.tInstall,tOperate:sample.tOperate}));setError('');
  }catch(e){setError(e.message);}
 }
 function compare(){
  try{
   const s=useSketchStore.getState();
   setRecord(compareBM01(sketcherToCanonicalGeometry(s.nodes,s.segments),{tInstall:Number(tInstall),tOperate:Number(tOperate)}));setError('');
  }catch(e){setError(e.message);}
 }
 function frame(){
  try{const s=useSketchStore.getState();setRecord(compareBM01Frame(sketcherToCanonicalGeometry(s.nodes,s.segments),{tInstall:Number(tInstall),tOperate:Number(tOperate),componentFactors:{VALVE:Number(valve),FLANGE:Number(flange)}}));setError('');}catch(e){setError(e.message);}
 }
 return <div className="shrink-0"><button type="button" title="Load engineering sample / benchmark" aria-label="Load engineering sample" data-testid="load-engineering-sample" onClick={()=>setOpen(v=>!v)} className="ws-btn ws-btn-sm"><FlaskConical size={15}/><span>Sample</span></button>
 {open&&<section className="fixed right-3 top-12 z-50 w-[min(680px,95vw)] max-h-[85vh] overflow-auto bg-slate-900 border border-slate-600 rounded-md p-3 shadow-xl text-slate-100 text-xs" data-testid="engineering-sample-panel">
 <div className="flex justify-between items-center"><strong>BM-01 — Complex process piping</strong><button className="ws-btn ws-btn-sm" aria-label="Close sample panel" onClick={()=>setOpen(false)}><X size={14}/></button></div>
 <p>20 nodes, 19 segments, reducer, tee, valves, flanges, anchors and guides. Loads a real editable Sketcher model.</p>
 <div className="flex gap-2 flex-wrap items-center"><button className="ws-btn ws-btn-sm ws-btn-primary" data-testid="sample-bm01-load" onClick={load}>Load / restore BM-01</button><button className="ws-btn ws-btn-sm" onClick={compare}>Compare current sketch</button><button className="ws-btn ws-btn-sm" data-testid="sample-frame-calculate" onClick={frame}>Calculate planar frame</button></div>
 <div className="flex gap-2 py-2"><label>Install °F <input className="ws-input w-20" type="number" value={tInstall} onChange={e=>setInstall(e.target.value)}/></label><label>Operate °F <input className="ws-input w-20" type="number" value={tOperate} onChange={e=>setOperate(e.target.value)}/></label></div>
 <div className="flex gap-2 flex-wrap"><label>Valve stiffness factor <input type="number" className="ws-input w-20" value={valve} onChange={e=>setValve(e.target.value)}/></label><label>Flange stiffness factor <input type="number" className="ws-input w-20" value={flange} onChange={e=>setFlange(e.target.value)}/></label></div>
 {error&&<p role="alert">{error}</p>}
 {record&&<><p data-testid="sample-validation-summary">{record.passed}/{record.total} comparisons passed ({record.percent.toFixed(1)}%). Snapshot of last comparison.</p><p>{record.scope}</p>{record.result&&<details><summary>Frame assumptions and diagnostics</summary>{record.result.warnings.map((w,i)=><p key={i}>{w}</p>)}<p>Free DOF residual: {record.result.freeResidualMax??'—'}</p></details>}<button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile('BM-01-validation.json',JSON.stringify(record,null,2),'application/json')}><Download size={12}/> Export record</button>
 <div className="ws-table-wrap max-h-80"><table className="ws-table"><thead><tr><th>Parameter</th><th>Expected</th><th>Actual</th><th>Error</th><th>Result</th></tr></thead><tbody>{record.rows.map(r=><tr key={r.key}><td>{r.key}</td><td>{r.expected}</td><td>{r.actual??'—'}</td><td>{r.error?.toPrecision(3)??'—'}</td><td>{r.passed?'PASS':'DIFFERENCE'}</td></tr>)}</tbody></table></div></>}
 </section>}</div>;
}
