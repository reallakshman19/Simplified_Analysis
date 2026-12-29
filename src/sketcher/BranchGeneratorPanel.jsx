import React,{useEffect,useRef,useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {hostPipeSection,previewGeneratedBranch,branchPreviewCurrent,commitGeneratedBranch} from './commands/generateCatalogueBranch.js';
import {lookupNormalizedComponent} from './masterDb/normalizedComponentLookup.js';
import {numericNps} from './masterDb/normalizedFlangeLookup.js';
import {stationWitness} from './commands/routeStation.js';
const num=v=>v.trim()?Number(v):NaN;
const xyz=v=>v.map(x=>x.toFixed(3)).join(' / ');
export function BranchGeneratorPanel({intent,onGhost}){
 const id=useSketchStore(s=>s.selectedSegmentId),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),
  epoch=useSketchStore(s=>s.interactionEpoch),revision=useSketchStore(s=>s.modelRevision),tool=useSketchStore(s=>s.activeTool),mode=useSketchStore(s=>s.interactionMode);
 const host=segments.find(x=>x.id===id),spec=hostPipeSection(host);
 const [open,setOpen]=useState(false),[family,setFamily]=useState('TEE_STRAIGHT'),[datum,setDatum]=useState('start'),[distance,setDistance]=useState(''),
  [size,setSize]=useState(''),[schedule,setSchedule]=useState(''),[ref,setRef]=useState('Y'),[angle,setAngle]=useState('0'),[tail,setTail]=useState('1000'),
  [oletDatum,setOletDatum]=useState(''),[result,setResult]=useState(null),[pipe,setPipe]=useState(null),[plan,setPlan]=useState(null),[message,setMessage]=useState('');
 const generation=useRef(0),lastIntent=useRef(0);
 useEffect(()=>{
   const s=useSketchStore.getState(),w=s.selectedStation?.segmentId===id?stationWitness(s,id,{hit:s.selectedStation.hit}):null;
   generation.current++;setResult(null);setPipe(null);setPlan(null);setMessage('');
   setDatum('start');setDistance(w?String(Number(w.distanceMm.toFixed(6))):'');
   setSize(spec?String(spec.nps):'');setSchedule(spec?.schedule??'');setFamily('TEE_STRAIGHT');setOletDatum('');
 },[id,revision,epoch]); // model and selection bind every request
 useEffect(()=>{if(intent!==lastIntent.current){lastIntent.current=intent;setOpen(true);}},[intent]);
 useEffect(()=>{onGhost(plan);return()=>onGhost(null);},[plan,onGhost]);
 useEffect(()=>{if(plan&&!branchPreviewCurrent(useSketchStore.getState(),plan))setPlan(null);},[nodes,segments,epoch,revision,tool,mode,id,plan]);
 if(!id)return null;
 const change=(setter,{lookup=false}={})=>e=>{
   setter(e.target.value);setPlan(null);setMessage('');
   if(lookup){generation.current++;setResult(null);setPipe(null);}
 };
 const lookup=async()=>{
   const token=++generation.current;setResult(null);setPipe(null);setPlan(null);
   if(!spec){setMessage('Host pipe requires explicit NPS, OD, wall, DN and schedule.');return;}
   const branchNps=family==='TEE_STRAIGHT'?spec.nps:numericNps(size),branchSchedule=family==='TEE_STRAIGHT'?spec.schedule:schedule.trim().toUpperCase();
   if(!(branchNps>0)||!branchSchedule){setMessage('Enter explicit branch NPS and schedule.');return;}
   const q=family==='OLET_WELDOLET'?{componentType:family,nps:branchNps,schedule:branchSchedule}:{componentType:family,nps:spec.nps,schedule:spec.schedule,...(family==='TEE_REDUCING'?{branchNps}:{})};
   setMessage('Finding exact approved fitting and pipe records...');
   try{
     const [r,p]=await Promise.all([lookupNormalizedComponent(q),lookupNormalizedComponent({componentType:'PIPE',nps:branchNps,schedule:branchSchedule})]);
     if(token!==generation.current)return;
     setResult(r);setPipe(p);setMessage(r&&p?'Exact fitting and pipe records found. Review station, direction and remaining lengths.':'No unique exact fitting and branch pipe record. Geometry unchanged.');
   }catch(e){if(token===generation.current)setMessage('Catalogue lookup failed: '+e.message);}
 };
 const review=()=>{
   const p=previewGeneratedBranch(useSketchStore.getState(),id,{distanceMm:num(distance),datum,reference:ref,angleDeg:num(angle),tailMm:num(tail),oletDatum},result,pipe);
   if(!p.ok){setPlan(null);setMessage(p.message);return;}
   setPlan(p);setMessage('Physical branch preview only; model unchanged.');
 };
 const apply=()=>{
   const tx=commitGeneratedBranch(useSketchStore.getState(),plan);
   if(!tx){setPlan(null);setMessage('Preview stale. Review again.');return;}
   useSketchStore.setState(tx);setPlan(null);setMessage('Branch and all fitting ports committed as one undoable edit.');
 };
 return <details data-testid="sketcher-branch-generator" open={open} onToggle={e=>setOpen(e.currentTarget.open)} className="ws-card p-2 space-y-2 text-xs">
   <summary className="cursor-pointer font-semibold">Generate physical branch</summary>
   {!spec?<p>Requires an explicitly sized straight host pipe.</p>:<>
     <p>Host {id}: NPS {spec.nps}, {spec.schedule}, OD {spec.od} mm, wall {spec.wall} mm.</p>
     <label className="block">Fitting family<select aria-label="Branch fitting family" className="ws-input w-full" value={family} onChange={change(setFamily,{lookup:true})}><option value="TEE_STRAIGHT">Equal tee</option><option value="TEE_REDUCING">Reducing tee</option><option value="OLET_WELDOLET">Weldolet (reviewed geometry)</option></select></label>
     {family!=='TEE_STRAIGHT'&&<>
       <label className="block">Branch NPS<input aria-label="Generated branch NPS" className="ws-input w-full" value={size} onChange={change(setSize,{lookup:true})}/></label>
       <label className="block">Branch schedule<input aria-label="Generated branch schedule" className="ws-input w-full" value={schedule} onChange={change(setSchedule,{lookup:true})}/></label>
     </>}
     <button className="ws-btn ws-btn-sm" onClick={lookup}>Find branch records</button>
     {result&&pipe&&<div data-testid="branch-record-receipt" className="text-slate-300 break-words">
       <div>Fitting: {result.row.id} · {result.row.c2e_mm??result.row.height_mm} mm · branch C2E {result.row.branchC2e_mm??'reviewed datum'}</div>
       <div>Pipe: NPS {pipe.query.nps} · OD {pipe.row.od_mm} · wall {pipe.row.wall_mm} mm · {pipe.query.schedule}</div>
       <details><summary>Source identities</summary><div>{result.source}</div><div>{pipe.source}</div></details>
     </div>}
     {family==='OLET_WELDOLET'&&<label className="block">OLET height datum<select aria-label="Branch OLET datum" className="ws-input w-full" value={oletDatum} onChange={change(setOletDatum)}><option value="">Review source height datum</option><option value="HOST_OD_SURFACE_TO_PORT">Confirmed host OD surface → branch port</option></select></label>}
     <label className="block">Station datum<select aria-label="Branch station datum" className="ws-input w-full" value={datum} onChange={change(setDatum)}><option value="start">From host start</option><option value="end">From host end</option></select></label>
     <label className="block">Exact station (mm)<input aria-label="Branch station mm" className="ws-input w-full" value={distance} onChange={change(setDistance)} inputMode="decimal"/></label>
     <label className="block">Perpendicular reference (projected)<select aria-label="Branch reference axis" className="ws-input w-full" value={ref} onChange={change(setRef)}>{['X','Y','Z','-X','-Y','-Z'].map(x=><option key={x}>{x}</option>)}</select></label>
     <label className="block">Clock rotation about host start → end (°)<input aria-label="Branch rotation degrees" className="ws-input w-full" value={angle} onChange={change(setAngle)} inputMode="decimal"/></label>
     <label className="block">Exposed straight branch after fitting port (mm)<input aria-label="Branch exposed length mm" className="ws-input w-full" value={tail} onChange={change(setTail)} inputMode="decimal"/></label>
     <button className="ws-btn ws-btn-sm" onClick={review}>Preview generated branch</button>
     {plan&&<div data-testid="generated-branch-preview" className="rounded border border-cyan-500 p-2 space-y-1">
       <strong>Review physical branch · preview only</strong>
       <div>Center XYZ: {xyz(plan.summary.center)} mm</div>
       <div>Direction: {xyz(plan.summary.direction)}</div>
       <div>Run cut each end: {plan.summary.runCutMm.toFixed(3)} mm · retained {plan.summary.runRemainingMm.map(x=>x.toFixed(3)).join(' / ')} mm</div>
       <div>Branch center-to-port: {plan.summary.branchCutMm.toFixed(3)} mm · exposed {plan.summary.tailMm.toFixed(3)} mm</div>
       {plan.summary.ports.map(p=><div key={p.id}>{p.role} port · {xyz(p.xyz)} mm</div>)}
       <div>Exposed free end XYZ: {xyz(plan.summary.branchEnd)} mm</div>
       <div>Clearance: {plan.summary.clearance.checked} straight sections checked; {plan.summary.clearance.minimumGapMm===null?'no unrelated sized straight spans':plan.summary.clearance.minimumGapMm.toFixed(3)+' mm minimum gap'}. Other bodies unverified: {plan.summary.clearance.unknownMemberIds.length}. No full 3D clash or mechanical qualification.</div>
       <p>Branch material, mass and operating properties require review; no guessed values.</p>
       <button data-testid="apply-generated-branch" className="ws-btn ws-btn-sm ws-btn-primary" onClick={apply}>Apply generated branch</button>
       <button className="ws-btn ws-btn-sm" onClick={()=>{setPlan(null);setMessage('Preview cancelled.');}}>Cancel generated branch</button>
     </div>}
   </>}
   <div role="status">{message}</div>
 </details>;
}
