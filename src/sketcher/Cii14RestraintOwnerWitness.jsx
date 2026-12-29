import React,{useEffect,useMemo,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {fromUxmlXml} from '../core/pcd/pcdApi.js';
import {nativeRestraintWitness,nativeRestraintAuthority} from '../core/geometry/adapters/cii14RestraintWitness.js';

/** Inspect a provenance-linked original support without creating solver DOFs. */
export default function Cii14RestraintOwnerWitness({native}){
 const source=useSketchStore(s=>s.sourceModel),[id,setId]=useState('');
 useEffect(()=>setId(''),[source?.rawText]);
 const basis=useMemo(()=>{try{return source?.rawText?fromUxmlXml(source.rawText.replace(/^\uFEFF/,'').replace(/^\s*<\?xml[^>]*\?>\s*/i,'').trim()):null;}catch{return null;}},[source?.rawText]);
 if(native?.status!=='VERIFIED_ORIGINAL_BYTES'||!basis?.supports?.length)return null;
 const w=id?nativeRestraintWitness(native,basis,id):null,plan=id?nativeRestraintAuthority(native,basis,id):null;
 function download(){if(!plan?.ok)return;const blob=new Blob([JSON.stringify({schema:'cii14-source-law-owner-plan/v1',owners:[plan],unresolved:[],analysisRelease:'BLOCKED'},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='cii14-native-source-law-plan.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <details className="border border-slate-700 p-1" data-testid="cii14-source-restraint-owner-witness"><summary>Inspect native signed restraint by source owner</summary>
  <p>Exact native support and carrier association; original stiffness, gap and frame. Evidence only, not an active support assignment.</p>
  <select className="ws-input w-full" aria-label="Native restraint source owner" value={id} onChange={e=>setId(e.target.value)}><option value="">Select original support owner</option>{basis.supports.map(r=><option key={r.id} value={r.id}>{r.componentId} · {r.supportKind}</option>)}</select>
  {w&&<div>{w.ok?<><p>Station {w.station} · native carrier E{w.carrierElement}. Source-only review; no physical law assigned.</p>{(plan?.ok?plan.rows:w.rows).map(r=><p key={r.line}>Line {r.line} · {r.role} · {r.sense} · axis {r.axis.map(x=>x.toFixed(8)).join(' / ')} · gap {r.gapMm} mm · μ {r.frictionCoefficient} · native K {r.stiffnessNPerMm} N/mm · {r.stiffnessBasis} · {r.gapBasis}.{r.record&&<> RESTRANT block {r.record}/slot {r.slot}; exact pointer line {r.pointerLine}; negative gap {r.negativeGapMm} mm / positive {r.positiveFree?'free':r.positiveGapMm+' mm'}. No effective spring selected.</>}</p>)}{plan?.ok?<button className="ws-btn ws-btn-sm" onClick={download}>Export verified native source-law plan</button>:<p>Pointer-owned law plan not established: {plan?.reason}</p>}</>:<p role="status">Source review: {w.reason}</p>}</div>}
 </details>;
}
