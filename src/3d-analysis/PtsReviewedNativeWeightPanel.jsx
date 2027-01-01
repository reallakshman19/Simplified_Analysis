import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useAnalysisStore} from './AnalysisStore.js';
import {useAppStore} from '../store/appStore.js';
import {downloadTextFile} from '../core/pcfx/pcfxFileUtils.js';
import {reviewablePtsNativeWeight,prepareReviewedPtsNativeWeight,runReviewedPtsNativeWeight} from './run/ptsReviewedNativeWeight.js';
const blank=()=>({densityKgM3:'',modulusMPa:'',poisson:'',gravityMmS2:'',materialBasis:'',anchorId:'',confirmFixedAnchor:false,confirmFreeTerminal:false,confirmDryProcess:false});
const numeric=['densityKgM3','modulusMPa','poisson','gravityMmS2'];
const draftOf=p=>p?Object.fromEntries(Object.entries(p.inputs).map(([k,v])=>[k,numeric.includes(k)?String(v):v])):blank();
const inputsOf=d=>({...d,...Object.fromEntries(numeric.map(k=>[k,d[k].trim()===''?NaN:Number(d[k])]))});
const fmt=v=>Number.isFinite(v)?v.toPrecision(10):'—';
const failure=message=>({status:'NOT_QUALIFIED',message});
export function PtsReviewedNativeWeightPanel(){
 const rev=useAnalysisStore(s=>s.analysisRevision),archive=useAnalysisStore(s=>s.archivedSourceSketch),saved=useAnalysisStore(s=>s.reviewedPtsNativeWeightProfile),eng=useAppStore(s=>s.engineeringDefaults);
 const witness=useMemo(()=>reviewablePtsNativeWeight(useAnalysisStore.getState()),[rev,archive]);
 const [draft,setDraft]=useState(()=>draftOf(saved)),[preview,setPreview]=useState(null),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[note,setNote]=useState('');
 const job=useRef(null),generation=useRef(0),draftRef=useRef(draft);draftRef.current=draft;
 const clear=()=>{generation.current++;job.current?.abort();job.current=null;setBusy(false);setPreview(null);setResult(null);};
 useEffect(()=>{clear();return()=>{generation.current++;job.current?.abort();};},[rev,archive,eng]);
 useEffect(()=>{clear();setDraft(draftOf(saved));setNote(saved?'Saved reviewed inputs loaded; verify against the current source before running.':'');},[saved]);
 const update=(k,v)=>{clear();setNote('');setDraft(d=>({...d,[k]:v}));};
 const settings=()=>useAppStore.getState().getResolvedEngineeringSettings();
 async function review(){
  clear();const g=generation.current,input=inputsOf(draft),s=useAnalysisStore.getState(),r=await prepareReviewedPtsNativeWeight(s,input,settings());
  if(g!==generation.current||draftRef.current!==draft)return;
  if(r.status==='READY'&&saved&&(saved.sourceSha256!==r.profile.sourceSha256||JSON.stringify(saved.inputs)===JSON.stringify(r.profile.inputs)&&saved.bindingSha256!==r.profile.bindingSha256)){setPreview(failure('Saved review hash differs from the original source or reviewed inputs. Clear saved review and explicitly review the current source.'));return;}
  setPreview(r);
 }
 async function save(){
  if(preview?.status!=='READY')return;
  const p=preview.profile,g=generation.current,current=await prepareReviewedPtsNativeWeight(useAnalysisStore.getState(),inputsOf(draft),settings());
  if(g!==generation.current)return;
  if(current.status!=='READY'||current.profile.bindingSha256!==p.bindingSha256){setPreview(failure('Source changed before save; review again.'));return;}
  useAnalysisStore.setState({reviewedPtsNativeWeightProfile:p});
 }
 async function execute(){
  if(preview?.status!=='READY')return;
  const p=preview.profile,c=new AbortController();job.current?.abort();job.current=c;setBusy(true);setResult(null);
  const r=await runReviewedPtsNativeWeight({readState:useAnalysisStore.getState,readEngineeringSettings:settings,profile:p,signal:c.signal});
  if(job.current===c&&!c.signal.aborted){setResult(r);setBusy(false);job.current=null;}
 }
 const field=(k,label,type='number')=><label>{label}<input className="ws-input w-full" data-testid={'reviewed-pts-'+k} value={draft[k]} type={type} step="any" onChange={e=>update(k,e.target.value)}/></label>;
 const check=(k,label)=><label className="flex gap-1"><input data-testid={'reviewed-pts-'+k} type="checkbox" checked={draft[k]} onChange={e=>update(k,e.target.checked)}/>{label}</label>;
 return <section data-testid="pts-reviewed-native-weight" className="p-2 grid gap-2 text-xs">
  <strong>Reviewed PTS native transfer · straight-pipe gravity</strong>
  <p>Ordinary 3D Calc remains HOLD. A separately reviewed linear elastic gravity diagnostic only; no design/code approval. Original material identity and source bytes are preserved. Enter physical constants with a documented basis, not an assumed material grade.</p>
  {witness.status!=='READY'?<p role="status" data-testid="reviewed-pts-source-witness">{witness.status} · {witness.message}</p>:<>
   <p data-testid="reviewed-pts-source-witness">Exact source: anchor {witness.anchor} ({witness.anchorSourceId}) · fixed X/Y/Z/RX/RY/RZ; free terminal {witness.terminal}. Material: {witness.sourceMaterial}. {witness.memberRows.length} straight span(s).</p>
   <div className="overflow-x-auto"><table className="w-full"><thead><tr><th>Member / ends</th><th>L / OD / wall mm</th><th>Explicit source process</th><th>Source physical properties</th></tr></thead><tbody>
   {witness.memberRows.map(r=><tr key={r.id}><td>{r.id} · {r.start} → {r.end}</td><td>{fmt(r.lengthMm)} / {fmt(r.diameter)} / {fmt(r.wall)}</td><td>Install {r.sourceProcess.installationF} °F; operate {r.sourceProcess.operatingF} °F; internal/external {r.sourceProcess.internalMPa}/{r.sourceProcess.externalMPa} MPa; fluid {r.sourceProcess.fluidDensityKgM3} kg/m³; insulation {r.sourceProcess.insulationMm} mm / {r.sourceProcess.insulationDensityKgM3} kg/m³</td><td>Density {r.sourceProcess.sourceDensityKgM3??'not supplied'}; E {r.sourceProcess.sourceModulusMPa??'not supplied'}; ν {r.sourceProcess.sourcePoisson??'not supplied'}</td></tr>)}</tbody></table></div>
   {field('materialBasis','Reviewed material property reference / basis','text')}
   {field('densityKgM3','Metal density (kg/m³)')}
   {field('modulusMPa','Elastic modulus E (MPa)')}
   {field('poisson','Poisson ratio')}
   {field('gravityMmS2','Gravity magnitude (mm/s²) · acts −Z')}
   <label>Review exact source anchor<select data-testid="reviewed-pts-anchorId" className="ws-input w-full" value={draft.anchorId} onChange={e=>update('anchorId',e.target.value)}><option value="">Select explicit fixed station</option><option value={witness.anchor}>{witness.anchor} · {witness.anchorSourceId}</option></select></label>
   {check('confirmFixedAnchor','Confirm this source anchor fixes all six global DOFs, without gap, spring or movement.')}
   {check('confirmFreeTerminal','Confirm free terminal and no other supports, point loads, fittings or masses in this review.')}
   {check('confirmDryProcess','Confirm displayed source process: equal install/operating temperature, zero internal/external gauge pressure, dry and uninsulated; no additional loads.')}
   <button className="ws-btn" data-testid="reviewed-pts-review" onClick={review}>Review exact PTS source inputs</button>
   {preview&&<div role="status" data-testid="reviewed-pts-preview"><strong>{preview.status}</strong> · {preview.message??'Exact source and reviewed physical inputs bound.'}{preview.profile&&<><div className="break-all">Source SHA-256: {preview.profile.sourceSha256}</div><div className="break-all">Review SHA-256: {preview.profile.bindingSha256}</div></>}</div>}
   <div className="flex gap-1 flex-wrap"><button className="ws-btn" data-testid="reviewed-pts-save" disabled={preview?.status!=='READY'} onClick={save}>Save reviewed inputs to project</button><button className="ws-btn" data-testid="reviewed-pts-run" disabled={preview?.status!=='READY'||busy} onClick={execute}>Run reviewed source gravity</button>{busy&&<button className="ws-btn" onClick={clear}>Cancel</button>}</div>
  </>}
  {saved&&<button className="ws-btn" onClick={()=>useAnalysisStore.setState({reviewedPtsNativeWeightProfile:null})}>Clear saved review inputs</button>}
  {note&&<p role="status" data-testid="reviewed-pts-note">{note}</p>}
  {result&&<section data-testid="reviewed-pts-result"><strong>{result.status} · DIAGNOSTIC ONLY</strong>{result.message&&<p>{result.message}</p>}{result.sourceReview&&<>
   <p>Mass {fmt(result.sourceReview.independentMassKg)} kg. Independent anchor reaction [N, Nmm] {result.sourceReview.independentAnchorWrench.map(fmt).join(' / ')}. Engineering/code approval withheld.</p>
   {Object.entries(result.result.results.nodeResults).map(([id,n])=><p key={id}>{id}: reaction [N, Nmm] {n.reaction.map(fmt).join(' / ')}; displacement [mm, rad] {n.displacement.map(fmt).join(' / ')}</p>)}
   <button className="ws-btn" data-testid="reviewed-pts-export" onClick={()=>downloadTextFile('pts-reviewed-native-weight-DIAGNOSTIC.json',JSON.stringify(result,null,2)+'\n','application/json')}>Export signed diagnostic JSON</button>
  </>}</section>}
 </section>;
}
