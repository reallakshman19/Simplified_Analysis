// Share B31.3 equation and applicability with the reference solver; recover
// actual signed physical wrenches without assembling a frame or artificial mesh.
import {evaluateB313Member} from '../frame/codeStress.js';
import {physicalRecoveryBasis,sectionAt} from './recovery.js';
import {straightPipePressureDesign} from '../props/pressureDesign.js';
const finite=Number.isFinite;
const diff=(a,b)=>a-b;
function memberInput(r,s){return {type:s.type,propertyTrace:r.input?.material,lengthMm:r.lengthMm,E_MPa:r.recovery.member.section?.E,bendFactors:r.input?.fitting?.factors,recoverySection:{odMm:r.recovery.member.section?.OD,nominalWallMm:r.input?.section?.nominalWall??s.thickness,taper:r.recovery.member.section?.end??null}};}
function pressureBasis(r,settings,s){const p=r.input?.pressure;return {pressureMPa:p?.internalMPa??settings.pressureMPa??s.meta?.pressureMPa,externalMPa:p?.externalMPa,pressureAxialBasis:p?p.axialMembraneMPa===null?null:['MEMBRANE_ONLY','CLOSED_END_EXTENSION'].includes(p.axialBasis)?'MEMBRANE':p.axialBasis==='AXIAL_INCLUDED_IN_FRAME'?'ALREADY_IN_FRAME':p.axialBasis==='OPEN_END'?'OPEN_END':null:settings.pressureAxialBasis??s.meta?.pressureAxialBasis};}
function peakFrom(r,c,opts){const a=physicalRecoveryBasis(r),b=c?physicalRecoveryBasis(c):null;if(!a||c&&!b)return null;
 const L=r.lengthMm,steps=opts.extremaIntervals??24,tol=opts.extremaStationTolerance??1e-8;if(!Number.isInteger(steps)||steps<4||steps>512||!finite(tol)||tol<=0||tol>=.1)throw Error('Invalid code recovery search options');
 return ({section,factors,axialOffsetN})=>{const {A,Z}=section,{axial,inPlane,outOfPlane,torsion}=factors;
 const evaluate=(s,side='RIGHT')=>{const x=sectionAt(a.el,a.w,s,side),y=b?sectionAt(b.el,b.w,s,side):null,read=k=>diff(x[k],y?.[k]??0),Sa=axial*(read('axialN')+axialOffsetN)/A,Sb=Math.hypot(outOfPlane*read('bendingYNmm'),inPlane*read('bendingZNmm'))/Z,St=torsion*read('torsionNmm')/(2*Z);return {positionMm:s,side,Sa,Sb,St,stressMPa:Math.hypot(Math.abs(Sa)+Sb,2*St)};};
 const cuts=[...new Set([0,L,...a.el.points.map(p=>p.stationMm),...(b?.el.points??[]).map(p=>p.stationMm)])].sort((x,y)=>x-y);let peak=null;const accept=x=>{if(!peak||x.stressMPa>peak.stressMPa)peak=x;};
 for(const p of cuts){accept(evaluate(p,'LEFT'));accept(evaluate(p,'RIGHT'));}
 for(let j=1;j<cuts.length;j++){const lo=cuts[j-1],hi=cuts[j],samples=Array.from({length:steps+1},(_,i)=>evaluate(lo+(hi-lo)*i/steps,i===steps?'LEFT':'RIGHT'));samples.forEach(accept);
  for(let i=1;i<steps;i++){if(samples[i].stressMPa<samples[i-1].stressMPa||samples[i].stressMPa<samples[i+1].stressMPa||samples[i].stressMPa===samples[i-1].stressMPa&&samples[i].stressMPa===samples[i+1].stressMPa)continue;
   let x=samples[i-1].positionMm,y=samples[i+1].positionMm;for(let k=0;k<80&&y-x>tol*L;k++){const u=x+(y-x)/3,v=y-(y-x)/3;if(evaluate(u).stressMPa<evaluate(v).stressMPa)x=u;else y=v;}accept(evaluate((x+y)/2));}}
 return {...peak,recoveryBasis:'NUMERICAL_CONTINUOUS_PHYSICAL_SECTION_SEARCH',certifiedBound:false};};
}
export function physicalCodeAssessment({record,source,settings={},category,coldRecord,coldSettings={},definition={},complete=true}){
 if(!settings.codeEdition||settings.codeEdition==='SCREENING'||!record?.recovery?.member?.section||record.recovery.member.rigid)return null;
 const p=pressureBasis(record,settings,source),range=category==='DISPLACEMENT_RANGE',cp=coldRecord?pressureBasis(coldRecord,coldSettings,source):null;
 const same=!range||!!cp&&JSON.stringify(p)===JSON.stringify(cp)&&JSON.stringify(settings.pressureSurfaces??[])===JSON.stringify(coldSettings.pressureSurfaces??[]);
 const callback=peakFrom(record,coldRecord,settings.flexibilityOptions??{});if(!callback)return null;
 return evaluateB313Member({member:memberInput(record,source),source,settings,category,pressureMPa:p.pressureMPa,pressureAxialBasis:p.pressureAxialBasis,coldMember:coldRecord?memberInput(coldRecord,source):null,complete:complete&&same&&!(p.externalMPa>0)&&p.pressureAxialBasis!=='OPEN_END',displacementOnly:definition.displacementOnly===true&&same,occasionalIncludesSustained:definition.occasionalIncludesSustained===true,recoverPeak:callback});
}
export function physicalCaseAssessments(frame,sources,settings,definition){
 const records={};if(!frame?.results?.nodeResults||(!settings.codeEdition||settings.codeEdition==='SCREENING')&&!definition.pressureDesign)return records;
 for(const s of sources){const r=frame.results.memberResults?.[s.id];if(!r)continue;const category=definition.category??'OPERATING',p=pressureBasis(r,settings,s),codeStress=physicalCodeAssessment({record:r,source:s,settings,category,definition,complete:frame.status==='CALCULATED'&&frame.results.thermalLoadBasis!=='MECHANICAL_ONLY_MISSING_THERMAL'&&(r.recovery.member.thermalStrain??0)===(r.input?.pressure?.extensionStrain??0)});
 const straight=String(s.type??'PIPE').toUpperCase()==='PIPE'&&!s.meta?.arc,pressureDesign=straight&&definition.pressureDesign?straightPipePressureDesign({...definition.pressureDesign,pressureMPa:p.pressureMPa,odMm:r.recovery.member.section?.OD,nominalWallMm:r.input?.section?.nominalWall??s.thickness}):null;
 if(!codeStress&&!pressureDesign)continue;
 const status=codeStress?.status==='FAILED'||pressureDesign?.status==='FAILED'?'FAILED':codeStress?.status==='PARTIAL'||pressureDesign&&pressureDesign.status!=='PASSED'?'PARTIAL':'CALCULATED';
 records[s.id]={category,codeStress,pressureDesign,status};
 }
 return records;
}
