import React,{useEffect,useRef,useState} from 'react';
import {useAnalysisStore} from '../AnalysisStore.js';
import {runInWorker,isCancelled} from '../run/runInWorker.js';
import {downloadTextFile} from '../../core/pcfx/pcfxFileUtils.js';
import {coldInputText,selectColdInput,changedColdInput,digestText,ENGINE_SHA,POSITIVE_CLEARANCE_FRICTION_WARNING} from './adapter.js';
import SignedBenchmarkPanel from './SignedBenchmarkPanel.jsx';
import CyclicBilinearPanel from './CyclicBilinearPanel.jsx';
import {EVENT_SCHEDULE_DEFAULTS,eventScheduleOptions} from './eventSchedule.js';
import {canonicalPriorEvidenceJson} from '../../vendors/cfdei-rust-v13/pipeStressPriorEvidence.js';
const num=x=>Number.isFinite(x)?Number(x).toPrecision(7):'—';
const vector=v=>v.map(num).join(' / ');
const FILES=[['cii','Original CII bytes'],['evidence','Canonical reviewed input JSON'],['priorReceipt','Original solver result receipt JSON'],['peerReceipt','Matching peer result receipt JSON']];
const readJson=async f=>JSON.parse(await f.text());
const CHUNK=50;
function RowsTable({title,headers,rows,cells,onLocate,canLocate=()=>true}){
 const [page,setPage]=useState(0);
 return <section className="py-2">
   <h4 className="font-bold text-sm">{title} ({rows.length})</h4>
   <div className="overflow-auto border border-slate-600 rounded"><table className="text-xs w-full">
     <thead><tr>{headers.map(h=><th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
     <tbody>{rows.slice(page*CHUNK,(page+1)*CHUNK).map((r,i)=><tr key={r.id??i} className="border-t border-slate-700">
       {cells(r).map((v,j)=><td key={j} className="px-2 py-1">{j===0&&onLocate&&canLocate(r)?<button className="underline" onClick={()=>onLocate(r)}>{v}</button>:v}</td>)}</tr>)}</tbody>
   </table></div>
   {rows.length>CHUNK&&<div className="flex items-center gap-2 py-1"><button disabled={!page} className="ws-btn ws-btn-sm" onClick={()=>setPage(p=>p-1)}>Previous</button><span>{page*CHUNK+1}–{Math.min((page+1)*CHUNK,rows.length)}</span><button disabled={(page+1)*CHUNK>=rows.length} className="ws-btn ws-btn-sm" onClick={()=>setPage(p=>p+1)}>Next</button></div>}
 </section>;
}

export default function ColdReferencePanel({engine,onLocate,onOpenErrorCheck}){
 const [origin,setOrigin]=useState('LIVE_MODEL'),[formula,setFormula]=useState('W'),[poisson,setPoisson]=useState(()=>String(useAnalysisStore.getState().loadCases?.poisson??'')),[reviewText,setReviewText]=useState('');
 const [scheduleMode,setScheduleMode]=useState('EXISTING'),[fractionTolerance,setFractionTolerance]=useState(String(EVENT_SCHEDULE_DEFAULTS.fractionTolerance)),[maxProbeCalls,setMaxProbeCalls]=useState(String(EVENT_SCHEDULE_DEFAULTS.maxProbeCalls));
 const [files,setFiles]=useState({}),[independentAuto,setIndependentAuto]=useState(false),[preview,setPreview]=useState(null),[confirmed,setConfirmed]=useState(false),[result,setResult]=useState(null),[status,setStatus]=useState('IDLE'),[error,setError]=useState('');
 const ticket=useRef(0),abort=useRef(null),reviewed=useRef(null);
 const invalidate=(message='')=>{ticket.current++;abort.current?.abort();abort.current=null;reviewed.current=null;setPreview(null);setConfirmed(false);setResult(null);setStatus('IDLE');setError(message);};
 useEffect(()=>()=>{ticket.current++;abort.current?.abort();},[]);
 useEffect(()=>{invalidate();},[engine]);
 // Exact live input, not a model revision counter or view state. Archive is explicitly independent.
 useEffect(()=>useAnalysisStore.subscribe((state,previous)=>{
   const r=reviewed.current;
   if(!r||r.origin!=='LIVE_MODEL')return;
   if(changedColdInput(state,previous)&&coldInputText(state)!==r.liveText)invalidate('Live engineering inputs changed. Review the new input before running again.');
 }),[]);
 const setField=(fn,value)=>{invalidate();fn(value);};
 const previewReference=async()=>{
  invalidate();const seq=++ticket.current;setStatus('REVIEWING');
  try{
    let input,liveText=null;
    if(origin==='LIVE_MODEL'){
      const snapshot=selectColdInput(useAnalysisStore.getState());liveText=coldInputText(snapshot);
      input={origin,snapshot,review:{formula,poisson:poisson.trim()===''?null:Number(poisson),evidenceRef:reviewText},engine};
      if(scheduleMode==='EVENT_ALIGNED'){
       input.scheduleMode=scheduleMode;input.scheduleOptions=eventScheduleOptions({fractionTolerance,maxProbeCalls});
       input.acceptedScheduleSha256=await digestText(canonicalPriorEvidenceJson({mode:scheduleMode,...input.scheduleOptions}));
      }
    }else{
      if(FILES.some(([id])=>!files[id]))throw Error('Choose all four original files for an archived replay.');
      input={origin,sourceBytes:await files.cii.arrayBuffer(),evidence:await readJson(files.evidence),priorReceipt:await readJson(files.priorReceipt),peerReceipt:await readJson(files.peerReceipt),independentAuto,engine};
    }
    const {prepareReference}=await import('./runColdReference.js');
    const p=await prepareReference(input);
    if(seq!==ticket.current)return;
    if(origin==='LIVE_MODEL'&&liveText!==coldInputText(useAnalysisStore.getState()))throw Error('Live engineering input changed during review.');
    if(p.status!=='READY'){setPreview(p);setStatus('HOLD');return;}
    const sha=await digestText(canonicalPriorEvidenceJson(p.spec));
    if(seq!==ticket.current)return;
    input.acceptedSpecSha256=sha;reviewed.current={input,origin,liveText};
    setPreview({...p,specSha256:sha,...(input.acceptedScheduleSha256?{eventScheduleOptions:input.scheduleOptions,scheduleConfigSha256:input.acceptedScheduleSha256}:{})});setStatus('READY');
  }catch(e){if(seq===ticket.current){setError(e.message);setStatus('HOLD');}}
 };
 const solve=async()=>{
   const evidence=reviewed.current;if(!confirmed||!evidence||status!=='READY')return;
   if(evidence.origin==='LIVE_MODEL'&&coldInputText(useAnalysisStore.getState())!==evidence.liveText){invalidate('Stale live engineering inputs. Review again.');return;}
   const seq=++ticket.current;abort.current?.abort();const c=new AbortController();abort.current=c;setStatus('RUNNING');setResult(null);setError('');
   try{
     const r=await runInWorker('rust-v13-cold-reference',evidence.input,{signal:c.signal});
     if(seq!==ticket.current||c.signal.aborted)return;
     if(evidence.origin==='LIVE_MODEL'&&coldInputText(useAnalysisStore.getState())!==evidence.liveText){invalidate('Stale run withheld.');return;}
     if(r.status!=='REFERENCE_CALCULATED'){setPreview(r);setStatus('HOLD');return;}
     setResult(r);setStatus('REFERENCE_CALCULATED');
   }catch(e){if(seq===ticket.current){setError(isCancelled(e)?'Calculation cancelled. No result published.':e.message);setStatus(isCancelled(e)?'READY':'HOLD');}}finally{if(seq===ticket.current)abort.current=null;}
 };
 const downloadCurrent=(kind)=>{
   const r=reviewed.current;
   if(r?.origin==='LIVE_MODEL'&&coldInputText(useAnalysisStore.getState())!==r.liveText){invalidate('Input changed after the accepted run; stale reference download withheld.');return;}
   if(!result)return;
   if(kind==='receipt')downloadTextFile('sa-rust-cold-reference.json',JSON.stringify(result.receipt,null,2)+'\n','application/json');
   else downloadTextFile('sa-rust-signed-results.json',JSON.stringify({inputSha256:result.inputSha256,wasmSha256:result.wasmSha256,projected:result.projected,comparison:result.comparison,...(result.scheduleReceipt?{reviewedInputSha256:result.reviewedInputSha256,scheduleReceipt:result.scheduleReceipt}:{}),...(result.warnings.includes(POSITIVE_CLEARANCE_FRICTION_WARNING)?{warnings:[POSITIVE_CLEARANCE_FRICTION_WARNING]}:{})},null,2)+'\n','application/json');
 };
 const p=result?.projected;
 const live=origin==='LIVE_MODEL';
 return <div className="space-y-3 text-xs" data-testid="sa-rust-cold-panel">
  <p className="text-amber-300 font-semibold">Cold mechanical reference only. Engineering release HOLD. No full OPE, pressure, thermal, modal, B31.3 allowable or code PASS is evaluated. Existing canvas results remain the legacy calculation.</p>
  <p>Frozen Rust V1.3, local WASM SHA-256 <code title={ENGINE_SHA}>{ENGINE_SHA.slice(0,16)}…</code>. No automatic fallback.</p>
  <label className="flex items-center gap-2">Input basis <select className="ws-select" data-testid="sa-rust-origin" value={origin} onChange={e=>setField(setOrigin,e.target.value)}><option value="LIVE_MODEL">Active 3D Calc model (review required)</option><option value="ARCHIVED_PRIOR_REFERENCE">Archived exact prior CII benchmark (separate evidence)</option></select></label>
  {live?<div className="space-y-2">
    <label className="flex gap-2 items-center">Cold formula <select data-testid="sa-rust-formula" className="ws-select" value={formula} onChange={e=>setField(setFormula,e.target.value)}><option value="W">W • weight only</option><option value="W+H">W+H • weight and reviewed hanger preload</option></select></label>
    <label className="flex gap-2 items-center">Reviewed Poisson ratio <input className="ws-input" data-testid="sa-rust-poisson" type="number" min="0" max=".499999" step=".01" value={poisson} onChange={e=>setField(setPoisson,e.target.value)}/></label>
    <label className="block">Source / material review reference <input data-testid="sa-rust-evidence-ref" className="ws-input w-full" value={reviewText} onChange={e=>setField(setReviewText,e.target.value)} placeholder="Record reviewed material basis and cold case authority"/></label>
    <label className="flex gap-2 items-center">Load increments <select data-testid="sa-rust-schedule-mode" className="ws-select" value={scheduleMode} onChange={e=>setField(setScheduleMode,e.target.value)}><option value="EXISTING">Existing native automatic schedule (default)</option><option value="EVENT_ALIGNED">Optional observed contact-event alignment</option></select></label>
    {scheduleMode==='EVENT_ALIGNED'&&<div className="space-y-2">
     <label>Load fraction tolerance <input className="ws-input" type="number" min="0.0000000001" max=".01" step="any" data-testid="sa-rust-fraction-tolerance" value={fractionTolerance} onChange={e=>setField(setFractionTolerance,e.target.value)}/></label>
     <label className="ml-2">Maximum probe calls <input className="ws-input" type="number" min="1" max="512" step="1" data-testid="sa-rust-max-probes" value={maxProbeCalls} onChange={e=>setField(setMaxProbeCalls,e.target.value)}/></label>
     <p>Probes and replays actual native accepted load fractions; observed contact state changes only. The final schedule is recorded separately. Limits or unsuccessful refinement retain the last accepted native path with a warning.</p>
    </div>}
    <p>Uses explicit model dimensions, masses, restraints and the current cold E; pressure, thermal, occasional and imposed movement are not part of the named cold run. Ineligible laws are held.</p>
   </div>:<div className="space-y-2">
    <p>Independent archived canonical input. It does not calculate, rewrite or certify the currently displayed UXML model. Original source and both prior result receipts must verify exactly.</p>
    {FILES.map(([id,label])=><label className="block" key={id}>{label}<input className="block" type="file" data-testid={'sa-rust-file-'+id} accept={id==='cii'?'.cii,.CII':'.json,application/json'} onChange={e=>{invalidate();setFiles(f=>({...f,[id]:e.target.files?.[0]}));}}/></label>)}
    <label className="flex gap-2"><input type="checkbox" data-testid="sa-rust-independent-auto" checked={independentAuto} onChange={e=>setField(setIndependentAuto,e.target.checked)}/>Independent Rust Auto (do not enforce prior accepted fractions; retain their verified receipt)</label>
   </div>}
  <div className="flex gap-2 items-center flex-wrap">
   <button type="button" className="ws-btn ws-btn-sm" data-testid="sa-rust-preview" onClick={previewReference} disabled={status==='RUNNING'||status==='REVIEWING'}>Review canonical reference</button>
   {live&&<button type="button" className="ws-btn ws-btn-sm" onClick={onOpenErrorCheck}>Open Error Check / Fix</button>}
   {status==='RUNNING'&&<button type="button" className="ws-btn ws-btn-sm" data-testid="sa-rust-cancel" onClick={()=>abort.current?.abort()}>Cancel</button>}
   <strong role="status" data-testid="sa-rust-status">{status}</strong>
  </div>
  {error&&<p role="alert" className="text-red-300">{error}</p>}
  {preview?.issues?.length>0&&<ul className="space-y-1">{preview.issues.map((i,k)=><li key={k} className="text-red-300"><b>{i.id||'Model'} · {i.field}</b> {i.message} {i.id&&live&&<button className="underline" onClick={()=>onLocate(i)}>Locate</button>}</li>)}</ul>}
  {preview?.status==='READY'&&<div className="border border-slate-600 rounded p-2 space-y-2" data-testid="sa-rust-review-summary">
    <p>{preview.spec.referenceCase.formula} · {preview.mapping.origin} · {preview.spec.nodesM.length} solver nodes, {preview.spec.elements.length} elastic members, {preview.spec.rigidBodies?.length??0} rigid bodies, {preview.spec.supports.filter(s=>!(s.kind==='spring_hanger'&&s.springRateNm===0)).length} restraint laws, {preview.spec.supports.filter(s=>s.kind==='spring_hanger'&&s.springRateNm===0).length} zero-rate H loads · mass {num(preview.massKg)} kg.</p>
    <p>Canonical input SHA-256: <code className="break-all">{preview.specSha256}</code></p>
    <details className="border border-slate-600 rounded p-2"><summary className="cursor-pointer">Inspect exact reviewed engineering input</summary>
      <button className="ws-btn ws-btn-sm my-1" onClick={()=>downloadTextFile('sa-rust-reviewed-input.json',JSON.stringify({canonicalInputSha256:preview.specSha256,spec:preview.spec,...(preview.scheduleConfigSha256?{eventScheduleOptions:preview.eventScheduleOptions,scheduleConfigSha256:preview.scheduleConfigSha256}:{})},null,2)+'\n','application/json')}>Export exact input for independent review</button>
      <RowsTable title="Reviewed elastic members" headers={['Member/child','Physical OD / wall mm','E MPa / nu','Metal / fluid kg/m³','Insulation kg/m']} rows={preview.spec.elements} cells={e=>[e.id,num(e.outerDiameterMm)+' / '+num(e.wallThicknessMm),num(preview.spec.mechanicalReferenceMaterialByElement[e.id].youngsModulusPa/1e6)+' / '+num(preview.spec.mechanicalReferenceMaterialByElement[e.id].poissonsRatio),num(preview.spec.mechanicalReferenceMaterialByElement[e.id].metalDensityKgM3)+' / '+num(e.fluidDensityKgM3),num(e.insulationMassKgM??0)]}/>
      <RowsTable title="Reviewed restraint and H load laws" headers={['Support','Node','Law','Exact settings (SI)']} rows={preview.spec.supports.map((s,i)=>({...s,id:preview.mapping.supportIds[i]}))} cells={s=>[s.id,preview.mapping.nodeIds[s.nodeIndex],s.kind,JSON.stringify(Object.fromEntries(Object.entries(s).filter(([k])=>!['id','kind','nodeIndex'].includes(k))))]}/>
      {!!preview.spec.rigidBodies?.length&&<RowsTable title="Reviewed rigid bodies" headers={['Rigid member','Mass kg','COG solver XYZ m']} rows={preview.spec.rigidBodies} cells={r=>[r.id,num(r.massKg),vector(r.cogM)]}/>}
    </details>
    {preview.eventScheduleOptions&&<p>Reviewed event alignment policy: tolerance {preview.eventScheduleOptions.fractionTolerance} · at most {preview.eventScheduleOptions.maxProbeCalls} probe calls. Policy SHA-256 <code className="break-all">{preview.scheduleConfigSha256}</code>. Final accepted native schedule is generated by the worker and exported with the signed result.</p>}
    {preview.schedule&&<p>Verified paired prior schedule: {preview.schedule.fractions.length} accepted increments; {independentAuto?'independent Auto selected':'replay exact fractions'}.</p>}
    <ul className="list-disc pl-5">{preview.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>
    <label className="flex gap-2"><input type="checkbox" data-testid="sa-rust-accept" checked={confirmed} disabled={status==='RUNNING'} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed the exact input{preview.eventScheduleOptions?' and event alignment policy':''} and accept this mechanical-only reference. No engineering qualification is implied.</label>
    <button className="ws-btn ws-btn-sm ws-btn-primary" data-testid="sa-rust-solve" disabled={!confirmed||status!=='READY'} onClick={solve}>{engine==='COMPARE_BOTH'?'Run Rust and existing comparison':'Run Rust High Precision'}</button>
   </div>}
  {preview?.status==='READY'&&live&&<CyclicBilinearPanel key={preview.specSha256} prepared={preview} confirmed={confirmed}/>}
  {p&&<section className="space-y-2" data-testid="sa-rust-results">
    <div className="flex items-center gap-2 flex-wrap"><h3 className="font-semibold">Accepted signed cold reference: {p.caseFormula}</h3><span className="text-amber-300">Code assessment NOT EVALUATED</span></div>
    <p>{p.accepted} accepted increments · {p.rejected} rejected · relative force {num(p.equilibrium.forceRelative)} · relative moment {num(p.equilibrium.momentRelative)} · {num(p.massKg)} kg</p>
    {result.scheduleReceipt&&<section className="border border-slate-600 rounded p-2" data-testid="sa-rust-event-schedule-result">
     <h4 className="font-semibold">Event aligned load path · {result.scheduleReceipt.status}</h4>
     <p>{result.scheduleReceipt.originalAcceptedFractions.length} original increments · {result.scheduleReceipt.acceptedFractions.length} final increments · {result.scheduleReceipt.events.length} observed event brackets · {result.scheduleReceipt.probes} native probes.</p>
     {result.scheduleReceipt.audit&&<p>Interior replay: {result.scheduleReceipt.audit.status} · {result.scheduleReceipt.audit.insertedFractions.length} extra samples · {result.scheduleReceipt.audit.sameEndpointWitnesses.length} same-endpoint mode witnesses.</p>}
     {result.scheduleReceipt.physicalSeats&&<p>Verified geometric seats: {result.scheduleReceipt.physicalSeats.length} · observed-mode-only closures: {result.scheduleReceipt.unverifiedSeats?.length??0}.</p>}
     <p>{result.scheduleReceipt.scope}</p>
     <details><summary>Exact accepted fractions and event brackets</summary><p className="break-all">{result.scheduleReceipt.acceptedFractions.join(', ')}</p>{result.scheduleReceipt.events.map((e,i)=><p key={i}>[{e.fromFraction}, {e.toFraction}] · width {e.bracketWidth} · {e.observed.map(o=>o.supportIndex+': '+o.from+' → '+o.to).join('; ')}</p>)}</details>
     <p>Final canonical SHA-256 <code className="break-all">{result.inputSha256}</code></p>
     {result.warnings.filter(w=>w.startsWith('Event')).map(w=><p key={w} className="text-amber-300">{w}</p>)}
    </section>}
    {result.warnings.includes(POSITIVE_CLEARANCE_FRICTION_WARNING)&&<p className="text-amber-300" data-testid="sa-rust-friction-schedule-warning">{POSITIVE_CLEARANCE_FRICTION_WARNING} This result accepted {p.accepted} increments; exact fractions are in the exported contact history.</p>}
    <p>Signed reactions are restraint loads on the pipe. Zero-rate H is shown separately as an applied load (not a restraint reaction); a finite-rate hanger retains its support reaction. Moments in N·m. Nominal stress is diagnostic only.</p>
    <button data-testid="sa-rust-receipt-download" className="ws-btn ws-btn-sm" onClick={()=>downloadCurrent('receipt')}>Export authenticated reference receipt</button>
    <button className="ws-btn ws-btn-sm ml-2" onClick={()=>downloadCurrent('signed')}>Export signed results</button>
    {result.comparison&&<div className="border border-slate-600 rounded p-2"><h4>Existing solver comparison · {result.comparison.status}</h4><p>{result.comparison.message||'Diagnostic only, not proof of equivalent formulation or an engineering pass.'}</p>{result.comparison.matchedNodes!=null&&<p>Matched {result.comparison.matchedNodes}/{result.comparison.expectedNodes} nodes; displacement {num(result.comparison.displacement.peakNormalizedPercent)}%, force {num(result.comparison.force.peakNormalizedPercent)}%, moment {num(result.comparison.moment.peakNormalizedPercent)}%, matched nominal stress {num(result.comparison.nominalStress?.peakNormalizedPercent)}%.</p>}</div>}
    <SignedBenchmarkPanel key={result.receipt.receiptSha256} receipt={result.receipt}/>
    <RowsTable key={'nodes-'+result.inputSha256} title="Signed node displacements and reactions" headers={['Node','Displacement XYZ mm','Rotation XYZ rad','Reaction XYZ N','Moment XYZ Nm','Applied H XYZ N']} rows={p.nodeRows} cells={r=>[r.id,vector(r.displacement_mm),vector(r.rotation_rad),vector(r.reaction_N),vector(r.moment_Nm),vector(r.appliedH_N)]} canLocate={r=>Boolean(useAnalysisStore.getState().nodes[r.id])} onLocate={live?r=>onLocate({kind:'node',id:r.id}):null}/>
    <RowsTable key={'restraints-'+result.inputSha256} title="Signed restraint and applied H loads" headers={['Support','Node','State','Force XYZ N','Moment XYZ Nm','Ownership']} rows={p.supportRows} cells={r=>[r.id,r.nodeId,r.status,vector(r.force_N),vector(r.moment_Nm),r.classification]} canLocate={r=>Boolean(useAnalysisStore.getState().nodes[r.nodeId])} onLocate={live?r=>onLocate({kind:'node',id:r.nodeId}):null}/>
    <RowsTable key={'members-'+result.inputSha256} title="Parent member nominal mechanical stress (not code)" headers={['Member','MPa','Controlling child','Basis']} rows={p.memberRows} cells={r=>[r.id,num(r.nominalStress_MPa),r.controllingChild,r.basis]} canLocate={r=>useAnalysisStore.getState().segments.some(s=>s.id===r.id)} onLocate={live?r=>onLocate({kind:'member',id:r.id}):null}/>
  </section>}
 </div>;
}
