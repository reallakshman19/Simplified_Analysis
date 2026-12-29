import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {fromUxmlXml} from '../core/pcd/pcdApi.js';
import {nativeRestraintWitness,nativeRestraintAuthority} from '../core/geometry/adapters/cii14RestraintWitness.js';
import {nativeLawDecisionKey,nativeLawDecisionWorksheet} from '../core/geometry/adapters/cii14SourceResolution.js';
import {createPortableLawWorksheet,verifyPortableLawWorksheet} from '../core/geometry/adapters/cii14LawWorksheetPortable.js';
const downloadJson=(name,value)=>{const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
/** Inspect exact source owners and carry explicit worksheet assumptions via a
 * separate file. A restore changes local review controls, never Sketcher DOFs. */
export default function Cii14RestraintOwnerWitness({native}){
 const source=useSketchStore(s=>s.sourceModel),[id,setId]=useState(''),[choices,setChoices]=useState({}),[scope,setScope]=useState([]),[imported,setImported]=useState(null),[message,setMessage]=useState('');
 const generation=useRef(0);
 useEffect(()=>{generation.current++;setId('');setChoices({});setScope([]);setImported(null);setMessage('');},[source?.rawText]);
 const basis=useMemo(()=>{try{return source?.rawText?fromUxmlXml(source.rawText.replace(/^\uFEFF/,'').replace(/^\s*<\?xml[^>]*\?>\s*/i,'').trim()):null;}catch{return null;}},[source?.rawText]);
 if(native?.status!=='VERIFIED_ORIGINAL_BYTES'||!Array.isArray(basis?.supports))return null;
 const w=id?nativeRestraintWitness(native,basis,id):null,plan=id?nativeRestraintAuthority(native,basis,id):null;
 const worksheet=plan?.ok?nativeLawDecisionWorksheet(plan,choices[id]??{}):null;
 const aggregate=scope.map(owner=>nativeLawDecisionWorksheet(nativeRestraintAuthority(native,basis,owner),choices[owner]??{})).filter(o=>o.ok);
 const changed=()=>{generation.current++;setImported(null);setMessage('');};
 const stillCurrent=(version,raw)=>generation.current===version&&useSketchStore.getState().sourceModel?.rawText===raw;
 function pick(owner){changed();setId(owner);if(owner&&nativeRestraintAuthority(native,basis,owner).ok)setScope(old=>old.includes(owner)?old:[...old,owner]);}
 function updateChoice(row,choice){changed();setChoices(old=>({...old,[id]:{...old[id],[nativeLawDecisionKey(row)]:choice}}));}
 async function downloadWorksheet(){
  const version=++generation.current,raw=source.rawText,result=await createPortableLawWorksheet(native,basis,scope,choices);
  if(!stillCurrent(version,raw))return;if(!result.ok){setMessage(result.reason);return;}downloadJson('cii14-source-law-decisions.json',result.worksheet);
 }
 async function importWorksheet(event){
  const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(!file)return;
  const version=++generation.current,raw=source.rawText;let result;
  try{result=await verifyPortableLawWorksheet(JSON.parse(await file.text()),native,basis);}catch{result={ok:false,reason:'Invalid worksheet JSON.'};}
  if(!stillCurrent(version,raw))return;setImported(result.ok?result:null);setMessage(result.ok?'Verified worksheet preview only. Restore requires explicit action.':result.reason);
 }
 function restoreWorksheet(){
  if(!imported?.ok||imported.sourceSha256!==native.sourceSha256||useSketchStore.getState().sourceModel?.rawText!==source.rawText)return;
  const q=imported;generation.current++;setScope(old=>[...new Set([...old,...q.ownerIds])]);setChoices(old=>({...old,...q.choices}));
  if(q.ownerIds.length)setId(q.ownerIds[0]);setImported(null);setMessage('Worksheet choices restored for review only; no effective restraints assigned.');
 }
 function download(){if(plan?.ok)downloadJson('cii14-native-source-law-plan.json',{schema:'cii14-source-law-owner-plan/v1',owners:[plan],unresolved:[],analysisRelease:'BLOCKED'});}
 return <details className="border border-slate-700 p-1" data-testid="cii14-source-restraint-owner-witness"><summary>Inspect native signed restraint by source owner</summary>
  <p>Exact native support and carrier association; original stiffness, gap and frame. Evidence only, not an active support assignment.</p>
  <select className="ws-input w-full" aria-label="Native restraint source owner" value={id} onChange={e=>pick(e.target.value)}><option value="">Select original support owner</option>{basis.supports.map(r=><option key={r.id} value={r.id}>{r.componentId} · {r.supportKind}</option>)}</select>
  {w&&<div>{w.ok?<><p>Station {w.station} · native carrier E{w.carrierElement}. Source-only review; no physical law assigned.</p>{(plan?.ok?plan.rows:w.rows).map(r=><p key={r.line}>Line {r.line} · {r.role} · {r.sense} · axis {r.axis.map(x=>x.toFixed(8)).join(' / ')} · gap {r.gapMm} mm · μ {r.frictionCoefficient} · native K {r.stiffnessNPerMm} N/mm · {r.stiffnessBasis} · {r.gapBasis}.{r.record&&<> RESTRANT block {r.record}/slot {r.slot}; exact pointer line {r.pointerLine}; negative gap {r.negativeGapMm} mm / positive {r.positiveFree?'free':r.positiveGapMm+' mm'}. No effective spring selected.</>}</p>)}{plan?.ok?<><button className="ws-btn ws-btn-sm" onClick={download}>Export verified native source-law plan</button><section data-testid="cii14-source-law-decisions"><p>Original configuration unavailable. Record optional working normal-law assumptions; none are assigned. Raw rigid markers remain source evidence.</p>{plan.rows.map(r=>{const key=nativeLawDecisionKey(r),c=choices[id]?.[key]??{},d=worksheet?.rows.find(x=>x.key===key);return <div key={key}><label>Block {r.record} slot {r.slot} — working stiffness <select className="ws-input" aria-label={'Working stiffness '+key} value={c.mode??'UNRESOLVED'} onChange={e=>updateChoice(r,{mode:e.target.value})}><option value="UNRESOLVED">Unverified (no selection)</option><option value="IDEAL_NORMAL">Ideal normal contact (assumption)</option><option value="FINITE_NORMAL">Finite normal spring (assumption)</option></select></label>{c.mode==='FINITE_NORMAL'&&<label> Explicit K (N/mm) <input className="ws-input" type="number" step="any" aria-label={'Working stiffness N/mm '+key} value={c.stiffnessNPerMm??''} onChange={e=>updateChoice(r,{mode:c.mode,...(e.target.value===''?{}:{stiffnessNPerMm:Number(e.target.value)})})}/></label>}{d?.status==='INVALID_EXPLICIT_DECISION'&&<p role="status">Positive finite K required; remains unresolved.</p>}</div>;})}<p>{worksheet?.recorded??0}/{plan.rows.length} explicit working assumptions recorded; not applied.</p></section></>:<p>Pointer-owned law plan not established: {plan?.reason}</p>}</>:<p role="status">Source review: {w.reason}</p>}</div>}
  <section data-testid="cii14-portable-law-worksheet">
   <p>{scope.length} selected original owner(s) · {aggregate.reduce((n,o)=>n+o.recorded,0)}/{aggregate.reduce((n,o)=>n+o.rows.length,0)} explicit assumptions recorded; not applied.</p>
   <button className="ws-btn ws-btn-sm" onClick={downloadWorksheet}>Export portable stiffness decision worksheet</button>
   <label>Import worksheet for current original <input type="file" accept=".json,application/json" data-testid="cii14-law-worksheet-import" onChange={importWorksheet}/></label>
   {message&&<p role="status" data-testid="cii14-law-import-status">{message}</p>}
   {imported&&<div data-testid="cii14-law-import-preview"><p>Original SHA-256 {imported.sourceSha256} · {imported.integrity} · {imported.recorded} explicit assumptions / {imported.unresolved} unresolved. Checksum is not a signature. Restore only listed owners; no solver assignment.</p>{imported.owners.flatMap(o=>o.rows.map(r=><p key={o.supportId+':'+r.key}>{o.supportId} · block {r.original.record} slot {r.original.slot} line {r.original.line}: {r.decision?.mode??'UNRESOLVED'}{r.decision?.mode==='FINITE_NORMAL'?' · K '+r.decision.stiffnessNPerMm+' N/mm':''}</p>))}<button className="ws-btn ws-btn-sm" onClick={restoreWorksheet}>Restore reviewed worksheet choices</button><button className="ws-btn ws-btn-sm" onClick={()=>{generation.current++;setImported(null);setMessage('Worksheet import canceled; prior choices unchanged.');}}>Cancel worksheet import</button></div>}
  </section>
 </details>;
}
