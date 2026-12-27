import React,{useEffect,useRef,useState} from 'react';
import {useAnalysisStore} from './AnalysisStore.js';
import {useAppStore} from '../store/appStore.js';
import {preparePtsNativeProjectCases,runPtsNativeProjectCases} from './run/ptsNativeProjectCases.js';
const fmt=v=>Number.isFinite(v)?v.toFixed(6):'UNKNOWN';
export function PtsNativeProjectCasesPanel(){
 const rev=useAnalysisStore(s=>s.analysisRevision),archive=useAnalysisStore(s=>s.archivedSourceSketch),eng=useAppStore(s=>s.engineeringDefaults),stale=useAnalysisStore(s=>s.sketcherOutOfDate);
 const [confirmed,setConfirmed]=useState(false),[preview,setPreview]=useState(null),[result,setResult]=useState(null),[busy,setBusy]=useState(false),job=useRef(null);
 const clear=()=>{job.current?.abort();job.current=null;setPreview(null);setResult(null);setBusy(false);};
 useEffect(()=>{clear();return()=>job.current?.abort();},[rev,archive,eng,stale]);
 const opts=()=>({confirmed}),settings=()=>useAppStore.getState().getResolvedEngineeringSettings();
 async function execute(){const c=new AbortController();job.current?.abort();job.current=c;setBusy(true);setResult(null);const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,readEngineeringSettings:settings,options:opts(),signal:c.signal});if(job.current===c&&!c.signal.aborted){setResult(r);setBusy(false);job.current=null;}}
 return <section data-testid="native-pts-project-cases" className="p-2 grid gap-2 text-xs">
  <strong>Native PCD comparison · original Sample Loop project</strong>
  <p>Original source known-load comparison, not a complete engineering calculation. Three dry masses and insulation are unknown, and pressure is membrane-only. Exact original geometry, temperature and restraints; SUS/OPE1/HYD. Ordinary Run and all engineering release remain HOLD.</p>
  <label><input type="checkbox" checked={confirmed} onChange={e=>{clear();setConfirmed(e.target.checked);}}/> Confirm partial known-load comparison only</label>
  <button className="ws-btn" onClick={()=>{setResult(null);setPreview(preparePtsNativeProjectCases(useAnalysisStore.getState(),opts(),settings()));}}>Review original project cases</button>
  {preview&&<p role="status" data-testid="native-project-preview">{preview.status} · {preview.message??'6 original nodes · 5 members · 3 unknown dry masses'}</p>}
  <button className="ws-btn" disabled={preview?.status!=='READY'||busy} onClick={execute}>Run native project comparison</button>{busy&&<button onClick={clear}>Cancel</button>}
  {result&&<section data-testid="native-project-result"><strong>{result.status} · NOT ENGINEERING QUALIFIED</strong><p>{result.message}</p>{result.result&&<>
   <p>Original source SHA-256: {result.receipt.sourceSha256}</p>
   {result.result.cases.map(c=><article key={c.id} data-testid={'native-project-case-'+c.id}><h4>{c.id} · {c.status} · known mass {fmt(c.knownMassKg)} kg</h4>
    <table><thead><tr><th>Member</th><th>Known dry kg</th><th>Fluid kg</th><th>Insulation</th></tr></thead><tbody>{c.members.map(m=><tr key={m.id}><td>{m.id}</td><td>{fmt(m.knownDryKg)}</td><td>{fmt(m.fluidKg)}</td><td>{m.insulationKnown?'Known':'UNKNOWN'}</td></tr>)}</tbody></table>
    {Object.entries(c.nodes).map(([id,n])=><p key={id}>{id} movement [mm, rad]: {n.displacement.map(fmt).join(' / ')} · reaction [N, Nmm]: {n.reaction.map(fmt).join(' / ')}</p>)}
   </article>)}
  </>}</section>}
 </section>;
}
