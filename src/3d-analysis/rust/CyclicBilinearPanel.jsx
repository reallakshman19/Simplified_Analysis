import React,{useEffect,useRef,useState} from 'react';
import {availableCyclicNodes} from './liveLegacyColdFrame.js';
import {digestText} from './adapter.js';
import {canonicalPriorEvidenceJson} from '../../vendors/cfdei-rust-v13/pipeStressPriorEvidence.js';
import {NATIVE_CYCLIC_METHOD} from '../../core/ptsIso3d/native-cyclic/nativeCyclicReference.js';
import {CYCLIC_BILINEAR_BASIS} from '../../core/ptsIso3d/cyclicBilinearFrame.js';
import {runInWorker} from '../run/runInWorker.js';
import {downloadTextFile} from '../../core/pcfx/pcfxFileUtils.js';
const num=x=>Number.isFinite(x)?x.toPrecision(7):'—';
const blank=()=>({nodeId:'',axis:'',direction:'',k1:'',k2:'',fy:''});
const hash=x=>digestText(canonicalPriorEvidenceJson(x));
export default function CyclicBilinearPanel({prepared,confirmed}){
 const [laws,setLaws]=useState([blank()]),[factors,setFactors]=useState(''),[limit,setLimit]=useState('32'),[accepted,setAccepted]=useState(false),[result,setResult]=useState(null),[status,setStatus]=useState('IDLE'),[error,setError]=useState('');
 const [method,setMethod]=useState('EXISTING_PRECISION_FRAME');
 const abort=useRef(null),ticket=useRef(0);
 const invalidate=()=>{ticket.current++;abort.current?.abort();abort.current=null;setAccepted(false);setResult(null);setStatus('IDLE');setError('');};
 useEffect(()=>()=>{ticket.current++;abort.current?.abort();},[]);
 useEffect(()=>{if(!confirmed)invalidate();},[confirmed]);
 const change=(index,k,value)=>{invalidate();setLaws(rows=>rows.map((v,i)=>i===index?{...v,[k]:value}:v));};
 let available=[],scopeWarning='';
 try{available=availableCyclicNodes(prepared);}catch(e){scopeWarning=e.message;}
 if(scopeWarning)return <p className="text-amber-300">Optional authored cyclic reference: {scopeWarning} Current cold calculation is unaffected.</p>;
 const run=async()=>{
  if(!accepted||!confirmed)return;
  const seq=++ticket.current;abort.current?.abort();const controller=new AbortController();abort.current=controller;setResult(null);setStatus('RUNNING');setError('');
  try{
   const lawRows=laws.map((row,i)=>({id:'AUTHORED-CYCLIC-'+(i+1),nodeId:row.nodeId,axis:row.axis,direction:row.direction,k1NPerMm:row.k1.trim()===''?null:Number(row.k1),k2NPerMm:row.k2.trim()===''?null:Number(row.k2),fyN:row.fy.trim()===''?null:Number(row.fy),cyclicBasis:CYCLIC_BILINEAR_BASIS}));
   const loadFactors=factors.split(',').map(v=>v.trim()===''?null:Number(v)),iterationLimit=Number(limit);
   const authored={lawRows,loadFactors,iterationLimit,...(method===NATIVE_CYCLIC_METHOD?{method}:{})};
   const acceptedCyclicSha256=await hash(authored);
   const r=await runInWorker('sa-authored-cyclic-reference',{prepared,...authored,acceptedBaseSha256:prepared.specSha256,acceptedCyclicSha256},{signal:controller.signal});
   if(seq!==ticket.current)return;setResult(r);setStatus(r.result.status);
  }catch(e){if(seq===ticket.current){setStatus('REFERENCE_REJECTED');setError(e.message);}}finally{if(seq===ticket.current)abort.current=null;}
 };
 const report=result?.result;
 return <details className="border border-slate-600 rounded p-2 space-y-2" data-testid="sa-cyclic-panel">
  <summary>Optional authored cyclic bilinear support — precision frame / separate Rust</summary>
  <p>Separate gravity-only reference with signed load factors; excludes pressure, thermal, wind, nodal forces and imposed movements. Explicit linear kinematic hardening assumption, not inferred from original CII K1/K2/Fy. Existing model, solver defaults and Rust input stay unchanged. K1 ≥ K2 &gt; 0; zero postyield tangent is not represented by this finite-contact route.</p>
  <label>Calculation method <select className="ws-select" data-testid="sa-cyclic-method" value={method} onChange={e=>{invalidate();setMethod(e.target.value);}}><option value="EXISTING_PRECISION_FRAME">Existing precision frame (default)</option><option value={NATIVE_CYCLIC_METHOD}>Rust condensed cyclic equilibrium + frame recovery</option></select></label>
  <p>Both methods integrate reverse yield to zero support force before unilateral opening, then freeze the plastic state. The separated physical tangent is zero; exact exports retain each method’s trial stiffness separately.</p>
  {method===NATIVE_CYCLIC_METHOD&&<p className="text-amber-300">Separate native WASM for coupled restraint equilibrium. Actual linear frame flexibility and recovered displacement/wrench are checked. Surrounding nonlinear contacts require the existing method. Not the full frozen Rust frame kernel or a code qualification.</p>}
  {!available.length&&<p className="text-amber-300">No free authored node for an added independent restraint in this reviewed model; do not replace a native restraint automatically.</p>}
  {laws.map((row,i)=><div key={i} className="border border-slate-700 rounded p-2 flex flex-wrap gap-2 items-center">
   <label>Free node <select className="ws-select" data-testid={'sa-cyclic-node-'+i} value={row.nodeId} onChange={e=>change(i,'nodeId',e.target.value)}><option value="">Select node</option>{available.map(n=><option key={n}>{n}</option>)}</select></label>
   <label>Model axis <select className="ws-select" data-testid={'sa-cyclic-axis-'+i} value={row.axis} onChange={e=>change(i,'axis',e.target.value)}><option value="">Select axis</option>{['X','Y','Z'].map(a=><option key={a}>{a}</option>)}</select></label>
   <label>Direction <select className="ws-select" data-testid={'sa-cyclic-direction-'+i} value={row.direction} onChange={e=>change(i,'direction',e.target.value)}><option value="">Select law</option><option value="DOUBLE_ACTING">Bilateral</option><option value="POSITIVE_FREE">Positive free</option><option value="NEGATIVE_FREE">Negative free</option></select></label>
   {[['k1','K1 N/mm'],['k2','K2 N/mm'],['fy','Fy N']].map(([k,label])=><label key={k}>{label} <input className="ws-input w-24" data-testid={'sa-cyclic-'+k+'-'+i} type="number" step="any" value={row[k]} onChange={e=>change(i,k,e.target.value)}/></label>)}
   {laws.length>1&&<button type="button" className="ws-btn ws-btn-sm" onClick={()=>{invalidate();setLaws(rows=>rows.filter((_,j)=>j!==i));}}>Remove law</button>}
  </div>)}
  <button type="button" className="ws-btn ws-btn-sm" onClick={()=>{invalidate();setLaws(rows=>[...rows,blank()]);}}>Add authored law</button>
  <label className="block">Signed gravity factors (comma-separated) <input className="ws-input w-full" data-testid="sa-cyclic-factors" value={factors} placeholder="0, 0.1, 1, 0.95, 0, -1, 0" onChange={e=>{invalidate();setFactors(e.target.value);}}/></label>
  <label>Maximum consistent-tangent trials per step <input className="ws-input w-24" type="number" min="1" step="1" data-testid="sa-cyclic-iteration-limit" value={limit} onChange={e=>{invalidate();setLimit(e.target.value);}}/></label>
  <label className="flex gap-2"><input type="checkbox" data-testid="sa-cyclic-accept" checked={accepted} disabled={!confirmed||status==='RUNNING'} onChange={e=>setAccepted(e.target.checked)}/>I explicitly reviewed the added authored law, signed gravity sequence and selected diagnostic basis.</label>
  <button type="button" className="ws-btn ws-btn-sm ws-btn-primary" data-testid="sa-cyclic-run" disabled={!confirmed||!accepted||status==='RUNNING'} onClick={run}>Run authored cyclic frame reference</button>
  {status==='RUNNING'&&<button type="button" className="ws-btn ws-btn-sm" onClick={invalidate}>Cancel cyclic reference</button>}
  <strong role="status" data-testid="sa-cyclic-status">{status}</strong>
  {error&&<p role="alert" className="text-amber-300">{error}</p>}
  {report&&<div data-testid="sa-cyclic-result" className="space-y-2">
   <p>{report.acceptedSteps}/{report.loadFactors.length} accepted physical increments · {report.lawBasis} · {result.solverRoute} · No engineering qualification.</p>
   {report.reason&&<p className="text-amber-300">{report.reason}</p>}
   <div className="overflow-auto"><table className="text-xs"><thead><tr>{['Factor','Law','Branch','q mm','Reaction N','Physical tangent N/mm','Plastic mm','Backstress N','Dissipation N·mm'].map(h=><th className="px-2" key={h}>{h}</th>)}</tr></thead><tbody>{report.history.flatMap(s=>s.lawChecks.map(l=><tr key={s.step+'-'+l.id}>{[s.loadFactor,l.id,l.branch,num(l.qMm),num(l.actualReactionN),num(l.activeTangentNPerMm??l.tangentNPerMm),num(l.plasticDisplacementMm),num(l.backstressN),num(l.dissipationNmm)].map((v,i)=><td className="px-2" key={i}>{v}</td>)}</tr>))}</tbody></table></div>
   <p>Results signed along selected original-model axis; complete accepted frame, dimensioned wrench, constitutive state and gravity-only projection ledger in export.</p>
   <button type="button" className="ws-btn ws-btn-sm" data-testid="sa-cyclic-export" onClick={()=>downloadTextFile('sa-authored-cyclic-frame.json',JSON.stringify(result,null,2)+'\n','application/json')}>Export exact authored cyclic input and accepted history</button>
  </div>}
 </details>;
}
