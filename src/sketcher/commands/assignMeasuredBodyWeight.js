import {measuredBodyMass} from './revolvedVolume.js';
// Explicit engineering decision: measured material section represents the
// complete component metal body. Preserve prior weight and citation.
export function assignMeasuredBodyWeight(properties,length,density,confirmation){
 const p=properties.authoredRevolvedProfile;
 if(!confirmation||!p||!Number.isFinite(length)||Math.abs(length-p.lengthMm)>1e-6*Math.max(1,p.lengthMm))return null;
 const m=measuredBodyMass(p,density);if(!m)return null;
 return {...properties,componentWeight_kg:m.massKg,component:{...properties.component,componentWeight_kg:m.massKg,weightIncludesBody:true},massKg:m.massKg,massBasis:'MEASURED_COMPLETE_COMPONENT_BODY',measuredBodyWeight:{...m,priorMassKg:properties.massKg??null,priorMassBasis:properties.massBasis??null,priorComponentWeight_kg:properties.componentWeight_kg??null,priorComponent:properties.component??null}};
}
export function clearMeasuredBodyWeight(properties){
 const m=properties.measuredBodyWeight;if(!m)return properties;
 const next={...properties};delete next.measuredBodyWeight;
 if(m.priorMassKg==null)delete next.massKg;else next.massKg=m.priorMassKg;
 if(m.priorMassBasis==null)delete next.massBasis;else next.massBasis=m.priorMassBasis;
 if(m.priorComponentWeight_kg==null)delete next.componentWeight_kg;else next.componentWeight_kg=m.priorComponentWeight_kg;
 if(m.priorComponent==null)delete next.component;else next.component=m.priorComponent;
 return next;
}
