import {useExtendedStore} from '../store/useExtendedStore.js';
import {useAppStore} from '../../store/appStore.js';
import React,{useState,useEffect} from 'react';
import {loadBM05,compareBM05} from '../../benchmarking/samples/bm05.js';
import {solveEquipmentProject} from '../../core/solvers/equipment/solveEquipmentProject.js';
import {useSketchStore} from '../../sketcher/SketcherStore.js';
import {downloadTextFile} from '../../core/pcfx/pcfxFileUtils.js';
const pretty=v=>JSON.stringify(v,null,2),fmt=v=>Number.isFinite(v)?v.toFixed(3):'—';
export function EquipmentLoadsPanel(){
 const project=useExtendedStore(s=>s.engineeringProject?.equipment),update=useExtendedStore(s=>s.updateEngineeringProject),loadSequence=useExtendedStore(s=>s.projectLoadSequence);
 const [input,setInput]=useState(()=>pretty(project??{frameSettings:{},frameCases:[],connections:[]})),[result,setResult]=useState(null),[reference,setReference]=useState(null),[error,setError]=useState('');
 useEffect(()=>{setInput(pretty(useExtendedStore.getState().engineeringProject?.equipment??{frameSettings:{},frameCases:[],connections:[]}));setResult(null);setReference(null);},[loadSequence]);
 useEffect(()=>{setInput(pretty(project??{frameSettings:{},frameCases:[],connections:[]}));},[project]);
 function load(){if(!window.confirm('Replace current Sketcher model with the BM-05 equipment network?'))return;const x=loadBM05();useSketchStore.getState().importFromCanonicalGeometry(x.geometry);useSketchStore.getState().triggerAutoCenter();useAppStore.getState().setSketcherGeometry(useSketchStore.getState().exportToCanonicalGeometry());update({equipment:x.project,frameSettings:x.project.frameSettings});setInput(pretty(x.project));setResult(null);setReference(null);}
 function run(compare){try{const p=JSON.parse(input),g=useSketchStore.getState().exportToCanonicalGeometry();update({equipment:p});const r=compare?compareBM05(g,p):null;setReference(r);setResult(r?.result??solveEquipmentProject(g,p));setError('');}catch(e){setError(e.message);}}
 return <div className="ws-page overflow-y-auto p-3 text-xs space-y-3">
 <h2 className="font-semibold text-sm">Equipment, nozzle and flange loads</h2><p>Calculate from the current editable Sketcher network or explicit signed manual load combinations. Loads in N / N·mm and points in mm; pressure in MPa unless explicitly marked psi.</p>
 <div className="flex flex-wrap gap-2"><button className="ws-btn ws-btn-sm" onClick={load}>Load BM-05 geometry and settings</button><button className="ws-btn ws-btn-sm ws-btn-primary" onClick={()=>run(false)}>Calculate equipment loads</button><button className="ws-btn ws-btn-sm" onClick={()=>run(true)}>Compare BM-05 reference</button><button className="ws-btn ws-btn-sm" onClick={()=>{try{update({equipment:JSON.parse(input)});setError('');}catch(e){setError(e.message);}}}>Apply configuration to project</button><button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile('equipment-inputs.json',input,'application/json')}>Export inputs</button></div>
 <details open><summary>Open equipment configuration and load combinations</summary><textarea aria-label="Equipment calculation JSON" className="w-full bg-slate-950 border border-slate-700 p-2 font-mono" rows={14} value={input} onChange={e=>setInput(e.target.value)}/></details>
 {error&&<p role="alert">{error}</p>}
 {result&&<><p>Last calculation: {result.status}. Engineering comparisons are advisory, not operational gates.</p>{reference&&<p data-testid="bm05-validation-summary">{reference.passed}/{reference.total} independent references matched</p>}
 <div className="flex gap-2"><button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile('equipment-results.json',pretty(result),'application/json')}>Export results</button>{reference&&<button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile('BM-05-validation.json',pretty(reference),'application/json')}>Export comparison</button>}</div>
 <div className="ws-table-wrap"><table className="ws-table"><thead><tr><th>Equipment / case</th><th>Fr / Fl / Fc (N)</th><th>Mr / Ml / Mc (N·mm)</th><th>Allowable ratio</th><th>Shell ratio</th><th>Legacy flange ratio</th><th>Equivalent / rated psi</th></tr></thead><tbody>{Object.values(result.connections).flatMap(c=>Object.values(c.records).map(r=><tr key={c.id+'/'+r.id}><td>{c.id} / {r.id}</td><td>{r.local?.forceN.map(fmt).join(' / ')??r.diagnostic}</td><td>{r.local?.momentNmm.map(fmt).join(' / ')??'—'}</td><td>{fmt(r.vendor?.ratio)} {r.vendor?.status}</td><td>{fmt(r.mist?.interactionRatio)} {r.mist?.status}</td><td>{fmt(r.flange?.ratio)} {r.flange?.legacyStatus}</td><td>{fmt(r.flange?.totalEquivalentPsi)} / {fmt(r.flangeBasis?.ratingPsi)} {r.flange?.equivalentPressureStatus}</td></tr>))}</tbody></table></div>
 {result.warnings.map((w,i)=><p key={i} className="text-amber-300">{w}</p>)}{result.assumptions.map((w,i)=><p key={i}>{w}</p>)}
 {reference&&<details><summary>Reference differences ({reference.total-reference.passed})</summary>{reference.rows.filter(r=>!r.passed).map(r=><p key={r.key}>{r.key}: {fmt(r.actual)} vs {fmt(r.expected)}</p>)}</details>}</>}
 </div>;
}
