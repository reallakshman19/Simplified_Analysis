import {useState} from 'react';
import {bm3TeeForSelectedCode,isReviewedWeldingTee,normalizeTeeReviewOverride} from './model/teeReviewSettings.js';
const axes=['RX','RY','RZ'];
const label=(t,a)=>t.rotationalSprings_NmmPerRad?.[a]??(a==='RY'?t.spring_NmmPerRad:null);
const mm=v=>Number.isFinite(Math.hypot(...(v??[NaN])))?Number(Math.hypot(...v).toFixed(3))+' mm':'Unavailable';
export function Bm3TeeParams({job,reviewOverrides,onReviewOverrides,caseReceipt}){
 const tees=(job.project.mechanicalInputs?.tees??[]).filter(isReviewedWeldingTee);
 if(!tees.length)return null;
 return <details data-testid="sa-bm3-tee-params" className="mt-3 space-y-2 text-sm"><summary>Welding tee settings · {tees.length}</summary>
 <p>Edits apply to all reviewed cases of this source. A saved override does not change an existing result; run a case to apply it.</p>
 {tees.map(t=><TeeEditor key={job.expectedDigest+':'+job.importToken+':'+t.branchId} job={job} tee={t} caseReceipt={caseReceipt} reviewOverrides={reviewOverrides} onReviewOverrides={onReviewOverrides}/>)}</details>;
}
function TeeEditor({job,tee,reviewOverrides,onReviewOverrides,caseReceipt}){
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
 <TeeGeometryReadout {...{tee,codeTee,prior,caseReceipt}}/>
 <form key={JSON.stringify(prior??null)} onSubmit={apply}>
 <label>Geometry <select name="geometry" defaultValue={prior?.geometry?.mode??'RECORDED'}><option value="RECORDED">Follow selected code</option><option value="CENTERLINE">Explicit centerline (0 mm)</option><option value="OFFSET">Explicit offset (mm)</option></select></label>
 <label>Offset (mm, recorded direction) <input name="distance" type="number" min="0" step="any" defaultValue={prior?.geometry?.vectorMm?Math.hypot(...prior.geometry.vectorMm):''}/></label>
 <details><summary>Advanced: rotational stiffness</summary>
 <p>Code baseline: {axes.map(a=>a+': '+(label(codeTee,a)==null?'no finite junction spring':label(codeTee,a)+' N mm/rad')).join(' / ')}.</p>
 {axes.map(a=><div key={a}><label>{a} <select name={a} defaultValue={prior?.rotationByAxis?.[a]?.mode??'RECORDED'}><option value="RECORDED">Follow selected code</option><option value="RIGID">Rigid</option><option value="SPRING">Finite spring</option></select></label>
 <label>{a} spring (N·mm/rad) <input name={a+'-rate'} type="number" min="0" step="any" defaultValue={prior?.rotationByAxis?.[a]?.stiffnessNmmPerRad??''}/></label></div>)}
 </details>
 <label>Reason <input name="reason" maxLength={500} defaultValue={prior?.reason??''}/></label>
 <button type="submit">Apply tee settings</button> <button type="button" onClick={()=>write(null)}>Restore code baseline</button>
 {error&&<p role="alert">{error}</p>}</form></fieldset>;
}

// Only a receipt for the current import and settings is supplied by the parent.
function TeeGeometryReadout({tee,codeTee,prior,caseReceipt}){
 const review=caseReceipt?.effectiveSettings?.reviewedTees?.find(t=>t.branchId===tee.branchId);
 const code=caseReceipt?.effectiveSettings?.codeTeeGeometry?.find(t=>t.branchId===tee.branchId);
 const noArm=codeTee!==tee, geometry=prior?.geometry;
 const pending=geometry?.mode==='CENTERLINE'?[0,0,0]:geometry?.vectorMm??codeTee.offsetMm;
 const receiptOffset=review?.offsetMm??code?.appliedOffsetMm;
 const basis=geometry?'explicit override':noArm?'Appendix D baseline':'selected-code geometry';
 const override=geometry?.mode==='CENTERLINE'?'Explicit centerline (0 mm)':geometry?.mode==='OFFSET'?mm(geometry.vectorMm)+' explicit offset':'Follow selected code';
 return <div data-testid="sa-bm3-tee-geometry" className="grid gap-2 sm:grid-cols-3">
  <div><strong>Source</strong><p>No explicit offset recorded.</p>
   <p>{noArm?'Recorded replay radius: ':'Code-generated arm: '}{mm(tee.offsetMm)}.</p>
   {noArm&&<p>CAESAR internal offset: unverified.</p>}</div>
  <div><strong>Override</strong><p>{override}</p>{prior&&<p>Reason: {prior.reason}</p>}</div>
  <div><strong>Applied</strong><p>{receiptOffset?mm(receiptOffset)+' in L'+caseReceipt.caseNumber:'Run case to verify'}.</p>
   <p>{receiptOffset?'Basis: ':'Next run: '+mm(pending)+', '}{basis}.</p></div>
 </div>;
}
