import React,{useEffect,useRef,useState} from 'react';
import {useAnalysisStore} from './AnalysisStore.js';
import {useAppStore} from '../store/appStore.js';
import {preparePtsNativeGuideCases,runPtsNativeGuideCases} from './run/ptsNativeGuideCases.js';
const fmt=v=>Number.isFinite(v)?v.toFixed(6):'—';
export function PtsNativeGuideCasesPanel(){
 const rev=useAnalysisStore(s=>s.analysisRevision),archive=useAnalysisStore(s=>s.archivedSourceSketch),eng=useAppStore(s=>s.engineeringDefaults),sketchStale=useAnalysisStore(s=>s.sketcherOutOfDate);
 const [g,setG]=useState(''),[confirmed,setConfirmed]=useState(false),[preview,setPreview]=useState(null),[result,setResult]=useState(null),[busy,setBusy]=useState(false),job=useRef(null);
 const clear=()=>{job.current?.abort();job.current=null;setPreview(null);setResult(null);setBusy(false);};
 useEffect(()=>{clear();return ()=>job.current?.abort();},[rev,archive,eng,sketchStale]);
 const options=()=>({confirmed,lateralG:g.trim()===''?NaN:Number(g)}),settings=()=>useAppStore.getState().getResolvedEngineeringSettings();
 async function execute(){
  const c=new AbortController();job.current?.abort();job.current=c;setBusy(true);setResult(null);
  const r=await runPtsNativeGuideCases({readState:useAnalysisStore.getState,readEngineeringSettings:settings,options:options(),signal:c.signal});
  if(job.current===c&&!c.signal.aborted){setResult(r);setBusy(false);job.current=null;}
 }
 return <section data-testid="native-source-guide-cases" className="p-2 grid gap-2 text-xs">
  <strong>Native PCD load cases · original source REST_GUIDE</strong>
  <p>Bounded diagnostic only. Reads exact retained Z-up UXML, one rigid anchor, one terminal frictionless REST_GUIDE (three independent faces), straight X-axis A106-B pipe, explicit source mass, 20°C and zero pressure. Native PCD SUS, OPE and opposite lateral accelerations. Ordinary Calc Run, modal, code and other methods remain HOLD. No engineering release.</p>
  <label>Signed lateral acceleration magnitude (g) <input aria-label="Native guide lateral g" className="ws-input" type="number" step="any" min="0" max="1" value={g} onChange={e=>{clear();setG(e.target.value);}}/></label>
  <label><input type="checkbox" checked={confirmed} onChange={e=>{clear();setConfirmed(e.target.checked);}}/> Confirm diagnostic scope and hypothetical ±g cases</label>
  <button className="ws-btn" onClick={()=>{setResult(null);setPreview(preparePtsNativeGuideCases(useAnalysisStore.getState(),options(),settings()));}}>Review native source guide cases</button>
  {preview&&<p role="status" data-testid="native-guide-preview">{preview.status} · {preview.message??preview.tip+' · '+preview.faces.map(f=>f.id+' '+f.gapMm+' mm').join(' / ')}</p>}
  <button className="ws-btn" disabled={preview?.status!=='READY'||busy} onClick={execute}>Run native source guide cases</button>{busy&&<button onClick={clear}>Cancel</button>}
  {result&&<section data-testid="native-guide-result"><strong>{result.status} · SCOPED NATIVE FRAME ONLY</strong><p>{result.message}</p>{result.result&&<>
   <p>Original source SHA-256: {result.receipt.sourceSha256}</p>
   {result.result.cases.map(c=><article key={c.id} data-testid={'native-guide-case-'+c.id}><h4>{c.id} · frame {c.frameStatus} · case {c.caseStatus} (code not assessed)</h4>
    <table><thead><tr><th>Face</th><th>Normal</th><th>Gap mm</th><th>Mode</th><th>Clearance mm</th><th>Normal N</th><th>Signed XYZ N</th></tr></thead><tbody>{c.faces.map(f=><tr key={f.id}><td>{f.id}</td><td>{f.normal.join('/')}</td><td>{fmt(f.gapMm)}</td><td>{f.mode}</td><td>{fmt(f.clearanceMm)}</td><td>{fmt(f.normalReactionN)}</td><td>{f.signedForceN.map(fmt).join(' / ')}</td></tr>)}</tbody></table>
    {Object.entries(c.nodes).map(([id,n])=><p key={id}>{id} movement [mm, rad]: {n.displacement.map(fmt).join(' / ')} · reaction [N, Nmm]: {n.reaction.map(fmt).join(' / ')}</p>)}
   </article>)}
  </>}</section>}
 </section>;
}
