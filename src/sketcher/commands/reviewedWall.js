// ISO04B: explicit member GC3D screening wall, not source corrosion authority
// or a B31 code-check section. No global defaults or silent source override.
import {resolveEffectivePipeSection} from '../../core/solvers/gc3d/GC3DCalcEngine.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
const finite=Number.isFinite,num=x=>typeof x==='number'||typeof x==='string'&&x.trim()?Number(x):NaN;
const section=p=>[p.pipe?.od_mm??p.od_mm,p.pipe?.wall_mm??p.wall_mm];
const allowed=s=>['PIPE','TUBE'].includes(s?.properties?.type??s?.type)&&!s?.properties?.sourceElbowArc&&!s?.properties?.editedElbowArc&&!s?.properties?.componentLengthBasis&&!s?.properties?.componentMechanicsReview;
const locked=s=>s.manualLock||s.properties?.manualLock||s.properties?.locked;
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function calculate(od,wall,ca,mill){
 if(![od,wall,ca,mill].every(finite)||!(od>2*wall&&wall>0&&ca>=0&&mill>=0&&mill<100))return null;
 const r=resolveEffectivePipeSection({od_in:od/25.4,wt_in:wall/25.4,length_in:1,corrosionAllowance_in:ca/25.4,millTolerance_pct:mill});
 return r.ok?r.effectiveWallIn*25.4:null;
}
export function reviewedWallEvidence(p={}){
 const r=p.reviewedGc3dWall;if(!r)return null;
 const [od,wall]=section(p),result=calculate(od,wall,r.corrosion_mm,r.millTolerance_pct);
 const valid=r.basis==='USER_REVIEWED_GC3D_SCREEN_ONLY'&&exact(r.section_mm,[od,wall])&&finite(r.effectiveWall_mm)&&result!==null&&Math.abs(result-r.effectiveWall_mm)<1e-10;
 return {...r,effectiveWall_mm:valid?result:null,valid};
}
export function previewReviewedWall(s,id,input){
 const m=s.segments.find(e=>e.id===id);if(s.interactionMode!=='edit'||!m||!allowed(m)||locked(m))return null;
 const p=m.properties??{};let review=null;if(input!==null){
  const [od,wall]=section(p),corrosion_mm=num(input.corrosion_mm),millTolerance_pct=num(input.millTolerance_pct),effectiveWall_mm=calculate(od,wall,corrosion_mm,millTolerance_pct);
  if(effectiveWall_mm===null)return null;
  review={basis:'USER_REVIEWED_GC3D_SCREEN_ONLY',section_mm:[od,wall],corrosion_mm,millTolerance_pct,effectiveWall_mm};
 }
 if(exact(p.reviewedGc3dWall??null,review))return null;
 return {id,input:input===null?null:{...input},review,from:p.reviewedGc3dWall??null,base:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitReviewedWall(s,p){
 if(!p||p.base!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.selectedSegmentId!==p.id)return null;
 const q=previewReviewedWall(s,p.id,p.input);if(!q||!exact(q.review,p.review))return null;const m=s.segments.find(e=>e.id===p.id),properties={...m.properties};
 if(q.review)properties.reviewedGc3dWall=q.review;else delete properties.reviewedGc3dWall;
 const tx=multiSpanTransaction(s,[{id:m.id,segments:[{...m,properties}]}]);return tx?{...tx,selectedSegmentId:m.id}:null;
}
// Calc local section/edit staleness: compare live numeric inputs as well as
// the retained review receipt. Do not treat a stale raw receipt as authority.
export function calcReviewedWallHold(m,method){
 const p=m.rawProperties??{},r=p.reviewedGc3dWall;if(!r)return null;
 const e=reviewedWallEvidence(p);
 if(!e?.valid||![m.od_in,m.wt_in,m.corrosionAllowance_in,m.millTolerance_pct].every(finite)||Math.abs(m.od_in*25.4-r.section_mm[0])>1e-8||Math.abs(m.wt_in*25.4-r.section_mm[1])>1e-8||Math.abs(m.corrosionAllowance_in*25.4-r.corrosion_mm)>1e-8||m.millTolerance_pct!==r.millTolerance_pct)return m.id+': reviewed GC3D wall is stale or live dimensions/allowance differ. Review in Sketcher and resend.';
 if(method!=='PER_LEG')return m.id+': reviewed local corrosion/mill basis is for GC3D per-leg screening only; other stress methods require separate review.';
 return null;
}
