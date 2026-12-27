import React,{useEffect,useRef,useState} from 'react';
import {useAnalysisStore} from './AnalysisStore.js';
import {runPtsCalcNativeArc} from './run/ptsCalcNativeArc.js';
const fields=[['modulusMPa','Elastic modulus (MPa)'],['poisson','Poisson ratio'],['pressureInternalMPa','Internal gauge (MPa)'],['pressureExternalMPa','External gauge (MPa)'],...['ax','ay','az'].map((k,i)=>[k,'Acceleration '+['X','Y','Z'][i]+' (mm/s²)']),...['fx','fy','fz','mx','my','mz'].map((k,i)=>[k,(i<3?'Force ':'Moment ')+['X','Y','Z'][i%3]+(i<3?' (N)':' (Nmm)')])];
const num=s=>typeof s==='string'&&s.trim()!==''?Number(s):NaN;
export function PtsNativeArcDiagnosticPanel({readEngineeringSettings=()=>null}){
 const revision=useAnalysisStore(s=>s.analysisRevision),archive=useAnalysisStore(s=>s.archivedSourceSketch),stale=useAnalysisStore(s=>s.sketcherOutOfDate);
 const [form,setForm]=useState({}),[checked,setChecked]=useState(false),[result,setResult]=useState(null),[running,setRunning]=useState(false);
 const controller=useRef(null);
 const reset=()=>{controller.current?.abort();controller.current=null;setRunning(false);setResult(null);setChecked(false);};
 useEffect(()=>{reset();return()=>controller.current?.abort();},[revision,archive,stale]);
 const change=(key,value)=>{reset();setForm(f=>({...f,[key]:value}));};
 const complete=fields.every(([k])=>Number.isFinite(num(form[k])))&&Boolean(form.pressureBasis)&&Boolean(form.pressureCorrection);
 async function execute(){
  if(!checked||!complete)return;
  controller.current?.abort();const c=new AbortController();controller.current=c;setRunning(true);setResult(null);
  const options={reviewed:true,modulusMPa:num(form.modulusMPa),poisson:num(form.poisson),pressureInternalMPa:num(form.pressureInternalMPa),pressureExternalMPa:num(form.pressureExternalMPa),pressureBasis:form.pressureBasis,pressureCorrection:form.pressureCorrection,accelerationMmS2:['ax','ay','az'].map(k=>num(form[k])),wrench:['fx','fy','fz','mx','my','mz'].map(k=>num(form[k]))};
  try{const value=await runPtsCalcNativeArc({readState:useAnalysisStore.getState,readEngineeringSettings,options,signal:c.signal});if(controller.current===c&&!c.signal.aborted)setResult(value);}
  catch(e){if(controller.current===c&&!c.signal.aborted)setResult({status:'UNDEFINED',diagnostics:[{message:String(e.message??e)}]});}
  finally{if(controller.current===c){controller.current=null;setRunning(false);}}
 }
 const p=result?.physical;
 return <details data-testid="pts-native-arc-panel" className="workspace-card">
  <summary>PTS · Native arc diagnostic (opt-in)</summary>
  <p>Explicit source-independent 90° circular cantilever. Full archived Sketcher model must match both live ports. No source/plant qualification or native results publication. Catalogue body masses, rigids, branches, unsupported fittings and missing arc geometry are refused.</p>
  <p>Uses pinned B31J2017_WELDING_90 / STANDARD_165 as a declared reference factor basis, not code acceptance. All fields are explicit including zero. Pressure is relative to a common gauge datum; extension is not terminal thrust.</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:6}}>
  {fields.map(([k,label])=><label key={k}>{label}<input data-testid={'pts-native-arc-'+k} type="number" step="any" value={form[k]??''} onChange={e=>change(k,e.target.value)}/></label>)}
  <label>Axial pressure basis<select data-testid="pts-native-arc-pressureBasis" value={form.pressureBasis??''} onChange={e=>change('pressureBasis',e.target.value)}><option value="">Select</option><option value="OPEN_END">Open end</option><option value="CLOSED_END_EXTENSION">Closed-end extension</option></select></label>
  <label>Elbow pressure correction<select data-testid="pts-native-arc-pressureCorrection" value={form.pressureCorrection??''} onChange={e=>change('pressureCorrection',e.target.value)}><option value="">Select</option><option value="NO">No</option><option value="YES">Yes</option></select></label>
  </div>
  <label><input data-testid="pts-native-arc-review" type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> I reviewed the archived circular geometry, explicit material/factor basis, signed force/moment, pressure and geometric mass estimate.</label>
  <div><button data-testid="pts-native-arc-run" disabled={!checked||!complete||running} onClick={execute}>{running?'Running…':'Run diagnostic'}</button> {running&&<button onClick={reset}>Cancel</button>}</div>
  {result&&<section data-testid="pts-native-arc-result" aria-live="polite"><strong>{result.status} · Diagnostic only</strong>{result.diagnostics?.map((d,i)=><p key={i}>{d.message}</p>)}
  {p&&<><p>Member {p.memberId} · {p.formulation} · developed length {p.developedLengthMm.toFixed(3)} mm</p><p>Anchor reaction (N / Nmm): {p.anchorReaction.map(x=>x.toPrecision(6)).join(', ')}</p><p>Tip displacement (mm / rad): {p.tipDisplacement.map(x=>x.toPrecision(6)).join(', ')}</p><p>Physical mass {p.mass.knownMassKg.toFixed(5)} kg · Pressure extension strain {p.pressure.extensionStrain.toExponential(6)} · combined nominal VM {p.pressure.combinedPeak.result.governing.vonMisesMPa.toFixed(5)} MPa (numerical peak, not certified bound)</p>
  <p>Archive SHA-256: <code>{result.receipt.archiveSha256}</code></p>
  <details><summary>Signed physical station extrema</summary><table><thead><tr><th>Quantity</th><th>Minimum</th><th>Station (mm)</th><th>Maximum</th><th>Station (mm)</th></tr></thead><tbody>{Object.entries(p.extrema.quantities).map(([k,v])=><tr key={k}><td>{k}</td><td>{v.min.value.toPrecision(6)}</td><td>{v.min.stationMm.toFixed(3)}</td><td>{v.max.value.toPrecision(6)}</td><td>{v.max.stationMm.toFixed(3)}</td></tr>)}</tbody></table></details>
  <details><summary>Curve station records and receipt</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:280,overflow:'auto'}}>{JSON.stringify({curve:p.curve,section:p.section,factors:p.factors,receipt:result.receipt},null,2)}</pre></details></>}
  </section>}
 </details>;
}
