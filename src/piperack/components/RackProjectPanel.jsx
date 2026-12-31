import {publishActiveReportContext} from '../../reporting/publishActiveReportContext.js';
import React,{useState,useEffect,useRef} from 'react';
import {captureCalculation,attachCalculationResult,calculationProvenance} from '../../core/solvers/calculationRevision.js';
import {useEngineeringCalculation,currentInputKey,calculationSession,markEngineeringDraftChanged} from '../../core/solvers/useEngineeringCalculation.js';
import {usePipeRackStore} from '../store/usePipeRackStore.js';
import {usePipeSolverMockSession} from '../../calc-extended/store/usePipeSolverMockSession.js';
import {useExtendedStore} from '../../calc-extended/store/useExtendedStore.js';
import {solveRackProject} from '../../core/solvers/piperack/solveRackProject.js';
import {compareBM03,loadBM03} from '../../benchmarking/samples/bm03.js';
import {downloadTextFile} from '../../core/pcfx/pcfxFileUtils.js';
import {createRackIsoHandoff,RACK_HANDOFF_EVENT} from '../../iso-migration/rackHandoff.js';
export function RackProjectPanel(){
 const lines=usePipeRackStore(s=>s.lines),globalSettings=usePipeRackStore(s=>s.globalSettings),structuralSettings=usePipeRackStore(s=>s.structuralSettings);
 const methodology=useExtendedStore(s=>s.methodology);
 const liveResult=usePipeRackStore(s=>s.spatialProjectResult),setResult=usePipeRackStore(s=>s.setSpatialProjectResult);
 const [draft,setDraft]=useState(null),[error,setError]=useState(''),draftRef=useRef(draft);draftRef.current=draft;
 const project=()=>{const r=usePipeRackStore.getState();return {lines:r.lines,globalSettings:{...r.globalSettings,methodology:useExtendedStore.getState().methodology},structuralSettings:r.structuralSettings};};
 const effectiveInput=()=>draftRef.current===null?project():JSON.parse(draftRef.current);
 const {record:snapshot,setLast,currentKey,freshness}=useEngineeringCalculation('piperack-spatial',effectiveInput),result=snapshot?.result??liveResult,record=snapshot?.reference;
 function calculate(compare=false){try{const capture=captureCalculation(project(),calculationSession()),p=capture.input,r=compare?compareBM03(p):null,result=r?.result??solveRackProject(p),snapshot=attachCalculationResult(capture,result,r);setLast(snapshot);setResult(result);if(snapshot.key===currentInputKey(effectiveInput))publishActiveReportContext({moduleId:'piperack-spatial',title:'Multi-bay rack spatial calculation',input:{...p,calculationProvenance:calculationProvenance(snapshot,snapshot.key)},result:{...result,methodId:'MULTIBAY_RACK_SPATIAL',calculationExecutionStatus:result.status,status:result.status==='UNDEFINED'?'MISSING_DATA':'SCREENING_ONLY'}});setError('');}catch(e){setError(e.message);}}
 function handoff(){try{const project=createRackIsoHandoff(snapshot,currentInputKey(effectiveInput));window.dispatchEvent(new CustomEvent(RACK_HANDOFF_EVENT,{detail:project}));setError('');}catch(e){setError(e.message);}}
 function restore(){if(!window.confirm('Replace the current rack with BM-03?'))return;const p=loadBM03();usePipeSolverMockSession.getState().restore();usePipeRackStore.getState().importState(p);useExtendedStore.getState().setMethodology(p.globalSettings.methodology);setDraft(null);setResult(null);}
 function apply(){try{const p=JSON.parse(draft);if(!Array.isArray(p.lines)||!p.globalSettings||!p.structuralSettings)throw Error('Provide lines, globalSettings and structuralSettings.');usePipeRackStore.getState().importState(p);if(p.globalSettings.methodology)useExtendedStore.getState().setMethodology(p.globalSettings.methodology);setDraft(null);setResult(null);setError('');}catch(e){setError(e.message);}}
 return <details className="ws-card p-2 m-2 text-xs shrink-0 max-h-[55vh] overflow-y-auto" open={Boolean(globalSettings.bays?.length)||undefined}>
 <summary className="cursor-pointer font-semibold">Multi-bay rack / spatial loads</summary>
 <div className="flex flex-wrap gap-2 my-2"><button className="ws-btn ws-btn-sm" onClick={restore}>Load BM-03</button><button className="ws-btn ws-btn-sm ws-btn-primary" data-testid="run-multibay-rack" onClick={()=>calculate()}>Calculate rack</button><button className="ws-btn ws-btn-sm" onClick={()=>calculate(true)}>Compare BM-03 reference</button><button className="ws-btn ws-btn-sm" onClick={()=>setDraft(JSON.stringify(project(),null,2))}>Edit complete project JSON</button><button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile('rack-project.json',JSON.stringify(project(),null,2),'application/json')}>Export inputs</button></div>
 {draft!==null&&<div><textarea aria-label="Rack project JSON" className="w-full bg-slate-950 p-2 font-mono" rows={12} value={draft} onChange={e=>{draftRef.current=e.target.value;setDraft(e.target.value);markEngineeringDraftChanged('piperack-spatial');}}/><button className="ws-btn ws-btn-sm" onClick={apply}>Apply to rack</button></div>}
 {error&&<p role="alert">{error}</p>}
 {result&&<div><p data-testid="rack-result-freshness">{snapshot?freshness+' · '+snapshot.revision:'Integrated calculation snapshot'}</p><p>Last calculation: {result.status} | {Object.values(result.frameResults||{}).filter(f=>f.status==='CALCULATED').length}/{lines.length} lines solved | Mass: {result.totalMassKg?.toFixed(3)??'—'} kg | Static section width: {result.layout?.width_mm?.toFixed(2)??'—'} mm</p>
 {record&&<p data-testid="bm03-validation-summary">{record.passed}/{record.total} reference comparisons passed</p>}
 <div className="flex flex-wrap gap-2">{import.meta.env.VITE_ISO_DRAW_PREVIEW==='1'&&<button type="button" data-testid="rack-iso-handoff" className="ws-btn ws-btn-sm" disabled={!snapshot||freshness!=='CURRENT'} onClick={handoff}>Send current centreline to 3D Iso Draw</button>}<button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile('rack-results.json',JSON.stringify(snapshot?{input:snapshot.input,result,calculationProvenance:calculationProvenance(snapshot,currentInputKey(effectiveInput))}:{result,calculationProvenance:{freshness:'UNTRACKED_INTEGRATED_SNAPSHOT'}},null,2),'application/json')}>Export spatial results</button>{record&&<button className="ws-btn ws-btn-sm" onClick={()=>downloadTextFile('BM-03-validation.json',JSON.stringify(record,null,2),'application/json')}>Export comparisons</button>}</div>
 <div className="ws-table-wrap"><table className="ws-table"><thead><tr><th>Bay</th><th>Line</th><th>Signed movement (in)</th><th>Required length (ft)</th><th>Width (mm)</th><th>Height (mm)</th></tr></thead><tbody>{result.bayResults?.flatMap(b=>b.lines.map(l=><tr key={b.id+l.id}><td>{b.id}</td><td>{l.id}</td><td>{l.deltaIn?.toFixed(3)}</td><td>{l.requiredLengthFt?.toFixed(3)}</td><td>{l.widthMm?.toFixed(1)}</td><td>{l.heightMm?.toFixed(1)}</td></tr>))}</tbody></table></div>
 <details><summary>Support group reactions (on pipes; N and N·mm)</summary><div className="ws-table-wrap"><table className="ws-table"><thead><tr><th>Group</th><th>Force X/Y/Z</th><th>Moment X/Y/Z</th></tr></thead><tbody>{Object.values(result.supportGroups||{}).map(g=><tr key={g.id}><td>{g.id}</td><td>{g.forceN.map(v=>v.toFixed(2)).join(' / ')}</td><td>{g.momentNmm.map(v=>v.toFixed(2)).join(' / ')}</td></tr>)}</tbody></table></div></details>
 <details><summary>Static route clearances</summary>{result.clearancePairs?.map(p=><p key={p.a+p.b}>{p.a} / {p.b}: {p.minimumClearanceMm.toFixed(2)} mm (target {p.requestedClearanceMm} mm)</p>)}</details>
 {result.warnings?.map((w,i)=><p key={i} className="text-amber-300">{w}</p>)}{result.assumptions?.map((w,i)=><p key={i}>{w}</p>)}
 {record&&<details><summary>Reference differences ({record.total-record.passed})</summary>{record.rows.filter(r=>!r.passed).map(r=><p key={r.key}>{r.key}: {r.actual??'undefined'} vs {r.expected}</p>)}</details>}
 </div>}
 </details>;
}
