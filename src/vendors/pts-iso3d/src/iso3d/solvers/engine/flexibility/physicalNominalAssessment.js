// Explicitly requested nominal screening; not an edition-specific code equation.
import {nominalPressureIdentity} from '../frame/nominalRangePressure.js';
import {physicalRecoveryBasis,sectionAt} from './recovery.js';
import {searchSectionPeak} from './sectionPeak.js';
const finite=Number.isFinite;
export function physicalNominalRequest(source,definition){
 const category=definition.category??'OPERATING',local=source?.meta?.allowablesMPa?.[category];
 return {category,allowableMPa:local??definition.allowableMPa,allowableSource:local!=null?'MEMBER_CATEGORY_INPUT':'CASE_INPUT',requested:local!=null||definition.allowableMPa!=null};
}
export function nominalAssessmentRecord(request,peak,warnings=[],basis='NUMERICAL_CONTINUOUS_NOMINAL_SCREEN'){
 if(!request.requested)return null;
 const {category,allowableMPa,allowableSource}=request,stressMPa=finite(peak?.stressMPa)?peak.stressMPa:null;
 const ratio=finite(allowableMPa)&&allowableMPa>0&&stressMPa!=null?stressMPa/allowableMPa:null,status=ratio!=null&&ratio>1?'FAILED':ratio==null||warnings.length?'PARTIAL':'CALCULATED';
 return {category,stressMPa,allowableMPa:allowableMPa??null,allowableSource,ratio,positionMm:peak?.positionMm??null,side:peak?.side??null,basis,stressMeasure:basis==='NUMERICAL_SIGNED_FORCE_RANGE_NOMINAL_VM'?'SIGNED_FORCE_RANGE_VM':['OPERATING','HYDROTEST'].includes(category)?'NOMINAL_VM':['SUSTAINED','OCCASIONAL'].includes(category)?'NOMINAL_LONGITUDINAL':null,certifiedBound:false,status,nominalStatus:status,nominalWarnings:[...new Set(warnings)],warnings:[...new Set(warnings)]};
}
export function physicalNominalAssessment(record,source,settings,definition,frame){
 const request=physicalNominalRequest(source,definition);if(!request.requested)return null;
 const warnings=[],p=record?.input?.pressure,category=request.category,assess=(peak,issues)=>({...nominalAssessmentRecord(request,peak,issues),nominalPressureBasis:nominalPressureIdentity(p,settings)}),operating=['OPERATING','HYDROTEST'].includes(category);
 if(!finite(request.allowableMPa)||request.allowableMPa<=0)warnings.push('Explicit positive nominal allowable required.');
 if(frame.status!=='CALCULATED'||frame.results?.missingThermalMembers?.length)warnings.push('Physical equilibrium or requested thermal load incomplete.');
 const base=physicalRecoveryBasis(record);
 if(!base||base.el.m.rigid||!base.el.m.section)return assess(null,[...warnings,'Elastic member recovery unavailable; no local stress inferred.']);
 if(!['OPERATING','HYDROTEST','SUSTAINED','OCCASIONAL'].includes(category))return assess(null,[...warnings,'Category requires separate endpoint or applicable code assessment.']);
 const P=p?.internalMPa??settings.pressureMPa??definition.pressureMPa??source.meta?.pressureMPa;
 if(!finite(P)||P<0)warnings.push('Internal pressure not supplied or invalid; mechanical stress only.');
 if(p?.externalMPa>0)warnings.push('External pressure assessment incomplete.');
 if(P>0&&(!p||!finite(p.axialMembraneMPa)||p.axialBasis==='OPEN_END'||base.el.m.section.end))warnings.push('Applicable pressure and axial ownership recovery incomplete.');
 if(operating){
  const quantities=record.extrema?.quantities??{},combined=quantities.pressureCombinedVMMPa?.max,mechanical=quantities.nominalEquivalentStressMPa?.max;
  if(P>0&&!finite(combined?.value))warnings.push('Pressure-combined continuous stress unavailable.');
  const peak=finite(combined?.value)?combined:mechanical;
  return assess(peak?{stressMPa:peak.value,positionMm:peak.stationMm,side:peak.side}:null,warnings);
 }
 const straight=String(source.type??'PIPE').toUpperCase()==='PIPE'&&!source.meta?.arc&&!base.el.m.arc&&!base.el.m.section.end;
 const {peak}=searchSectionPeak({lengthMm:record.lengthMm,cuts:base.el.points.map(x=>x.stationMm),options:settings.flexibilityOptions??{},evaluate:(s,side)=>{
  const x=sectionAt(base.el,base.w,s,side),b=x.intensifiedBendingMPa??(straight?x.nominalBendingMPa:null),z=x.sectionZ;
  if(!finite(b)||!finite(z)||z<=0||!finite(x.nominalAxialMPa))return null;
  const axial=x.nominalAxialMPa+(p?.axialMembraneMPa??0);
  return {stressMPa:Math.hypot(Math.abs(axial)+b,x.torsionNmm/z),positionMm:s,side};
 }});
 if(!peak)warnings.push('Directional bending factors or physical section recovery unavailable.');
 return assess(peak,warnings);
}
