import React,{useEffect,useRef,useState} from 'react';
import {useAnalysisStore} from './AnalysisStore.js';
import {runPtsCalcPhysicalComponents} from './run/ptsCalcPhysicalComponents.js';
const common=[['modulusMPa','Elastic modulus (MPa)'],['poisson','Poisson ratio']];
const mechanical=[...['ax','ay','az'].map((k,i)=>[k,'Acceleration '+['X','Y','Z'][i]+' (mm/s²)']),...['fx','fy','fz','mx','my','mz'].map((k,i)=>[k,(i<3?'Force ':'Moment ')+['X','Y','Z'][i%3]+(i<3?' (N)':' (Nmm)')])];
const pressure=[['internalMPa','Internal gauge pressure (MPa)'],['externalMPa','External gauge pressure (MPa; explicit zero required)']];
const num=s=>typeof s==='string'&&s.trim()!==''?Number(s):NaN;
export function PtsPhysicalComponentDiagnosticPanel({readEngineeringSettings=()=>null}){
 const revision=useAnalysisStore(s=>s.analysisRevision),archive=useAnalysisStore(s=>s.archivedSourceSketch),stale=useAnalysisStore(s=>s.sketcherOutOfDate),nodes=useAnalysisStore(s=>s.nodes),members=useAnalysisStore(s=>s.segments);
 const [form,setForm]=useState({}),[reviewed,setReviewed]=useState(false),[result,setResult]=useState(null),[running,setRunning]=useState(false);
 const controller=useRef(null),isPressure=form.family==='STRAIGHT_TERMINAL_PRESSURE',isTee=form.family==='CONNECTED_TEE_LEGS';
 const reset=()=>{controller.current?.abort();controller.current=null;setRunning(false);setResult(null);setReviewed(false);};
 useEffect(()=>{reset();return()=>controller.current?.abort();},[revision,archive,stale]);
 const change=(k,v)=>{reset();setForm(f=>({...f,[k]:v}));};
 const fields=[...common,...(isPressure?pressure:mechanical)];
 const complete=(isPressure||isTee)&&fields.every(([k])=>Number.isFinite(num(form[k])))&&Boolean(form.tipNodeId)&&(isTee||form.surfaceId?.trim()&&form.actionId?.trim());
 async function execute(){
  if(!reviewed||!complete)return;
  controller.current?.abort();const c=new AbortController();controller.current=c;setRunning(true);setResult(null);
  const options={family:form.family,reviewed:true,modulusMPa:num(form.modulusMPa),poisson:num(form.poisson),tipNodeId:form.tipNodeId,...(isPressure?{internalMPa:num(form.internalMPa),externalMPa:num(form.externalMPa),surfaceId:form.surfaceId.trim(),actionId:form.actionId.trim()}:{accelerationMmS2:['ax','ay','az'].map(k=>num(form[k])),wrench:['fx','fy','fz','mx','my','mz'].map(k=>num(form[k]))})};
  try{const out=await runPtsCalcPhysicalComponents({readState:useAnalysisStore.getState,readEngineeringSettings,options,signal:c.signal});if(controller.current===c&&!c.signal.aborted)setResult(out);}
  catch(e){if(controller.current===c&&!c.signal.aborted)setResult({status:'UNDEFINED',diagnostics:[{message:String(e.message??e)}]});}
  finally{if(controller.current===c){controller.current=null;setRunning(false);}}
 }
 const p=result?.physical;
 return <details data-testid="pts-physical-component-panel" className="workspace-card">
  <summary>PTS · Physical fitting / terminal pressure diagnostic (opt-in)</summary>
  <p>Full source-independent authored model only. Explicit annulus and mass inputs, exact archived/live ports, one fixed anchor. This diagnostic does not publish ordinary Calc results or qualify a fitting, pressure design or pipe system.</p>
  <p>Reducer outlet annulus, catalogue tee group mass, rigid owner COG and rigid mechanics are not proven by the current Sketcher handoff. Those independent numerical fixture families are held here, as are all imported source models.</p>
  <label>Diagnostic family<select data-testid="pts-physical-component-family" value={form.family??''} onChange={e=>change('family',e.target.value)}><option value="">Select</option><option value="STRAIGHT_TERMINAL_PRESSURE">Straight pipe · one frame-owned closed terminal action</option><option value="CONNECTED_TEE_LEGS">Orthogonal three connected pipe legs · mechanical only</option></select></label>
  {(isPressure||isTee)&&<>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:6}}>
  {fields.map(([k,label])=><label key={k}>{label}<input data-testid={'pts-physical-component-'+k} type="number" step="any" value={form[k]??''} onChange={e=>change(k,e.target.value)}/></label>)}
  <label>{isPressure?'Closed free END port':'Loaded free terminal'}<select data-testid="pts-physical-component-tipNodeId" value={form.tipNodeId??''} onChange={e=>change('tipNodeId',e.target.value)}><option value="">Select node</option>{Object.entries(nodes??{}).filter(([id,n])=>!['anchor','support','guide','spring','rest'].includes(n.supportType??n.type)&&(members??[]).filter(m=>m.startNode===id||m.endNode===id).length===1).map(([id])=><option key={id} value={id}>{id}</option>)}</select></label>
  {isPressure&&<>{[['surfaceId','Physical terminal surface ID'],['actionId','Unique pressure action ID']].map(([k,label])=><label key={k}>{label}<input data-testid={'pts-physical-component-'+k} type="text" value={form[k]??''} onChange={e=>change(k,e.target.value)}/></label>)}</>}
  </div>
  <p>{isPressure?'Only one nominal-bore pressure force at the free END. Other forces and acceleration explicitly zero for this bounded diagnostic; axial force is frame-owned, without duplicate membrane stress.':'Three exactly connected PIPE legs only (not tee shell, SIF or local compliance). Pressure explicitly NONE and zero; signed forces, moments and acceleration supplied by you.'}</p>
  <label><input data-testid="pts-physical-component-review" type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> I reviewed the archived ports, geometry, material/mass basis, restraint and this exact signed case.</label>
  <div><button data-testid="pts-physical-component-run" disabled={!reviewed||!complete||running} onClick={execute}>{running?'Running…':'Run diagnostic'}</button>{running&&<button onClick={reset}>Cancel</button>}</div></>}
  {result&&<section data-testid="pts-physical-component-result" aria-live="polite"><strong>{result.status} · Diagnostic only</strong>{result.diagnostics?.map((d,i)=><p key={i}>{d.message}</p>)}
  {p&&<><p>Physical mass {p.totalMassKg.toFixed(5)} kg · COG (mm): {p.massProperties.centerMm.map(v=>v.toPrecision(6)).join(', ')}</p>
  {p.pressureThrusts?.map(a=><p key={a.id}>Terminal action {a.actionId} · {a.detail.portKey} · signed force (N): {a.forceN.map(v=>v.toPrecision(6)).join(', ')}</p>)}
  <p>Archive SHA-256: <code>{result.receipt.archiveSha256}</code></p>
  <details><summary>Signed node reactions and displacement</summary><table><thead><tr><th>Node</th><th>Reaction (N / Nmm)</th><th>Displacement (mm / rad)</th></tr></thead><tbody>{Object.entries(p.nodeResults).map(([id,n])=><tr key={id}><td>{id}</td><td>{n.reaction.map(v=>v.toPrecision(5)).join(', ')}</td><td>{n.displacement.map(v=>v.toPrecision(5)).join(', ')}</td></tr>)}</tbody></table></details>
  <details><summary>Physical component and pressure recovery</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:320,overflow:'auto'}}>{JSON.stringify({componentResults:p.componentResults,elementResults:p.elementResults,pressureThrusts:p.pressureThrusts,receipt:result.receipt},null,2)}</pre></details></>}
  </section>}
 </details>;
}
