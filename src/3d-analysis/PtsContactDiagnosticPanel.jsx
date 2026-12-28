import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useAnalysisStore} from './AnalysisStore.js';
import {ptsContactReviewRows,previewPtsCalcContactDiagnostic,runPtsCalcContactDiagnostic} from './run/ptsIsoContactDiagnostic.js';

import {captureCurrentPtsContactBinding} from '../diagnostics/ptsContactCurrentBinding.js';
import {projectPtsContactIssueInventory,isCurrentPtsContactLink} from '../diagnostics/ptsContactIssueProjection.js';
import {PtsReviewedSourceFrictionPanel} from './PtsReviewedSourceFrictionPanel.jsx';
import {PtsIndustrialRackReferencePanel} from './PtsIndustrialRackReferencePanel.jsx';
import {PtsCompoundContactReferencePanel} from './PtsCompoundContactReferencePanel.jsx';
import PtsHistoryStageEditor from './PtsHistoryStageEditor.jsx';
import {readPtsStageFields,readPtsHistoryControlFields,emptyPtsHistoryControls} from './PtsHistoryStageFields.js';
const number=value=>value.trim()===''?null:Number(value);
const initial={path:'',modulusMPa:'',poisson:'',gravity:'',internalMPa:'',externalMPa:'',axialBasis:''};
const rowKey=r=>JSON.stringify([r.nodeId,r.rowId]);
const format=n=>Number.isFinite(n)?n.toPrecision(6):'—';
const qtext=q=>q?.value==null?'withheld ('+(q?.reason??'not available')+')':(Array.isArray(q.value)?q.value.map(format).join(', '):format(q.value))+' '+q.unit;
function ContactIssueInventory({inventory,onLink}){
 return <section className="border border-slate-600 p-2 space-y-2" data-testid="pts-contact-inventory">
  <h4 className="font-semibold">Typed contact evidence · {inventory.status}</h4>
  <p>Separate diagnostic inventory. Trial residuals are evidence, never rejected physical results.</p>
  {inventory.reason&&<p>{inventory.reason}</p>}
  {inventory.stages.map(stage=><details key={stage.attemptIndex} data-testid={stage.accepted?'pts-inventory-accepted':'pts-inventory-rejected'}>
   <summary>{stage.id} · attempt {stage.attemptIndex+1} · {stage.disposition} · {stage.reason??'verified accepted equilibrium'}</summary>
   {stage.mechanicalFactor!=null&&<div>Mechanical {format(stage.mechanicalFactor)} / thermal {format(stage.thermalFactor)} · previous accepted {stage.referenceStep??'initial'} · {stage.iterations??'—'} iterations</div>}
   <div>Cumulative work: {qtext(stage.totalDissipation)}</div>
   {inventory.rows.filter(r=>r.attemptIndex===stage.attemptIndex).map(r=><div key={r.key} className="border-t border-slate-600 py-1" data-testid="pts-inventory-face">
    <button type="button" className="ws-btn ws-btn-sm" data-testid="pts-inventory-link" onClick={()=>onLink(r.link)}>Locate {r.workingEntity.id} · {r.authoredControl.rowId} · {r.authoredControl.side}</button>
    <div>Force residual: {qtext(r.forceResidual)} · gap residual: {qtext(r.gapResidual)}</div>
    <div data-testid="pts-inventory-physical">{r.normalReaction.value==null?'Physical values withheld':r.mode+' · normal '+qtext(r.normalReaction)+' · friction '+qtext(r.frictionGlobal)+' · Coulomb bound '+qtext(r.frictionLimit)+' · clearance '+qtext(r.clearance)+' · slip '+qtext(r.slipGlobal)+' · incremental work '+qtext(r.incrementDissipation)+' · spring energy '+qtext(r.springEnergy)}</div>
   </div>)}
  </details>)}
  {inventory.issues.map(i=><div key={i.key}>{i.stage} · {i.code}: {i.message}</div>)}
 </section>;
}
export default function PtsContactDiagnosticPanel(){
 const nodes=useAnalysisStore(s=>s.nodes),revision=useAnalysisStore(s=>s.analysisRevision),axis=useAnalysisStore(s=>s.verticalAxis);
 const archive=useAnalysisStore(s=>s.archivedSourceSketch);
 const rows=useMemo(()=>ptsContactReviewRows({nodes}),[nodes]);
 const [resultNode,setResultNode]=useState('');
 const [inputs,setInputs]=useState(initial),[reviews,setReview]=useState({}),[preview,setPreview]=useState(null),[result,setResult]=useState(null),[running,setRunning]=useState(false);
 const [stages,setStages]=useState([]),[historyFields,setHistoryFields]=useState(emptyPtsHistoryControls);
 const job=useRef(null),generation=useRef(0),rowRefs=useRef(new Map());
 const [inventory,setInventory]=useState(null),[locatedRow,setLocatedRow]=useState(null);
 useEffect(()=>()=>job.current?.abort(),[]);
 useEffect(()=>{generation.current++;job.current?.abort();setRunning(false);setPreview(null);setResult(null);setInventory(null);setLocatedRow(null);setReview({});},[revision,axis,nodes,archive]);
 const invalidate=()=>{generation.current++;job.current?.abort();setRunning(false);setPreview(null);setResult(null);setInventory(null);setLocatedRow(null);};
 const change=(key,value)=>{invalidate();setInputs(s=>({...s,[key]:value}));};
 const setRow=(row,key,value)=>{invalidate();setReview(s=>({...s,[rowKey(row)]:{...s[rowKey(row)],[key]:value}}));};
 function request(){
  const typed=readPtsStageFields(stages,Object.keys(nodes),inputs.path);
  const controls=inputs.path==='ADAPTIVE_HISTORY'?readPtsHistoryControlFields(historyFields):null;
  const issues=[...typed.issues,...(controls?.issues??[])];if(issues.length)throw Error(issues.join(' '));
  return {path:inputs.path,modulusMPa:number(inputs.modulusMPa),poisson:number(inputs.poisson),gravity:inputs.gravity,
   pressure:{internalMPa:number(inputs.internalMPa),externalMPa:number(inputs.externalMPa),axialBasis:inputs.axialBasis},
   reviews:rows.map(r=>{const d=reviews[rowKey(r)]??{};return {nodeId:r.nodeId,rowId:r.rowId,negativeFree:d.negativeFree===true,positiveFree:d.positiveFree===true,frictionModel:r.frictionCoefficient===0?'NONE':d.frictionModel??'',tangentialStiffnessNPerMm:d.frictionModel==='FINITE'?number(d.kt??''):null};}),
   stages:typed.stages,...(controls?{historyControls:controls.controls}:{})};
 }
 function check(){
  setInventory(null);setLocatedRow(null);
  try{const p=previewPtsCalcContactDiagnostic(useAnalysisStore.getState(),request());setPreview(p);setResult(null);}
  catch(e){setPreview({status:'NOT_QUALIFIED',diagnostics:[{message:e.message}]});setResult(null);}
 }
 async function run(){
  let options;try{options=request();}catch{return;}
  const control=new AbortController();job.current?.abort();job.current=control;setRunning(true);setResult(null);setInventory(null);setLocatedRow(null);
  const r=await runPtsCalcContactDiagnostic({readState:()=>useAnalysisStore.getState(),options,signal:control.signal});
  if(job.current!==control||control.signal.aborted)return;
  let projected;
  try{projected=projectPtsContactIssueInventory(r,await captureCurrentPtsContactBinding(()=>useAnalysisStore.getState(),options));}
  catch(e){projected={status:'STALE',reason:'Current diagnostic input could not be verified.',rows:[],stages:[],issues:[]};}
  if(job.current!==control||control.signal.aborted)return;
  job.current=null;setRunning(false);setInventory(projected);
  // No stale or malformed receipt may reach the pre-existing result views.
  setResult(['CALCULATED','PARTIAL'].includes(projected.status)?r:{status:projected.status,diagnostics:r.diagnostics});
 }
 async function locate(link){
  const g=generation.current;
  try{
   const current=await captureCurrentPtsContactBinding(()=>useAnalysisStore.getState(),request());
   if(g!==generation.current)return;
   if(!isCurrentPtsContactLink(link,current)){invalidate();return;}
   const key=rowKey(link),el=rowRefs.current.get(key);
   if(el){setLocatedRow({key,faceId:link.faceId});el.scrollIntoView({block:'nearest'});el.focus({preventScroll:true});}
  }catch{if(g===generation.current)invalidate();}

 }
 const field=(key,label,type='number')=><label key={key} className="grid gap-0.5">{label}<input className="ws-input" data-testid={'pts-contact-'+key} type={type} step="any" value={inputs[key]} onChange={e=>change(key,e.target.value)}/></label>;
 const select=(key,label,choices)=><label className="grid gap-0.5">{label}<select className="ws-select" data-testid={'pts-contact-'+key} value={inputs[key]} onChange={e=>change(key,e.target.value)}><option value="">Choose explicitly</option>{choices.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>;
 return <div data-testid="pts-contact-diagnostic" className="space-y-3 text-xs">
  <PtsIndustrialRackReferencePanel/>
  <PtsCompoundContactReferencePanel/>
  <PtsReviewedSourceFrictionPanel/>
  <p className="text-amber-300 font-semibold">Isolated PTS contact diagnostic only. Native Calc HOLD, methods, reports and engineering release are unchanged.</p>
  <p>Source-independent full authored straight-pipe model, reviewed v2 support rows. {axis} up. Imported sources, unsupported component and spring laws are refused. Bound: 1000 nodes, 2000 straight pipes, 128 faces.</p>
  <div className="grid grid-cols-2 gap-2">
   {select('path','Diagnostic path',[['INDEPENDENT','One independent equilibrium'],['HISTORY','Explicit quasi-static history'],['ADAPTIVE_HISTORY','Adaptive thermal history']])}
   {select('gravity','Gravity',[['ZERO','Explicit zero acceleration'],['PROJECT_GRAVITY','Project vertical gravity']])}
   {field('modulusMPa','Elastic modulus (MPa)')}{field('poisson','Poisson ratio')}
   {field('internalMPa','Internal pressure (MPa)')}{field('externalMPa','External pressure (MPa)')}
   {select('axialBasis','Pressure axial basis',[['UNSPECIFIED','Unspecified (explicit zero pressures only)'],['OPEN_END','Open end'],['CLOSED_END_EXTENSION','Closed-end extension'],['MEMBRANE_ONLY','Membrane only'],['AXIAL_INCLUDED_IN_FRAME','Axial included in frame']])}
  </div>
  <div className="space-y-2">
   <h3 className="font-semibold">Reviewed signed support faces</h3>
   {!rows.length&&<p>No authored-v2 contact rows. Create and review them in Sketcher.</p>}
   {rows.map(r=>{const d=reviews[rowKey(r)]??{};return <section key={rowKey(r)} className="border border-slate-600 p-1.5 rounded space-y-1" data-testid="pts-contact-row" tabIndex={-1} ref={el=>{if(el)rowRefs.current.set(rowKey(r),el);else rowRefs.current.delete(rowKey(r));}} data-contact-located={locatedRow?.key===rowKey(r)?'true':'false'}>
    <strong>{r.tag} · {r.nodeId} · {r.rowId} {r.kind} {r.axis}</strong>
    {locatedRow?.key===rowKey(r)&&<div data-testid="pts-contact-located-face">Located reviewed face: {JSON.parse(locatedRow.faceId)[2]} {r.axis} · read-only link</div>}
    <div>Negative gap: {r.negativeGap_mm??'not declared'} · Positive gap: {r.positiveGap_mm??'not declared'} mm · μ {r.frictionCoefficient??'unknown'}</div>
    {r.negativeGap_mm===null&&<label className="block"><input type="checkbox" checked={d.negativeFree===true} onChange={e=>setRow(r,'negativeFree',e.target.checked)}/> Confirm negative side is free</label>}
    {r.positiveGap_mm===null&&<label className="block"><input type="checkbox" data-testid="pts-contact-positive-free" checked={d.positiveFree===true} onChange={e=>setRow(r,'positiveFree',e.target.checked)}/> Confirm positive side is free</label>}
    {r.frictionCoefficient===0?<div>Explicit μ=0 · no friction</div>:<label>Friction stiffness <select className="ws-select" value={d.frictionModel??''} onChange={e=>setRow(r,'frictionModel',e.target.value)}>
    <option value="">Choose explicitly</option><option value="IDEAL">Ideal stick / slip</option><option value="FINITE">Finite tangential stiffness</option></select></label>}
    {d.frictionModel==='FINITE'&&<label className="block">Tangential stiffness N/mm <input className="ws-input w-28" type="number" step="any" min="0" value={d.kt??''} onChange={e=>setRow(r,'kt',e.target.value)}/></label>}
   </section>;})}
  </div>
  <PtsHistoryStageEditor path={inputs.path} stages={stages} nodeIds={Object.keys(nodes)} onStages={v=>{invalidate();setStages(v);}} historyFields={historyFields} onHistoryFields={v=>{invalidate();setHistoryFields(v);}}/>
  <div className="flex flex-wrap gap-1"><button type="button" className="ws-btn ws-btn-sm" data-testid="pts-contact-preview" disabled={running} onClick={check}>Preview diagnostic inputs</button>
  <button type="button" data-testid="pts-contact-run" className="ws-btn ws-btn-sm ws-btn-primary" disabled={running||preview?.status!=='READY'} onClick={run}>{running?'Running…':'Run separate diagnostic'}</button>
  {running&&<button type="button" className="ws-btn ws-btn-sm" data-testid="pts-contact-cancel" onClick={invalidate}>Cancel</button>}</div>
  {preview&&<section className="border border-slate-600 p-2" role="status">
   <strong>Input: {preview.status}</strong>
   {preview.status==='READY'?<><p>Snapshot {preview.snapshot.receipt.fingerprint} · {preview.historyPlan?.request.input.steps.length??preview.steps.length} stage(s), {preview.faceMap.length} contact face(s). Diagnostic only.</p>
    {preview.historyPlan&&<div className="space-y-1" data-testid="pts-history-preview">
     <p>Operating increments: {preview.historyPlan.controls.operatingIncrements??'AUTO'} · warm predictor {preview.historyPlan.controls.warmStart?'yes':'no'} · sustained ramp {preview.historyPlan.controls.rampSustained?'yes':'no'}</p>
     {preview.historyPlan.checkpoints.map(c=><div key={c.id}>{c.id} · target M {c.mechanicalFactor} / T {c.thermalFactor}</div>)}
    </div>}
    <ul>{preview.faceMap.map(f=><li key={f.id}>{f.nodeId} · {f.rowId} {f.side} · inward normal {f.normalSign>0?'+':'−'}{f.axis} · gap {f.gapMm} mm · μ {f.frictionCoefficient}</li>)}</ul></>:preview.diagnostics?.map((d,i)=><p key={i} className="text-amber-300">{d.message}</p>)}
  </section>}
  {result&&<section role="status" className="border border-slate-600 p-2 space-y-1" data-testid="pts-contact-result">
   <strong>Isolated diagnostic: {result.status}</strong><p>Not engineering-qualified. No native results published.</p>
   {inventory&&<ContactIssueInventory inventory={inventory} onLink={locate}/>}
   {result.result?.history&&<div data-testid="pts-history-receipt" className="space-y-1">
    <p>History: {result.result.history.status} · last verified accepted {result.result.history.lastVerifiedAcceptedStep??'none'} · last numerical acceptance {result.result.history.lastAcceptedStep??'none'}</p>
    <p>Verified accepted cumulative work {qtext(inventory?.stages.findLast(s=>s.accepted&&s.totalDissipation?.value!==null)?.totalDissipation)}. Rejected trials are not physical states.</p>
    <h4 className="font-semibold">Exact requested checkpoints</h4>
    {result.result.history.checkpoints.map(c=><div key={c.id} data-testid="pts-history-checkpoint">{c.id} · mechanical {c.mechanicalFactor} · thermal {c.thermalFactor} · {c.status} {c.reason??''}</div>)}
    <label>Inspect exact signed checkpoint node <select className="ws-select" data-testid="pts-history-result-node" value={resultNode} onChange={e=>setResultNode(e.target.value)}><option value="">Choose node</option>{Object.keys(nodes).map(id=><option key={id} value={id}>{id}</option>)}</select></label>
    {Object.entries(result.result.history.checkpointFrames).map(([id,frame])=>{const n=frame.results?.nodeResults?.[resultNode];return <details key={id}><summary>{id} verified exact checkpoint</summary>{n&&<div>{resultNode} support-on-pipe F [N] {n.reaction.slice(0,3).map(format).join(', ')} · M [Nmm] {n.reaction.slice(3).map(format).join(', ')} · displacement [mm] {n.displacement.slice(0,3).map(format).join(', ')} · rotation [rad] {n.displacement.slice(3).map(format).join(', ')}</div>}</details>;})}
    <h4 className="font-semibold">Accepted and rejected trial evidence</h4>
    {result.result.history.trials.map((t,i)=><details key={i} data-testid={t.accepted?'pts-history-accepted':'pts-history-rejected'}><summary>{t.id} · {t.accepted?'accepted':'rejected'} · M {format(t.mechanicalFactor)} / T {format(t.thermalFactor)} · from {t.referenceStep??'initial'} · {t.iterations??'—'} iterations</summary>

     {t.numericalTrials.map((q,j)=><div key={j}>{q.warm?'warm':'cold'} predictor · {q.iterations} iterations · {q.converged?'converged':'rejected'}</div>)}</details>)}
    {result.result.history.issues.map((q,i)=><p key={i}>{q}</p>)}
   </div>}
   {result.result&&!result.result.history&&<><p>Last accepted stage: {result.result.lastAcceptedStage??'none'} · target {result.result.targetReached?'reached':'withheld'}</p>
   <label>Inspect signed nodal results <select className="ws-select" data-testid="pts-contact-result-node" value={resultNode} onChange={e=>setResultNode(e.target.value)}><option value="">Choose node</option>{Object.keys(result.result.stages[0]?.nodeResults??{}).map(id=><option key={id} value={id}>{id}</option>)}</select></label>
   {result.result.stages.map(s=><details key={s.id}><summary>{s.id} accepted · free residual {format(s.freeResidualMax)} N · work {format(s.totalDissipationNmm)} Nmm</summary>
    {resultNode&&s.nodeResults[resultNode]&&<div data-testid="pts-contact-node-result">{resultNode}: support-on-pipe reaction F [N] [{s.nodeResults[resultNode].reaction.slice(0,3).map(format).join(', ')}], M [Nmm] [{s.nodeResults[resultNode].reaction.slice(3).map(format).join(', ')}]; displacement [mm] [{s.nodeResults[resultNode].displacement.slice(0,3).map(format).join(', ')}], rotation [rad] [{s.nodeResults[resultNode].displacement.slice(3).map(format).join(', ')}]</div>}
    </details>)}</>}
   {result.diagnostics?.map((d,i)=><p key={i}>{d.message}</p>)}
  </section>}
 </div>;
}
