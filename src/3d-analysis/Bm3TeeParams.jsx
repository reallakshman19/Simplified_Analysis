import {useState} from 'react';
import {bm3TeeForSelectedCode,isReviewedWeldingTee,normalizeTeeReviewOverride} from './model/teeReviewSettings.js';
const axes=['RX','RY','RZ'];
const label=(t,a)=>t.rotationalSprings_NmmPerRad?.[a]??(a==='RY'?t.spring_NmmPerRad:null);
export function Bm3TeeParams({job,reviewOverrides,onReviewOverrides}){
 const tees=(job.project.mechanicalInputs?.tees??[]).filter(isReviewedWeldingTee);
 if(!tees.length)return null;
 return <details><summary>Welding tee settings · {tees.length}</summary>
 <p>Recorded replay values are not necessarily explicit input values. Edits apply to all reviewed cases of this source.</p>
 {tees.map(t=><TeeEditor key={job.expectedDigest+':'+job.importToken+':'+t.branchId} job={job} tee={t} reviewOverrides={reviewOverrides} onReviewOverrides={onReviewOverrides}/>)}</details>;
}
function TeeEditor({job,tee,reviewOverrides,onReviewOverrides}){
 const codeTee=bm3TeeForSelectedCode(tee,job.project.edition);
 const all=reviewOverrides?.teeOverrides??[];
 const prior=all.find(t=>t.identity.branchId===tee.branchId);
 const [error,setError]=useState('');
 const apply=(event)=>{
  event.preventDefault();
  const f=new FormData(event.currentTarget),g=f.get('geometry'),dist=Number(f.get('distance'));
  const l=Math.hypot(...tee.offsetMm);
  try{
   const geometry=g==='CENTERLINE'?{mode:g}:g==='OFFSET'?{mode:g,vectorMm:tee.offsetMm.map(x=>x/l*dist)}:undefined;
   if(g==='OFFSET'&&(!Number.isFinite(dist)||dist<=0||!(l>0)))throw Error('Enter a positive offset in the recorded direction.');
   const rotationByAxis=Object.fromEntries(axes.flatMap(a=>{const mode=f.get(a);return mode==='RIGID'?[[a,{mode}]]:mode==='SPRING'?[[a,{mode,stiffnessNmmPerRad:Number(f.get(a+'-rate'))}]]:[];}));
   const edit=normalizeTeeReviewOverride({identity:{digest:job.expectedDigest,nodeId:tee.nodeId,branchId:tee.branchId,end:tee.end,runIds:tee.runIds},reason:f.get('reason'),geometry,rotationByAxis});
   write(edit);
  }catch(e){setError(e.message);}
 };
 const write=edit=>{
  const next={...reviewOverrides}, retained=all.filter(t=>t.identity.branchId!==tee.branchId);
  if(edit)retained.push(edit);
  if(retained.length)next.teeOverrides=retained;else delete next.teeOverrides;
  setError('');onReviewOverrides(Object.keys(next).length?next:null);
 };
 return <fieldset><legend>{tee.nodeId} · {tee.branchId} {tee.end}</legend>
 <p>Recorded replay: {Math.hypot(...tee.offsetMm).toFixed(3)} mm; {axes.map(a=>a+': '+(label(tee,a)==null?'no finite spring recorded':label(tee,a)+' N·mm/rad')).join(' · ')}.</p>
 {codeTee!==tee&&<p>Appendix D: no generated arm or finite junction springs. The recorded radius is not a source offset.</p>}
 {prior&&<p>Active review: {prior.geometry?.mode??'code baseline geometry'}{prior.geometry?.vectorMm?' '+Math.hypot(...prior.geometry.vectorMm)+' mm':''}; {axes.map(a=>a+': '+(prior.rotationByAxis[a]?.mode??'recorded')+(prior.rotationByAxis[a]?.stiffnessNmmPerRad!=null?' '+prior.rotationByAxis[a].stiffnessNmmPerRad+' N·mm/rad':'')).join(' · ')}. Re-run to apply.</p>}
 <form key={JSON.stringify(prior??null)} onSubmit={apply}>
 <label>Geometry <select name="geometry" defaultValue={prior?.geometry?.mode??'RECORDED'}><option value="RECORDED">Use code baseline</option><option value="CENTERLINE">Explicit centerline (0 mm)</option><option value="OFFSET">Reviewed offset</option></select></label>
 <label>Offset (mm, recorded direction) <input name="distance" type="number" min="0" step="any" defaultValue={prior?.geometry?.vectorMm?Math.hypot(...prior.geometry.vectorMm):''}/></label>
 {axes.map(a=><div key={a}><label>{a} <select name={a} defaultValue={prior?.rotationByAxis?.[a]?.mode??'RECORDED'}><option value="RECORDED">Recorded</option><option value="RIGID">Rigid</option><option value="SPRING">Finite spring</option></select></label>
 <label>{a} spring (N·mm/rad) <input name={a+'-rate'} type="number" min="0" step="any" defaultValue={prior?.rotationByAxis?.[a]?.stiffnessNmmPerRad??''}/></label></div>)}
 <label>Reason <input name="reason" maxLength={500} defaultValue={prior?.reason??''}/></label>
 <button type="submit">Apply tee settings</button> <button type="button" onClick={()=>write(null)}>Restore code baseline</button>
 {error&&<p role="alert">{error}</p>}</form></fieldset>;
}
