// Explicit fixed-density member input, not an automatic per-case fluid model.
import {reviewWaterState} from './physicalInputScreen.js';
import {analysisProperties} from '../adapters/analysisProperties.js';
import {multiSpanTransaction} from '../commands/multiSpanTransaction.js';
const number=x=>typeof x==='number'||typeof x==='string'&&x.trim()?Number(x):NaN,finite=Number.isFinite;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const allowed=m=>['PIPE','TUBE'].includes(m?.properties?.type??m?.type)&&!m?.manualLock&&!m?.properties?.manualLock&&!m?.properties?.locked&&!m?.properties?.sourceElbowArc&&!m?.properties?.editedElbowArc&&!m?.properties?.componentMechanicsReview&&!m?.properties?.componentLengthBasis&&!m?.properties?.calc3dRigid;
export function reviewedWaterEvidence(p={}){
 const r=p.reviewedWaterDensity;if(!r)return null;
 const a=analysisProperties(p),value=reviewWaterState(r.inputs),calc=value.calculation,ambient=number(r.ambientMPa),g=a.designPressure_barg,T=a.designTemperature_C;
 const valid=r.basis==='EXPLICIT_FIXED_DENSITY_ALL_NATIVE_CASES'&&r.confirmAllCases===true&&calc&&finite(ambient)&&ambient>0&&finite(g)&&finite(T)&&Math.abs(ambient+g/10-calc.absoluteMPa)<1e-9&&Math.abs(T-calc.temperatureC)<1e-9&&same(r.calculation,calc)&&a.fluidDensity_kg_m3===calc.densityKgM3;
 return {...r,valid:!!valid};
}
export function previewWaterAssignment(s,id,input,ambientMPa,confirmAllCases){
 const m=s.segments.find(x=>x.id===id);if(s.interactionMode!=='edit'||s.sourceModel||!allowed(m)||confirmAllCases!==true)return null;
 const p=m.properties,a=analysisProperties(p),result=reviewWaterState(input),calc=result.calculation,ambient=number(ambientMPa);
 if(!calc||!finite(ambient)||ambient<=0||!finite(a.designPressure_barg)||!finite(a.designTemperature_C)||Math.abs(ambient+a.designPressure_barg/10-calc.absoluteMPa)>1e-9||Math.abs(a.designTemperature_C-calc.temperatureC)>1e-9)return null;
 const review={basis:'EXPLICIT_FIXED_DENSITY_ALL_NATIVE_CASES',confirmAllCases:true,ambientMPa:ambient,inputs:{...input},calculation:calc};
 const next={...p,contents:{...p.contents,fluidDensity_kg_m3:calc.densityKgM3},fluidDensity_kg_m3:calc.densityKgM3,reviewedWaterDensity:review};
 if(!reviewedWaterEvidence(next)?.valid)return null;
 return {id,input:{...input},ambientMPa:ambient,review,before:a.fluidDensity_kg_m3??null,after:calc.densityKgM3,base:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitWaterAssignment(s,p){
 if(!p||p.base!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.selectedSegmentId!==p.id)return null;
 const q=previewWaterAssignment(s,p.id,p.input,p.ambientMPa,true);if(!q||!same(q.review,p.review))return null;
 const m=s.segments.find(x=>x.id===p.id),properties={...m.properties,contents:{...m.properties.contents,fluidDensity_kg_m3:q.after},fluidDensity_kg_m3:q.after,reviewedWaterDensity:q.review};
 const tx=multiSpanTransaction(s,[{id:m.id,segments:[{...m,properties}]}]);return tx?{...tx,selectedSegmentId:m.id}:null;
}
export function calcWaterDensityHold(m,archived=null){
 const p=m.rawProperties??{},r=p.reviewedWaterDensity;if(!r&&!archived)return null;
 const live=reviewedWaterEvidence(p);
 if(!live?.valid||(archived&&!same(archived,r))||m.fluidDensity_kg_m3!==r.calculation.densityKgM3||m.designTemperature_C!==r.calculation.temperatureC||!finite(m.designPressure_barg)||Math.abs(m.designPressure_barg/10+r.ambientMPa-r.calculation.absoluteMPa)>1e-9)
  return m.id+': reviewed IF97 fixed density is stale or differs from live state. Review in Sketcher and resend.';
 return null;
}
