import React,{useEffect,useRef,useState} from 'react';
import {COMPOUND_REFERENCE_CASES} from '../core/ptsIso3d/ptsCompoundContactReference.js';
import {runCompoundContactReferenceHost} from './run/ptsCompoundContactReferenceHost.js';
const fmt=n=>Number.isFinite(n)?n.toPrecision(7):'WITHHELD',vec=a=>a?.map(fmt).join(' / ')??'WITHHELD';
export function PtsCompoundContactReferencePanel(){
 const [caseId,setCaseId]=useState(COMPOUND_REFERENCE_CASES[0].id),[busy,setBusy]=useState(false),[out,setOut]=useState(null),job=useRef(null);
 const clear=()=>{job.current?.abort();job.current=null;setBusy(false);setOut(null);};
 useEffect(()=>()=>job.current?.abort(),[]);
 async function run(){clear();const c=new AbortController();job.current=c;setBusy(true);
  try{const r=await runCompoundContactReferenceHost({caseId,signal:c.signal});if(job.current===c&&!c.signal.aborted)setOut(r);}
  catch(e){if(job.current===c&&!c.signal.aborted)setOut({status:'NOT_QUALIFIED',message:e.message});}
  finally{if(job.current===c){job.current=null;setBusy(false);}}
 }
 return <details className="border border-slate-600 p-2 space-y-2" data-testid="pts-compound-reference">
  <summary>Sloped compound / rigid-joint fixed reference</summary>
  <p>Independent fixed synthetic calculation, not the current model. Arbitrary signed normals, one friction REST, explicit side faces and rigid kinematics. Single increment only. Source HOLD, current inputs and solver defaults remain unchanged.</p>
  <label>Reference case <select aria-label="Compound reference case" value={caseId} onChange={e=>{clear();setCaseId(e.target.value);}}>{COMPOUND_REFERENCE_CASES.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
  <button className="ws-btn" disabled={busy} onClick={run}>{busy?'Running…':'Run fixed compound reference'}</button>{busy&&<button className="ws-btn" onClick={clear}>Cancel</button>}
  {out&&<section role="status" data-testid="pts-compound-reference-result"><strong>{out.status} · DIAGNOSTIC ONLY</strong><p>{out.message}</p>
   {out.receipt&&<p>Input SHA-256: {out.receipt.inputSha256}</p>}
   {out.result&&<><p>{out.result.comparisons.length} signed independent comparisons passed.</p>
    {out.result.expected.tangent&&<p>Pipe tangent {vec(out.result.expected.tangent)} · horizontal guide {vec(out.result.expected.lateral)}</p>}
    <p>Mass {fmt(out.result.expected.massKg)} kg · anchor force and moment {vec(out.result.expected.anchor)}</p>
    {out.result.expected.contacts.map(f=><p key={f.id}>{f.id} · {f.mode} · normal {vec(f.normal)} · reaction {fmt(f.normalReactionN)} N · friction {vec(f.frictionGlobalN)} N</p>)}
    {Object.entries(out.result.expected.rigids).map(([id,r])=><p key={id}>{id} · rigid cut force {vec(r.force)} N · moment {vec(r.moment)} Nmm · mass {fmt(r.mass)} kg</p>)}
   </>}
   {out.solverDisposition&&<p>Solver {out.solverDisposition.status} · converged {String(out.solverDisposition.converged)} · {out.solverDisposition.iterations} iterations. Rejected physical values withheld.</p>}
   {out.nonunique&&<div><p>Two admissible reaction splits at the same zero displacement have the same resultant {vec(out.nonunique.splitA.resultant)} N. Individual ideal friction reactions are not uniquely determined.</p>{[out.nonunique.splitA,out.nonunique.splitB].map((q,i)=><p key={i}>Analytic split {i+1}: REST {fmt(q.rest)} N · guide {fmt(q.guide)} N · stop {fmt(q.stop)} N · friction {vec(q.friction)} N</p>)}</div>}
  </section>}
 </details>;
}
