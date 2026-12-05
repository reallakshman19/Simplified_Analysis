import React,{useState,useEffect,useRef} from 'react';
import {FramePropertiesEditor} from './FramePropertiesEditor.jsx';
import {resolveFrameSettings} from '../../core/settings/resolveFrameSettings.js';
import {useExtendedStore} from '../store/useExtendedStore.js';
import {useAppStore} from '../../store/appStore.js';
import {useSketchStore} from '../../sketcher/SketcherStore.js';
import {usePipeRackStore} from '../../piperack/store/usePipeRackStore.js';
import {loadBM06,compareBM06} from '../../benchmarking/samples/bm06.js';
import {runEngineeringAsync} from '../../core/solvers/runEngineeringAsync.js';
import {compareIntegratedReference} from '../../benchmarking/samples/integratedComparison.js';
import bm06Reference from '../../../benchmarks/samples/BM-06/expected-results.json' with {type:'json'};
import {publishActiveReportContext} from '../../reporting/publishActiveReportContext.js';
import {createIntegratedEngineeringReport} from '../../core/reporting/createIntegratedEngineeringReport.js';
import {exportSketchGraphToPCFX,importPCFXToSketchGraph} from '../../core/pcfx/pcfxRoundtripAdapter.js';
import {sketcherToCanonicalGeometry} from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import {exportEngineeringPcf,importEngineeringPcf} from '../../core/pcfx/engineeringPcf.js';
import {downloadTextFile} from '../../core/pcfx/pcfxFileUtils.js';
const pretty=v=>JSON.stringify(v,null,2);
const config=p=>({frameSettings:p?.frameSettings??{},equipment:p?.equipment??null,primaryCase:p?.primaryCase??null,includeRack:p?.includeRack??false});
export function IntegratedEngineeringPanel(){
 const current=useExtendedStore(s=>s.engineeringProject),seq=useExtendedStore(s=>s.projectLoadSequence);
 const [draft,setDraft]=useState(()=>pretty(config(current))),[last,setLast]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const file=useRef(null),job=useRef(null);const [running,setRunning]=useState(false);
 useEffect(()=>()=>job.current?.abort(),[]);
 useEffect(()=>{job.current?.abort();setDraft(pretty(config(useExtendedStore.getState().engineeringProject)));setLast(null);},[seq]);
 useEffect(()=>{setDraft(pretty(config(current)));},[current]);
 function install(g){useSketchStore.getState().importFromCanonicalGeometry(g);useSketchStore.getState().triggerAutoCenter();useAppStore.getState().setSketcherGeometry(useSketchStore.getState().exportToCanonicalGeometry());}
 function load(){if(!window.confirm('Replace current sketch and rack with BM-06?'))return;const x=loadBM06();install(x.geometry);usePipeRackStore.getState().importState(x.project.rack);useExtendedStore.getState().setMethodology(x.project.rack.globalSettings.methodology);const p={...config(x.project),includeRack:true};useExtendedStore.getState().updateEngineeringProject(p);setDraft(pretty(p));setLast(null);setNotice('BM-06 loaded. Calculate or compare reference.');setError('');}
 function inputs(){const p=JSON.parse(draft);if(!p||typeof p!=='object'||Array.isArray(p))throw Error('Settings must be a JSON object.');const g=useSketchStore.getState().exportToCanonicalGeometry(),r=usePipeRackStore.getState();return {...p,geometry:g,rack:p.includeRack?{lines:r.lines,globalSettings:{...r.globalSettings,methodology:useExtendedStore.getState().methodology},structuralSettings:r.structuralSettings}:null};}
 function apply(){const p=inputs();useExtendedStore.getState().updateEngineeringProject(config(p));const basis=resolveFrameSettings(useAppStore.getState().getResolvedEngineeringSettings(),p.frameSettings);return {...p,frameSettings:basis.values,frameSettingOrigins:basis.origins};}
 async function run(compare=false){job.current?.abort();const ctrl=new AbortController();job.current=ctrl;setRunning(true);try{const p=apply(),result=await runEngineeringAsync(p,{signal:ctrl.signal});if(job.current!==ctrl||ctrl.signal.aborted)return;const r=compare?compareIntegratedReference(result,bm06Reference):null;if(result.rack)usePipeRackStore.getState().setSpatialProjectResult(result.rack);setLast({input:p,result,reference:r});publishActiveReportContext({moduleId:'integrated-engineering',title:'Integrated engineering calculations',input:p,result:{...result,status:result.status==='UNDEFINED'?'MISSING_DATA':'SCREENING_ONLY',calculationExecutionStatus:result.status}});setError('');setNotice('Calculation snapshot: recalculate after input changes.');}catch(e){if(job.current===ctrl&&!ctrl.signal.aborted)setError(e.message);}finally{if(job.current===ctrl)setRunning(false);}}
 function report(format){if(!last)return;try{const bundle=createIntegratedEngineeringReport(last.input,last.result),content=format==='csv'?bundle.csv:format==='md'?bundle.markdown:pretty(bundle.report);downloadTextFile('integrated-calculation.'+format,content,format==='json'?'application/json':'text/plain');}catch(e){setError(e.message);}}
 function exportGeometry(kind){try{const s=useSketchStore.getState();if(kind==='pcf')downloadTextFile('engineering-network.pcf',exportEngineeringPcf(s.exportToCanonicalGeometry()),'text/plain');else downloadTextFile('engineering-network.pcfx',pretty(exportSketchGraphToPCFX({nodes:s.nodes,segments:s.segments,sketchSettings:{workingPlane:s.workingPlane,workingElevation:s.workingElevation,designTemperature:s.designTemperature}})),'application/json');setError('');}catch(e){setError(e.message);}}
 async function openGeometry(event){const f=event.target.files?.[0];event.target.value='';if(!f)return;try{const text=await f.text();let g;if(f.name.toLowerCase().endsWith('.pcf')){const r=importEngineeringPcf(text);g=r.geometry;setNotice(r.warnings.join(' '));}else{const r=importPCFXToSketchGraph(JSON.parse(text));if(!r.ok)throw Error(r.diagnostics.map(d=>d.message).join('; '));g=sketcherToCanonicalGeometry(r.nodes,r.segments,{plane:r.sketchSettings?.workingPlane,designTemperature_F:r.sketchSettings?.designTemperature});setNotice('PCFX geometry loaded.');}install(g);setLast(null);setError('');}catch(e){setError(e.message);}}
 return <div className="ws-page overflow-y-auto p-3 text-xs space-y-3">
 <h2 className="font-semibold text-sm">Spatial frame and integrated calculations</h2><p>Uses the current editable Sketcher network, saved equipment configuration and optional live Pipe Rack inputs. Existing simplified methods are unchanged.</p>
 <div className="flex flex-wrap gap-2"><button className="ws-btn ws-btn-sm" onClick={load}>Load BM-06</button><button className="ws-btn ws-btn-sm" onClick={()=>{const g=useAppStore.getState().activeCanonicalGeometry;if(g?.nodes?.length&&window.confirm('Replace sketch with active canonical geometry?'))install(g);}}>Use active canonical geometry</button><button className="ws-btn ws-btn-sm" onClick={()=>{try{apply();setError('');setNotice('Configuration applied to project.');}catch(e){setError(e.message);}}}>Apply configuration</button><button className="ws-btn ws-btn-sm ws-btn-primary" data-testid="calculate-integrated-project" onClick={()=>run()}>{running?'Recalculate project':'Calculate project'}</button><button className="ws-btn ws-btn-sm" onClick={()=>run(true)}>Compare BM-06</button>{running&&<button className="ws-btn ws-btn-sm" onClick={()=>{job.current?.abort();setRunning(false);setNotice('Calculation cancelled. Inputs retained.');}}>Cancel calculation</button>}</div>
 <FramePropertiesEditor/>
 <details><summary>Project configuration (JSON)</summary><p>Explicit frame settings, equipment cases, primary frame case ID, and includeRack flag. Apply before Save Project.</p><textarea className="w-full font-mono bg-slate-950 border border-slate-700 p-2" aria-label="Integrated configuration JSON" rows={14} value={draft} onChange={e=>setDraft(e.target.value)}/></details>
 <div className="flex flex-wrap gap-2"><button className="ws-btn ws-btn-sm" onClick={()=>exportGeometry('pcfx')}>Export PCFX</button><button className="ws-btn ws-btn-sm" onClick={()=>exportGeometry('pcf')}>Export engineering PCF</button><button className="ws-btn ws-btn-sm" onClick={()=>file.current?.click()}>Open PCF / PCFX</button><input ref={file} type="file" accept=".pcf,.pcfx,.json" hidden onChange={openGeometry}/></div>
 {notice&&<p>{notice}</p>}{error&&<p role="alert">{error}</p>}
 {last&&<><p>Calculation: {last.result.status} · Nodes: {last.input.geometry.nodes.length} · Elements: {last.input.geometry.segments.length} · Network mass: {last.result.frame?.totalMassKg?.toFixed(3)??'—'} kg · Rack mass: {last.result.rack?.totalMassKg?.toFixed(3)??'—'} kg</p>{last.reference&&<p data-testid="bm06-validation-summary">{last.reference.passed}/{last.reference.total} independent reference comparisons matched</p>}
 <div className="flex flex-wrap gap-2">{['json','md','csv'].map(f=><button key={f} className="ws-btn ws-btn-sm" onClick={()=>report(f)}>Export {f.toUpperCase()} report</button>)}</div>
 <div className="ws-table-wrap"><table className="ws-table"><thead><tr><th>Node</th><th>Reaction force (N)</th><th>Reaction moment (N·mm)</th></tr></thead><tbody>{Object.entries(last.result.frame?.nodeResults??{}).filter(([,n])=>n.fixed.length||n.springs.some(v=>v>0)).map(([id,n])=><tr key={id}><td>{id}</td><td>{n.reaction.slice(0,3).map(v=>v.toFixed(3)).join(' / ')}</td><td>{n.reaction.slice(3).map(v=>v.toFixed(3)).join(' / ')}</td></tr>)}</tbody></table></div>
 {last.result.warnings.map((w,i)=><p key={i}>{w}</p>)}{last.result.assumptions.map((w,i)=><p key={i}>{w}</p>)}</>}
 </div>;
}
