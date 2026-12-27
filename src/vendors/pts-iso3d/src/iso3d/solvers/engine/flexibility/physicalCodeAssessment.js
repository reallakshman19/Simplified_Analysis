// Share B31.3 equation and applicability with the reference solver; recover
// actual signed physical wrenches without assembling a frame or artificial mesh.
import {evaluateB313Member,sameDisplacementPressure} from '../frame/codeStress.js';
import {nominalRangePressure} from '../frame/nominalRangePressure.js';
import {physicalRecoveryBasis,sectionAt} from './recovery.js';
import {straightPipePressureDesign} from '../props/pressureDesign.js';
import {searchSectionPeak} from './sectionPeak.js';
import {physicalNominalRequest,physicalNominalAssessment} from './physicalNominalAssessment.js';
const finite=Number.isFinite;
const diff=(a,b)=>a-b;
function memberInput(r,s){return {type:s.type,propertyTrace:r.input?.material,lengthMm:r.lengthMm,E_MPa:r.recovery.member.section?.E,bendFactors:r.input?.fitting?.factors,recoverySection:{odMm:r.recovery.member.section?.OD,nominalWallMm:r.input?.section?.nominalWall??s.thickness,taper:r.recovery.member.section?.end??null}};}
function pressureBasis(r,settings,s){const p=r.input?.pressure;return {pressureMPa:p?.internalMPa??settings.pressureMPa??s.meta?.pressureMPa,externalMPa:p?.externalMPa,ownership:p?.axialBasis,pressureAxialBasis:p?p.axialMembraneMPa===null?null:['MEMBRANE_ONLY','CLOSED_END_EXTENSION'].includes(p.axialBasis)?'MEMBRANE':p.axialBasis==='AXIAL_INCLUDED_IN_FRAME'?'ALREADY_IN_FRAME':p.axialBasis==='OPEN_END'?'OPEN_END':null:settings.pressureAxialBasis??s.meta?.pressureAxialBasis};}
export function physicalIndexedPeak(r,c,opts){const a=physicalRecoveryBasis(r),b=c?physicalRecoveryBasis(c):null;if(!a||c&&!b)return null;
 const L=r.lengthMm;
 return ({section,factors,axialOffsetN})=>{const {A,Z}=section,{axial,inPlane,outOfPlane,torsion}=factors;
 const evaluate=(s,side='RIGHT')=>{const x=sectionAt(a.el,a.w,s,side),y=b?sectionAt(b.el,b.w,s,side):null,read=k=>diff(x[k],y?.[k]??0),Sa=axial*(read('axialN')+axialOffsetN)/A,Sb=Math.hypot(outOfPlane*read('bendingYNmm'),inPlane*read('bendingZNmm'))/Z,St=torsion*read('torsionNmm')/(2*Z);return {positionMm:s,side,Sa,Sb,St,stressMPa:Math.hypot(Math.abs(Sa)+Sb,2*St)};};
 const cuts=[...a.el.points.map(p=>p.stationMm),...(b?.el.points??[]).map(p=>p.stationMm)];
 const {peak}=searchSectionPeak({lengthMm:L,cuts,evaluate,options:opts});
 return peak?{...peak,recoveryBasis:'NUMERICAL_CONTINUOUS_PHYSICAL_SECTION_SEARCH',certifiedBound:false}:null;};
}
export function physicalCodeAssessment({record,source,settings={},category,coldRecord,coldSettings={},definition={},complete=true}){
 if(!settings.codeEdition||settings.codeEdition==='SCREENING'||!record?.recovery?.member?.section||record.recovery.member.rigid)return null;
 const p=pressureBasis(record,settings,source),range=category==='DISPLACEMENT_RANGE',cp=coldRecord?pressureBasis(coldRecord,coldSettings,source):null;
 const same=!range||sameDisplacementPressure(p,cp)&&nominalRangePressure(cp,p,coldSettings,settings).state==='UNCHANGED';
 const callback=physicalIndexedPeak(record,coldRecord,settings.flexibilityOptions??{});if(!callback)return null;
 return evaluateB313Member({member:memberInput(record,source),source,settings,category,pressureMPa:p.pressureMPa,pressureAxialBasis:p.pressureAxialBasis,coldMember:coldRecord?memberInput(coldRecord,source):null,complete:complete&&same&&(range||!(p.externalMPa>0)&&p.pressureAxialBasis!=='OPEN_END'),displacementOnly:definition.displacementOnly===true&&same,occasionalIncludesSustained:definition.occasionalIncludesSustained===true,recoverPeak:callback});
}
export function physicalCaseAssessments(frame,sources,settings,definition){
 const records={};if(!frame?.results?.nodeResults||(!settings.codeEdition||settings.codeEdition==='SCREENING')&&!definition.pressureDesign&&!sources.some(s=>physicalNominalRequest(s,definition).requested))return records;
 for(const s of sources){const r=frame.results.memberResults?.[s.id];if(!r)continue;const category=definition.category??'OPERATING',p=pressureBasis(r,settings,s),codeStress=physicalCodeAssessment({record:r,source:s,settings,category,definition,complete:frame.status==='CALCULATED'&&frame.results.thermalLoadBasis!=='MECHANICAL_ONLY_MISSING_THERMAL'&&!frame.results.missingThermalMembers?.length&&(r.recovery.member.thermalStrain??0)===(r.input?.pressure?.extensionStrain??0)});
 const straight=String(s.type??'PIPE').toUpperCase()==='PIPE'&&!s.meta?.arc,pressureDesign=straight&&definition.pressureDesign?straightPipePressureDesign({...definition.pressureDesign,pressureMPa:p.pressureMPa,odMm:r.recovery.member.section?.OD,nominalWallMm:r.input?.section?.nominalWall??s.thickness}):null;
 const nominal=physicalNominalAssessment(r,s,settings,definition,frame);
 if(!codeStress&&!pressureDesign&&!nominal)continue;
 const status=codeStress?.status==='FAILED'||pressureDesign?.status==='FAILED'||nominal?.status==='FAILED'?'FAILED':codeStress?.status==='PARTIAL'||nominal?.status==='PARTIAL'||pressureDesign&&pressureDesign.status!=='PASSED'?'PARTIAL':'CALCULATED';
 records[s.id]={...nominal,category,codeStress,pressureDesign,status};
 }
 return records;
}
