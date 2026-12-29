import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {fromUxmlXml} from '../core/pcd/pcdApi.js';
import {verifyCii14NativeReview} from '../core/geometry/adapters/cii14NativeReview.js';
import {listExternalObservationTargets,observationTargetLabel,observationClaimFromForm,createExternalObservation,verifyExternalObservation} from '../core/geometry/adapters/cii14ExternalObservation.js';
const kinds={RIGID_VECTOR:'Rigid signed vector',RIGID_LENGTH:'Rigid measured length',ANCHOR_POINT:'Absolute coordinate anchor',NORMAL_LAW:'Reported normal stiffness law'};
export default function Cii14ExternalObservationPanel({native}){
 const raw=useSketchStore(s=>s.sourceModel?.rawText);
 const [kind,setKind]=useState(''),[pick,setPick]=useState(''),[fields,setFields]=useState({}),[file,setFile]=useState(null),[receipt,setReceipt]=useState(null),[status,setStatus]=useState('');
 const gen=useRef(0);
 const targets=useMemo(()=>{try{return listExternalObservationTargets(native,fromUxmlXml(raw.replace(/^\uFEFF/,'').replace(/^\s*<\?xml[^>]*\?>\s*/i,'').trim()));}catch{return [];}},[raw,native]);
 const choices=targets.filter(t=>t.kind===kind),target=choices[Number(pick)]||null;
 function invalidate(){gen.current++;setReceipt(null);setStatus('');}
 useEffect(()=>{invalidate();setKind('');setPick('');setFields({});setFile(null);return()=>{gen.current++;};},[raw,native]);
 function field(k,v){invalidate();setFields(x=>({...x,[k]:v}));}
 async function run(imported){
  const g=++gen.current;setReceipt(null);setStatus('Checking original and attached bytes…');
  try{
   if(!file)throw Error('Attach the reported source document.');
   const n=await verifyCii14NativeReview(raw),graph=fromUxmlXml(raw.replace(/^\uFEFF/,'').replace(/^\s*<\?xml[^>]*\?>\s*/i,'').trim()),bytes=await file.arrayBuffer();
   const r=imported?await verifyExternalObservation(JSON.parse(await imported.text()),n,graph,bytes):await createExternalObservation(n,graph,observationClaimFromForm(pick===''?null:target,fields),bytes);
   if(g!==gen.current||useSketchStore.getState().sourceModel?.rawText!==raw)return;
   setReceipt(r.ok?r.receipt:null);setStatus(r.ok?'Comparison receipt only. Original and working model unchanged.':r.reason);
  }catch(e){if(g===gen.current)setStatus(e.message);}
 }
 function download(){if(!receipt)return;const u=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download='cii14-external-observation.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
 const normal=kind==='NORMAL_LAW',vector=kind==='RIGID_VECTOR'||kind==='ANCHOR_POINT';
 const input=(k,label)=> <label>{label}<input data-testid={'cii-observation-'+k} className="ws-input w-full" value={fields[k]??''} type="number" step="any" onChange={e=>field(k,e.target.value)}/></label>;
 return <details data-testid="cii-external-observation" className="border border-slate-700 p-1"><summary>Compare an attached original measurement or restraint report</summary>
 <p>Record a transcription against exact original native records. Attached bytes are hashed, not authenticated. Hypothetical comparison only; neither geometry nor stiffness is assigned.</p>
 <label>Evidence kind<select data-testid="cii-observation-kind" className="ws-input w-full" value={kind} onChange={e=>{invalidate();setKind(e.target.value);setPick('');setFields({});}}><option value="">Select evidence kind</option>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Native record<select data-testid="cii-observation-target" className="ws-input w-full" value={pick} onChange={e=>{invalidate();setPick(e.target.value);}}><option value="">Select exact native record</option>{choices.map((t,i)=><option key={i} value={i}>{observationTargetLabel(t)}</option>)}</select></label>
 <label>Reported document<input data-testid="cii-observation-document" type="file" onChange={e=>{invalidate();setFile(e.target.files?.[0]??null);}}/></label>{file&&<p>{file.name}</p>}
 <label>Document page / record reference<input data-testid="cii-observation-reference" className="ws-input w-full" value={fields.reference??''} onChange={e=>field('reference',e.target.value)}/></label>
 {normal&&<label>Reported law<select data-testid="cii-observation-mode" className="ws-input w-full" value={fields.mode??''} onChange={e=>field('mode',e.target.value)}><option value="">Select reported law</option><option value="IDEAL_NORMAL">Ideal normal contact</option><option value="FINITE_NORMAL">Finite normal spring</option></select></label>}
 {kind&&(!normal||fields.mode==='FINITE_NORMAL')&&<><label>Reported units<select data-testid="cii-observation-unit" className="ws-input w-full" value={fields.unit??''} onChange={e=>field('unit',e.target.value)}><option value="">Select units</option>{(normal?['N/mm','N/cm','N/in']:['mm','in']).map(x=><option key={x}>{x}</option>)}</select></label>{input('x',vector?'Signed X, native axes':normal?'Reported stiffness':'Reported length')}{vector&&<>{input('y','Signed Y, native axes')}{input('z','Signed Z, native axes')}</>}{!normal&&input('tolerance','Comparison tolerance in reported units')}</>}
 <button className="ws-btn ws-btn-sm" onClick={()=>run(null)} data-testid="cii-observation-preview">Compare attached evidence</button>
 <label>Reopen comparison receipt (same document required)<input type="file" accept=".json,application/json" data-testid="cii-observation-import" onChange={e=>{const f=e.target.files?.[0];if(f)run(f);}}/></label>
 {status&&<p role="status">{status}</p>}{receipt&&<section data-testid="cii-observation-result"><p>{receipt.authority} · {receipt.document.basis}</p><p>Original SHA-256 {receipt.sourceSha256} · document SHA-256 {receipt.document.sha256}</p><pre className="whitespace-pre-wrap break-all max-h-64 overflow-auto">{JSON.stringify(receipt.comparison,null,2)}</pre><button data-testid="cii-observation-export" className="ws-btn ws-btn-sm" onClick={download}>Export comparison receipt</button></section>}
 </details>;
}
