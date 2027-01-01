import React,{useEffect,useRef,useState} from 'react';
import {useAnalysisStore} from './AnalysisStore.js';import {useAppStore} from '../store/appStore.js';
import {prepareExactSourceWeight,runExactSourceWeight} from './run/ptsExactSourceWeightDiagnostic.js';
import {PtsReviewedNativeWeightPanel} from './PtsReviewedNativeWeightPanel.jsx';
const number=x=>x.trim()===''?NaN:Number(x),fmt=v=>Number.isFinite(v)?v.toPrecision(7):'—';
export function PtsExactSourceWeightPanel(){
 const isNative=useAnalysisStore(s=>s.archivedSourceSketch?.document?.sourceModel?.ptsNativeProject===true);
 return isNative?<PtsReviewedNativeWeightPanel/>:<ExactSourceWeightPanel/>;
}
function ExactSourceWeightPanel(){
 const rev=useAnalysisStore(s=>s.analysisRevision),archive=useAnalysisStore(s=>s.archivedSourceSketch),eng=useAppStore(s=>s.engineeringDefaults);
 const [E,setE]=useState(''),[poisson,setPoisson]=useState(''),[confirm,setConfirm]=useState(false),[preview,setPreview]=useState(null),[result,setResult]=useState(null),[busy,setBusy]=useState(false),job=useRef(null);
 const clear=()=>{job.current?.abort();job.current=null;setPreview(null);setResult(null);setBusy(false);};
 useEffect(()=>{clear();return()=>job.current?.abort();},[rev,archive,eng]);
 const options=()=>({modulusMPa:number(E),poisson:number(poisson),confirmGravityOnly:confirm});
 const settings=()=>useAppStore.getState().getResolvedEngineeringSettings();
 async function execute(){const c=new AbortController();job.current?.abort();job.current=c;setBusy(true);setResult(null);
  const r=await runExactSourceWeight({readState:useAnalysisStore.getState,readEngineeringSettings:settings,options:options(),signal:c.signal});if(job.current===c&&!c.signal.aborted){setResult(r);setBusy(false);job.current=null;}
 }
 return <section data-testid="pts-exact-source-weight" className="p-2 grid gap-2 text-xs">
 <strong>Exact imported source · gravity-only diagnostic</strong><p>Original PTS UXML, one fixed anchor, collinear connected pipe spans, explicit material/fluid/insulation mass and zero thermal / pressure variation only. No source modification, native result publication, general Auto, contact, code or plant qualification.</p>
 <label>Explicit E (MPa) <input aria-label="Source weight modulus MPa" className="ws-input" type="number" value={E} onChange={e=>{clear();setE(e.target.value);}}/></label>
 <label>Poisson ratio <input aria-label="Source weight Poisson" className="ws-input" type="number" step="any" value={poisson} onChange={e=>{clear();setPoisson(e.target.value);}}/></label>
 <label><input type="checkbox" checked={confirm} onChange={e=>{clear();setConfirm(e.target.checked);}}/> Confirm gravity-only source diagnostic</label>
 <button className="ws-btn" onClick={()=>{setResult(null);setPreview(prepareExactSourceWeight(useAnalysisStore.getState(),options(),settings()));}}>Review exact source projection</button>
 {preview&&<p role="status" data-testid="source-weight-preview">{preview.status} · {preview.message??(preview.memberRows.length+' exact source members · anchor '+preview.anchor)}</p>}
 <button className="ws-btn" disabled={preview?.status!=='READY'||busy} onClick={execute}>Run source weight diagnostic</button>{busy&&<button onClick={clear}>Cancel</button>}
 {result&&<section data-testid="source-weight-result"><strong>{result.status} · DIAGNOSTIC ONLY</strong><p>{result.message}</p>{result.sourceReview&&<><p>Mass {fmt(result.sourceReview.independentMassKg)} kg · anchor wrench [N, Nmm] {result.sourceReview.independentAnchorWrench.map(fmt).join(' / ')}</p><p>Exact source SHA-256: {result.sourceReview.sourceSha256}</p>{Object.entries(result.result.results.nodeResults).map(([id,n])=><p key={id}>{id} displacement XYZ mm: {n.displacement.slice(0,3).map(fmt).join(' / ')}</p>)}</>}</section>}
 </section>;
}
