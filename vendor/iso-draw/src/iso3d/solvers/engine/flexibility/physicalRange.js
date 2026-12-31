import {recoverPhysicalStation,physicalRecoveryBasis,sectionAt} from './recovery.js';
import {searchSectionPeak} from './sectionPeak.js';
import {physicalCodeAssessment} from './physicalCodeAssessment.js';
import {physicalSection} from './physicalMember.js';
import {nominalRangePressure} from '../frame/nominalRangePressure.js';
import {physicalNominalRequest,nominalAssessmentRecord} from './physicalNominalAssessment.js';
const finite=Number.isFinite,sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
function geometryKey(r){const m=r.recovery.member,s=m.section;return JSON.stringify([r.recovery.a,r.recovery.b,m.arc??null,m.rigid??false,s?{OD:s.OD,wall:s.wall,A:s.A,I:s.I,J:s.J,end:s.end}:null]);}
export function physicalRange(definition,cases,sources=[],baseSettings={}){
 const a=cases[definition.from]?.frame,b=cases[definition.to]?.frame,records={},warnings=[];
 if(!a?.results?.nodeResults||!b?.results?.nodeResults)return {id:definition.id,status:'UNDEFINED',members:records,warnings:['Both solved endpoint cases required.']};
 const cold=a.results.memberResults,hot=b.results.memberResults,byId=new Map(sources.map(s=>[s.id,s]));
 if(Object.keys(cold).length!==Object.keys(hot).length||Object.keys(cold).some(id=>!hot[id]||geometryKey(cold[id])!==geometryKey(hot[id])))return {id:definition.id,status:'UNDEFINED',members:records,warnings:['Range requires identical physical route and section ownership.']};
 for(const [id,h] of Object.entries(hot)){
  const c=cold[id],m=h.recovery.member,positions=[...new Set([...c.stations,...h.stations].map(s=>s.stationMm))].sort((x,y)=>x-y);
  const source=byId.get(id),settings={...cases[definition.to]?.effectiveSettings,...(definition.settings??{}),codeEdition:definition.settings?.codeEdition??baseSettings.codeEdition??cases[definition.to]?.effectiveSettings?.codeEdition};
  function difference(x,y,s,side){
   const forceN=sub(y.forceN,x.forceN),momentNmm=sub(y.momentNmm,x.momentNmm),axialN=dot(forceN,y.localAxes[0]),torsionNmm=dot(momentNmm,y.localAxes[0]),bendingNmm=Math.hypot(dot(momentNmm,y.localAxes[1]),dot(momentNmm,y.localAxes[2]));
   const p=m.rigid||m.junction?null:physicalSection(m,s/h.lengthMm),stressMPa=p?.OD?Math.hypot(Math.abs(axialN/p.A)+bendingNmm*p.OD/(2*p.I),Math.sqrt(3)*torsionNmm*p.OD/(2*p.J)):null;
   return {stationMm:s,side,forceN,momentNmm,axialN,torsionNmm,bendingNmm,stressMPa};
  }
  function recover(s,side){
   const x=recoverPhysicalStation(c,s,side),y=recoverPhysicalStation(h,s,side);
   return {...difference(x,y,s,side),displacementMm:sub(y.displacement,x.displacement),rotationRad:sub(y.rotation,x.rotation)};
  }
  const leftCuts=new Set([...c.stations,...h.stations].filter(p=>p.side==='LEFT').map(p=>p.stationMm));
  const stations=positions.flatMap(s=>(leftCuts.has(s)?['LEFT','RIGHT']:['RIGHT']).map(side=>recover(s,side)));
  let governing=stations.filter(s=>finite(s.stressMPa)).reduce((a,b)=>!a||b.stressMPa>a.stressMPa?b:a,null),search=null;
  const cb=physicalRecoveryBasis(c),hb=physicalRecoveryBasis(h);
  if(!m.rigid&&!m.junction&&cb&&hb&&h.lengthMm>0){
   const cuts=[...cb.el.points,...hb.el.points].map(p=>p.stationMm);
   // Search only forces and section properties; integrate displacement once at
   // the governing station rather than at every numerical trial.
   search=searchSectionPeak({lengthMm:h.lengthMm,cuts,options:settings.flexibilityOptions??baseSettings.flexibilityOptions??{},evaluate:(s,side)=>difference(sectionAt(cb.el,cb.w,s,side),sectionAt(hb.el,hb.w,s,side),s,side)});
   if(search.peak&&(!governing||search.peak.stressMPa>governing.stressMPa)){
    governing=recover(search.peak.stationMm,search.peak.side);
    if(!stations.some(s=>s.stationMm===governing.stationMm&&s.side===governing.side))stations.push(governing);
    stations.sort((a,b)=>a.stationMm-b.stationMm||a.side.localeCompare(b.side));
   }
  }
  const pressure=nominalRangePressure(c.input?.pressure,h.input?.pressure,cases[definition.from]?.effectiveSettings,cases[definition.to]?.effectiveSettings),pressureChanged=pressure.state==='CHANGED';
  if(pressureChanged)warnings.push(id+': pressure state changes; this is a total mechanical force range, not a displacement-only range.');
  let codeStress=null;try{codeStress=source?physicalCodeAssessment({record:h,coldRecord:c,source,settings,coldSettings:cases[definition.from]?.effectiveSettings,category:'DISPLACEMENT_RANGE',definition,complete:a.status==='CALCULATED'&&b.status==='CALCULATED'&&!a.results.missingThermalMembers?.length&&!b.results.missingThermalMembers?.length}):null;}catch(e){warnings.push(id+': optional code range assessment unavailable: '+e.message);}
  const nominal=nominalAssessmentRecord(physicalNominalRequest(source,{...definition,category:'DISPLACEMENT_RANGE'}),governing?{stressMPa:governing.stressMPa,positionMm:governing.stationMm,side:governing.side}:null,[...(a.status!=='CALCULATED'||b.status!=='CALCULATED'||a.results.missingThermalMembers?.length||b.results.missingThermalMembers?.length?['Endpoint equilibrium or requested thermal recovery incomplete.']:[]),...pressure.warnings,...(!search?['Continuous elastic member range recovery unavailable.']:[])],'NUMERICAL_SIGNED_FORCE_RANGE_NOMINAL_VM');
  const status=codeStress?.status==='FAILED'||nominal?.status==='FAILED'?'FAILED':codeStress?.status==='PARTIAL'||nominal?.status==='PARTIAL'?'PARTIAL':codeStress?.status??nominal?.status??'PARTIAL';
  records[id]={...nominal,nominalPressureBasis:pressure,stations,governing,stressMPa:governing?.stressMPa??null,ratio:nominal?.ratio??null,codeStress,status,basis:search?'NUMERICAL_SIGNED_FORCE_RANGE_NOMINAL_VM':'SAMPLED_SIGNED_FORCE_RANGE_NOMINAL_VM',rangeSearch:search?{intervalsPerLoadRegion:search.intervalsPerLoadRegion,stationTolerance:search.stationTolerance,evaluations:search.evaluations,certifiedBound:false}:null};
 }
 return {id:definition.id,from:definition.from,to:definition.to,status:Object.values(records).some(m=>m.status==='FAILED')?'FAILED':Object.keys(records).length&&Object.values(records).every(m=>m.status==='CALCULATED'&&m.allowableSource)?'CALCULATED':'PARTIAL',members:records,warnings:[...warnings,'Nominal range and optional edition-specific equation are separate; numerical extrema are not certified bounds.']};
}
