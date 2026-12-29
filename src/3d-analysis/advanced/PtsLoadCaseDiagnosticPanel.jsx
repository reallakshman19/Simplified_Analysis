import React,{useEffect,useRef,useState} from 'react';
import {useAnalysisStore} from '../AnalysisStore.js';
import {useAppStore} from '../../store/appStore.js';
import {runPtsCalcLoadCaseDiagnostic,makeNamedCaseInputProfile,namedCaseProfileCurrent} from '../run/ptsIsoLoadCaseCalcDiagnostic.js';
import {blank,newState,options} from './namedCaseInputProfile.js';
const fmt=x=>Number.isFinite(x)?x.toPrecision(5):'—';
export function PtsLoadCaseDiagnosticPanel(){
 const revision=useAnalysisStore(s=>s.analysisRevision),archive=useAnalysisStore(s=>s.archivedSourceSketch),eng=useAppStore(s=>s.engineeringDefaults);
 const profile=useAnalysisStore(s=>s.namedCaseInputProfile);
 const [v,setV]=useState(()=>profile?.draft??blank()),[out,setOut]=useState(null),[busy,setBusy]=useState(false),ctrl=useRef(null);
 const [profileNote,setProfileNote]=useState(''),draftRef=useRef(v);draftRef.current=v;
 const clear=()=>{ctrl.current?.abort();ctrl.current=null;setBusy(false);setOut(null);};
 useEffect(()=>{clear();return ()=>ctrl.current?.abort();},[revision,archive,eng]);
 useEffect(()=>{setV(profile?.draft??blank());setProfileNote(profile?'Saved input profile loaded; current model must be rechecked.':'');clear();},[profile]);
 const saveProfile=async()=>{clear();const s=useAnalysisStore.getState(),settings=useAppStore.getState().getResolvedEngineeringSettings();
  try{const p=await makeNamedCaseInputProfile(s,settings,v);if(draftRef.current!==v||!await namedCaseProfileCurrent(useAnalysisStore.getState(),useAppStore.getState().getResolvedEngineeringSettings(),p)){setProfileNote('Model changed during save; review again.');return;}useAnalysisStore.setState({namedCaseInputProfile:p});setProfileNote('Named input profile saved. Calc project Save includes inputs only.');}
  catch(e){setProfileNote(e.message);}
 };
 const change=(k,value)=>{clear();setV(x=>({...x,[k]:value}));};
 const stateChange=(i,k,value)=>{clear();setV(x=>({...x,states:x.states.map((s,j)=>i===j?{...s,[k]:value}:s)}));};
 const rangeChange=(i,k,value)=>{clear();setV(x=>({...x,ranges:x.ranges.map((r,j)=>i===j?{...r,[k]:value}:r)}));};
 const field=(label,value,update,testId,type='text')=><label className="block">{label}<input className="ws-input w-full" data-testid={testId} type={type} step="any" value={value} onChange={e=>update(e.target.value)}/></label>;
 const select=(label,value,update,testId,choices)=><label className="block">{label}<select className="ws-input w-full" data-testid={testId} value={value} onChange={e=>update(e.target.value)}><option value="">Select…</option>{choices.map(x=><option key={x} value={x}>{x}</option>)}</select></label>;
 async function run(){
  clear();const c=new AbortController();ctrl.current=c;setBusy(true);
  let inputs;try{inputs=options(v);if(profile&&JSON.stringify(profile.draft)===JSON.stringify(v)&&!await namedCaseProfileCurrent(useAnalysisStore.getState(),useAppStore.getState().getResolvedEngineeringSettings(),profile)){setOut({status:'NOT_QUALIFIED',message:'Saved profile is stale. Review and explicitly save against current model before running.'});setBusy(false);ctrl.current=null;return;}}catch{setOut({status:'NOT_QUALIFIED',message:'Overrides must be valid JSON keyed by exact current member/node IDs.'});setBusy(false);ctrl.current=null;return;}
  if(c.signal.aborted||ctrl.current!==c)return;
  const result=await runPtsCalcLoadCaseDiagnostic({readState:useAnalysisStore.getState,readEngineeringSettings:()=>useAppStore.getState().getResolvedEngineeringSettings(),options:inputs,signal:c.signal});
  if(ctrl.current===c&&!c.signal.aborted){setOut(result);setBusy(false);ctrl.current=null;}
 }
 const diag=out?.diagnostic;
 return <details className="ws-card p-3 text-xs space-y-2" data-testid="pts-case-panel">
  <summary className="font-semibold cursor-pointer">PTS named physical states (independent diagnostic)</summary>
  <p>Separate signed equilibrium states; no native case/report changes or code acceptance. Full matching source-independent archive, straight tree, fixed anchors, zero base fluid and no native case loads. External pressure fixed at zero in this bounded method.</p>
  {field('Elastic modulus MPa',v.modulus,x=>change('modulus',x),'pts-case-modulus','number')}
  {field('Poisson ratio',v.poisson,x=>change('poisson',x),'pts-case-poisson','number')}
  <label className="block"><input type="checkbox" checked={v.separateStates} data-testid="pts-case-separateStates" onChange={e=>change('separateStates',e.target.checked)}/> Confirm separate explicit total states, no unknown prestress or external pressure.</label>
  <label className="block"><input type="checkbox" checked={v.massComplete} data-testid="pts-case-massComplete" onChange={e=>change('massComplete',e.target.checked)}/> Confirm complete straight-pipe mass basis, no omitted point mass.</label>
  {v.states.map((s,i)=><fieldset className="border border-slate-700 p-2 space-y-1" key={s.id}>
   <legend>{s.id} · {s.category}</legend>
   {field('Source/basis',s.source,x=>stateChange(i,'source',x),'pts-case-'+s.id+'-source')}
   {['ax','ay','az'].map((k,j)=><React.Fragment key={k}>{field('Total acceleration '+['X','Y','Z'][j]+' (mm/s²)',s[k],x=>stateChange(i,k,x),'pts-case-'+s.id+'-'+k,'number')}</React.Fragment>)}
   {field('Uniform thermal strain (dimensionless; SUS/OCC explicitly 0)',s.strain,x=>stateChange(i,'strain',x),'pts-case-'+s.id+'-strain','number')}
   {field('Fluid density kg/m³',s.fluid,x=>stateChange(i,'fluid',x),'pts-case-'+s.id+'-fluid','number')}
   {field('Internal gauge pressure MPa',s.pressure,x=>stateChange(i,'pressure',x),'pts-case-'+s.id+'-pressure','number')}
   {select('Pressure axial ownership',s.axialBasis,x=>stateChange(i,'axialBasis',x),'pts-case-'+s.id+'-axialBasis',['CLOSED_END_EXTENSION','MEMBRANE_ONLY'])}
   <label className="block">Member override JSON (exact member IDs; thermalStrain, modulusMPa, fluidDensityKgM3; HYD fluid remains uniform)<textarea className="ws-input w-full" data-testid={'pts-case-'+s.id+'-memberOverrides'} value={s.memberOverrides} onChange={e=>stateChange(i,'memberOverrides',e.target.value)}/></label>
   <label className="block">Node override JSON (exact node IDs; loads x,y,z,rx,ry,rz in N/Nmm, all six explicit)<textarea className="ws-input w-full" data-testid={'pts-case-'+s.id+'-nodeOverrides'} value={s.nodeOverrides} onChange={e=>stateChange(i,'nodeOverrides',e.target.value)}/></label>
  </fieldset>)}
  <button className="ws-btn" disabled={v.states.length>=12} onClick={()=>change('states',[...v.states,newState(['OCC'+(v.states.length-3),'OCCASIONAL'])])}>Add occasional state</button>
  <h4>Signed range definitions (to minus from)</h4>
  {v.ranges.map((r,i)=><fieldset className="border border-slate-700 p-2" key={i}>
   {field('Range ID',r.id,x=>rangeChange(i,'id',x),'pts-case-range-'+i+'-id')}
   {select('From',r.from,x=>rangeChange(i,'from',x),'pts-case-range-'+i+'-from',v.states.map(s=>s.id))}
   {select('To',r.to,x=>rangeChange(i,'to',x),'pts-case-range-'+i+'-to',v.states.map(s=>s.id))}
   {v.ranges.length>1&&<button className="ws-btn" onClick={()=>change('ranges',v.ranges.filter((_,j)=>j!==i))}>Remove range</button>}
  </fieldset>)}
  <button className="ws-btn" disabled={v.ranges.length>=24} onClick={()=>change('ranges',[...v.ranges,{id:'',from:'',to:''}])}>Add range</button>
  <div className="flex gap-2"><button className="ws-btn" type="button" onClick={saveProfile}>Save named inputs to project</button>{profile&&<button className="ws-btn" onClick={()=>useAnalysisStore.setState({namedCaseInputProfile:null})}>Clear saved named inputs</button>}<button className="ws-btn" data-testid="pts-case-run" disabled={busy} onClick={run}>Run named-case diagnostic</button>{busy&&<button className="ws-btn" onClick={clear}>Cancel</button>}</div>
  {profileNote&&<p aria-live="polite" data-testid="pts-case-profile-note">{profileNote}</p>}
  {busy&&<p role="status">Running separate diagnostic worker…</p>}
  {out&&<section data-testid="pts-case-result"><p role="status">{out.status} — DIAGNOSTIC ONLY</p>{out.message&&<p>{out.message}</p>}
   {diag&&<><p>Component/code authority WITHHELD; allowable ratios not assessed.</p>
    <p>{Object.keys(diag.states).length} physical states · {Object.keys(diag.ranges).length} signed ranges · {diag.coverage.length} member-state coverage rows</p>
    {Object.values(diag.states).map(s=><details key={s.stateId}><summary>{s.stateId} · {fmt(s.engineMassKg)} kg · equilibrium checked</summary>
     <p>Global equilibrium [N, Nmm]: {s.globalEquilibrium.map(fmt).join(' / ')}</p>
     {Object.entries(s.nodes).map(([id,n])=><p key={id}>{id}: reaction [N, Nmm] {n.reaction.map(fmt).join(' / ')}; displacement [mm, rad] {n.displacement.map(fmt).join(' / ')}</p>)}
     {Object.entries(s.members).map(([id,m])=><p key={id}>{id}: local signed end forces [N, Nmm] {m.localEndForces.map(fmt).join(' / ')}; actual case E {fmt(m.caseProperties?.modulusMPa)} MPa, strain {fmt(m.caseProperties?.thermalStrain)}, fluid mass {fmt(m.caseProperties?.fluidMassKg)} kg</p>)}
    </details>)}
    {Object.values(diag.ranges).map(r=><details key={r.id}><summary>{r.id} · {r.from} → {r.to}</summary><p>{r.basis}</p>
     {Object.entries(r.nodes).map(([id,n])=><p key={id}>{id}: signed reaction difference {n.reaction.map(fmt).join(' / ')}; displacement difference {n.displacement.map(fmt).join(' / ')}</p>)}
     {Object.entries(r.members).map(([id,m])=><p key={id}>{id}: signed local end force difference {m.localEndForces.map(fmt).join(' / ')}</p>)}
    </details>)}
   </>}
  </section>}
 </details>;
}
