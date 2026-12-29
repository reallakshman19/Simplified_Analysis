import React,{useEffect,useRef,useState} from 'react';
import {useAnalysisStore} from '../AnalysisStore.js';
import {useAppStore} from '../../store/appStore.js';
import {runPtsCalcDynamicDiagnostic} from '../run/ptsIsoDynamicCalcDiagnostic.js';
const initial={methodId:'',modulus:'',poisson:'',count:'',algorithm:'',unloadedBasis:false,massComplete:false,masses:'',axis:'',combination:'',damping:'',source:'',points:''};
const num=x=>x.trim()!==''?Number(x):NaN;
const fmt=x=>Number.isFinite(x)?x.toPrecision(5):'—';
function rows(text,fn){return text.trim()?text.trim().split(/\n/).map(l=>fn(l.split(',').map(v=>v.trim()))):[];}
function options(v){
 return {methodId:v.methodId,modulusMPa:num(v.modulus),poisson:num(v.poisson),count:num(v.count),algorithm:v.algorithm,unloadedBasis:v.unloadedBasis,massComplete:v.massComplete,
 nodeMassesKg:rows(v.masses,a=>({nodeId:a.length===2?a[0]:'',massKg:num(a[1]??'')})),
 ...(v.methodId==='response-spectrum-3d'?{spectrum:{axis:v.axis,method:v.combination,dampingRatio:num(v.damping),source:v.source,ordinate:'PSEUDO_ACCELERATION',units:'mm/s2',points:rows(v.points,a=>({periodSec:num(a.length===2?a[0]:''),accelerationMmS2:num(a[1]??'')}))}}:{})};
}
export function PtsDynamicDiagnosticPanel(){
 const revision=useAnalysisStore(s=>s.analysisRevision),archive=useAnalysisStore(s=>s.archivedSourceSketch),engineSettings=useAppStore(s=>s.engineeringDefaults);
 const [v,setV]=useState(initial),[out,setOut]=useState(null),[busy,setBusy]=useState(false),controller=useRef(null);
 const clear=()=>{controller.current?.abort();controller.current=null;setBusy(false);setOut(null);};
 useEffect(()=>{clear();return ()=>controller.current?.abort();},[revision,archive,engineSettings]);
 const change=(key,value)=>{clear();setV(prev=>({...prev,[key]:value}));};
 const input=(key,label,type='text')=><label className="block">{label}<input className="ws-input w-full" data-testid={'pts-dynamic-'+key} type={type} step="any" value={v[key]} onChange={e=>change(key,e.target.value)}/></label>;
 const select=(key,label,choices)=><label className="block">{label}<select className="ws-input w-full" data-testid={'pts-dynamic-'+key} value={v[key]} onChange={e=>change(key,e.target.value)}><option value="">Select…</option>{choices.map(([key,text])=><option key={key} value={key}>{text}</option>)}</select></label>;
 const check=(key,label)=><label className="block"><input type="checkbox" data-testid={'pts-dynamic-'+key} checked={v[key]} onChange={e=>change(key,e.target.checked)}/> {label}</label>;
 const area=(key,label,placeholder)=><label className="block">{label}<textarea className="ws-input w-full" data-testid={'pts-dynamic-'+key} rows={3} placeholder={placeholder} value={v[key]} onChange={e=>change(key,e.target.value)}/></label>;
 async function run(){
  clear();const c=new AbortController();controller.current=c;setBusy(true);
  const result=await runPtsCalcDynamicDiagnostic({readState:useAnalysisStore.getState,readEngineeringSettings:()=>useAppStore.getState().getResolvedEngineeringSettings(),options:options(v),signal:c.signal});
  if(controller.current===c&&!c.signal.aborted){setOut(result);setBusy(false);controller.current=null;}
 }
 const modal=out?.diagnostic?.modal,spectrum=out?.diagnostic?.spectrum;
 return <details className="ws-card p-3 text-xs space-y-2" data-testid="pts-dynamic-panel">
 <summary className="font-semibold cursor-pointer">PTS dynamic diagnostic (independent)</summary>
 <p>Unloaded linear straight-pipe diagnostic only. Full matching authored archive, fixed anchors, explicit properties and mass. Not native Modes, design acceptance or engineering release.</p>
 {select('methodId','Method',[['modal-frame-3d','Modal'],['response-spectrum-3d','Directional response spectrum']])}
 {input('modulus','Elastic modulus (MPa)','number')}{input('poisson','Poisson ratio','number')}{input('count','Mode count (1–12)','number')}
 {select('algorithm','Modal algorithm',[['dense','Dense'],['sparse','Sparse']])}
 {check('unloadedBasis','Confirm diagnostic unloaded zero-pressure, no contact/prestress basis')}
 {area('masses','Translational point masses: node ID, kg (one row each; blank = none)','N4, 10')}
 {check('massComplete','Confirm complete distributed and point mass inventory')}
 {v.methodId==='response-spectrum-3d'&&<>
 {select('axis','Excitation axis',[['X','X'],['Y','Y'],['Z','Z']])}{select('combination','Modal combination',[['SRSS','SRSS'],['CQC','CQC']])}
 {input('damping','Damping ratio (fraction)','number')}{input('source','Curve source')}
 {area('points','Period (s), pseudo-acceleration (mm/s²); one pair per line','0, 1000\n1, 1000')}
 </>}
 <div className="flex gap-2"><button className="ws-btn" data-testid="pts-dynamic-run" disabled={busy} onClick={run}>Run diagnostic</button>{busy&&<button className="ws-btn" onClick={clear}>Cancel</button>}</div>
 {busy&&<p role="status">Running separate diagnostic worker…</p>}
 {out&&<section data-testid="pts-dynamic-result"><p role="status">{out.status} — DIAGNOSTIC ONLY</p>{out.message&&<p>{out.message}</p>}
 {modal&&<><p>Total mass (kg): {fmt(modal.totalMassKg)}. Effective mass fractions X/Y/Z: {modal.effectiveMassFraction.map(fmt).join(' / ')}.</p><p>{modal.massClosure}; {modal.independentMAC}</p>
 <div className="overflow-x-auto"><table><thead><tr>{['Mode','Hz','Residual','qᵀKq','qᵀMq','Rayleigh','Mass X/Y/Z (kg)'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{modal.modes.map(m=><tr key={m.mode}>{[m.mode,fmt(m.frequencyHz),fmt(m.residual),fmt(m.quadratic.stiffness),fmt(m.quadratic.mass),fmt(m.rayleighEigenvalue),m.participation.map(p=>fmt(p.effectiveMassKg)).join(' / ')].map((x,i)=><td key={i}>{x}</td>)}</tr>)}</tbody></table></div></>}
 {spectrum&&<><p>{spectrum.axis} · {spectrum.method} · damping {spectrum.dampingRatio}. Component envelopes, not simultaneous signed loads.</p>
 <p>Covered modes {spectrum.coveredModes.length}; effective mass {fmt(spectrum.effectiveMassKg)} kg. No missing mass correction or directional combination.</p>
 <details><summary>Node displacement magnitudes (mm / rad)</summary>{Object.entries(spectrum.combinedNodeMagnitude).map(([id,a])=><p key={id}>{id}: {a.map(fmt).join(' / ')}</p>)}</details>
 <details><summary>Member local component magnitudes (N / Nmm)</summary>{Object.entries(spectrum.combinedMemberLocalForceMagnitude).map(([id,x])=><p key={id}>{id}: {x.absoluteLocalEndForce.map(fmt).join(' / ')}</p>)}</details></>}
 </section>}
 </details>;
}
