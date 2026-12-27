import React,{useEffect,useRef,useState} from 'react';
import {useAnalysisStore} from './AnalysisStore.js';
import {useAppStore} from '../store/appStore.js';
import {preparePtsNativeProjectCases,runPtsNativeProjectCases} from './run/ptsNativeProjectCases.js';
import {preparePtsWt01NativeCases,runPtsWt01NativeCases} from './run/ptsWt01NativeCases.js';
const fmt=v=>Number.isFinite(v)?v.toFixed(6):'UNKNOWN';
export function PtsNativeProjectCasesPanel(){
 const rev=useAnalysisStore(s=>s.analysisRevision),archive=useAnalysisStore(s=>s.archivedSourceSketch),eng=useAppStore(s=>s.engineeringDefaults),stale=useAnalysisStore(s=>s.sketcherOutOfDate);
 const [wt01,setWt01]=useState(false),[catalogueSnapshot,setCatalogueSnapshot]=useState(false),[reviewedOwnerVariant,setReviewedOwnerVariant]=useState(false),[allDryReviewed,setAllDryReviewed]=useState(false),[completeMock,setCompleteMock]=useState(false),[confirmed,setConfirmed]=useState(false),[preview,setPreview]=useState(null),[result,setResult]=useState(null),[busy,setBusy]=useState(false),job=useRef(null);
 const clear=()=>{job.current?.abort();job.current=null;setPreview(null);setResult(null);setBusy(false);};
 useEffect(()=>{clear();return()=>job.current?.abort();},[rev,archive,eng,stale]);
 const opts=()=>wt01?{confirmed,catalogueSnapshot,reviewedOwnerVariant,allDryReviewed}:{confirmed,completeMock},settings=()=>useAppStore.getState().getResolvedEngineeringSettings();
 async function execute(){const c=new AbortController();job.current?.abort();job.current=c;setBusy(true);setResult(null);const r=await (wt01?runPtsWt01NativeCases:runPtsNativeProjectCases)({readState:useAnalysisStore.getState,readEngineeringSettings:settings,options:opts(),signal:c.signal});if(job.current===c&&!c.signal.aborted){setResult(r);setBusy(false);job.current=null;}}
 return <section data-testid="native-pts-project-cases" className="p-2 grid gap-2 text-xs">
  <strong>Native PCD comparison · original PTS project</strong>
  <p>Exact original geometry, temperatures and restraints; SUS/OPE1/HYD. Original known-load scope preserves unknown dry mass, insulation and membrane-only pressure. Alternatively load the explicitly reviewed hypothetical mock project (42.55 kg/m for all members, zero insulation/external pressure, closed-end extension). Code/design and ordinary Run remain HOLD.</p>
  <label><input type="checkbox" checked={wt01} onChange={e=>{clear();setConfirmed(false);setCompleteMock(false);setCatalogueSnapshot(false);setReviewedOwnerVariant(false);setAllDryReviewed(false);setWt01(e.target.checked);}}/> Use frozen support-reviewed WT01 provisional project (not WT02)</label>
  {wt01&&<label><input type="checkbox" checked={catalogueSnapshot} onChange={e=>{clear();setConfirmed(false);setReviewedOwnerVariant(false);setAllDryReviewed(false);setCatalogueSnapshot(e.target.checked);}}/> Use explicit eight-row source catalogue snapshot (three dry owners and duplicated OLET owner still need review)</label>}
  {wt01&&catalogueSnapshot&&<label><input type="checkbox" checked={reviewedOwnerVariant} onChange={e=>{clear();setConfirmed(false);setAllDryReviewed(false);setReviewedOwnerVariant(e.target.checked);}}/> Use separately frozen reviewed owner project (RF valve and massless numerical OLET radial offset)</label>}
  {wt01&&reviewedOwnerVariant&&<label><input type="checkbox" checked={allDryReviewed} onChange={e=>{clear();setConfirmed(false);setAllDryReviewed(e.target.checked);}}/> Use dimension-matched approximate tee dry weights 28 kg and 16 kg (separate mock)</label>}
  <label><input type="checkbox" disabled={wt01} checked={completeMock} onChange={e=>{clear();setConfirmed(false);setCompleteMock(e.target.checked);}}/> Use explicit complete mock project (not original inputs)</label>
  <label><input type="checkbox" checked={confirmed} onChange={e=>{clear();setConfirmed(e.target.checked);}}/> {completeMock?'Confirm explicit complete mock frame comparison only':'Confirm partial known-load comparison only'}</label>
  <button className="ws-btn" onClick={()=>{setResult(null);setPreview((wt01?preparePtsWt01NativeCases:preparePtsNativeProjectCases)(useAnalysisStore.getState(),opts(),settings()));}}>Review original project cases</button>
  {preview&&<p role="status" data-testid="native-project-preview">{preview.status} · {preview.message??(wt01?(preview.allDry?'40 nodes · 39 members · all dry owner mass declared, fluid/insulation still partial':preview.reviewedOwners?'40 nodes · 39 members · two unresolved tee dry owners':preview.catalogue?'40 nodes · 39 members · three unresolved dry owner rows':'40 nodes · 39 members · nine unresolved dry owner rows'):preview.complete?'6 nodes · 5 members · explicit complete mock mass/pressure':'6 original nodes · 5 members · 3 unknown dry masses')}</p>}
  <button className="ws-btn" disabled={preview?.status!=='READY'||busy} onClick={execute}>Run native project comparison</button>{busy&&<button onClick={clear}>Cancel</button>}
  {result&&<section data-testid="native-project-result"><strong>{result.status} · NOT ENGINEERING QUALIFIED</strong><p>{result.message}</p>{result.result&&<>
   <p>Original source SHA-256: {result.receipt.sourceSha256}</p>{result.receipt.catalogueSha256&&<p>Exact catalogue snapshot SHA-256: {result.receipt.catalogueSha256}</p>}
   {result.result.cases.map(c=><article key={c.id} data-testid={'native-project-case-'+c.id}><h4>{c.id} · frame {c.frameStatus} · case {c.status} · known mass {fmt(c.knownMassKg)} kg</h4>
    <table><thead><tr><th>Member</th><th>Known dry kg</th><th>Fluid kg</th><th>Insulation</th></tr></thead><tbody>{c.members.map(m=><tr key={m.id}><td>{m.id}</td><td>{m.dryUnknown?fmt(m.knownDryKg)+' + UNKNOWN':fmt(m.knownDryKg)}</td><td>{m.fluidUnknown?fmt(m.fluidKg)+' + UNKNOWN':fmt(m.fluidKg)}</td><td>{m.insulationKnown?'Known':'UNKNOWN'}</td></tr>)}</tbody></table>
    {c.faces&&<details><summary>Source contact faces</summary>{c.faces.map(f=><p key={f.id}>{f.id} · {f.nodeId} · {f.mode} · {fmt(f.normalReactionN)} N · clearance {fmt(f.clearanceMm)} mm</p>)}</details>}
    <details><summary>Native recovered member forces and stresses (not code acceptance)</summary>{Object.entries(c.recovered).map(([id,m])=><p key={id}>{id} · nominal / intensified MPa {fmt(m.nominalMaxEquivalentStressMPa)} / {fmt(m.intensifiedMaxEquivalentStressMPa)} · end forces [N, Nmm] {m.localEndForces.map(fmt).join(' / ')}</p>)}</details>
    {Object.entries(c.nodes).map(([id,n])=><p key={id}>{id} movement [mm, rad]: {n.displacement.map(fmt).join(' / ')} · reaction [N, Nmm]: {n.reaction.map(fmt).join(' / ')}</p>)}
   </article>)}
  </>}</section>}
 </section>;
}
