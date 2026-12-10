import {recoverPhysicalStation} from './recovery.js';
import {physicalCodeAssessment} from './physicalCodeAssessment.js';
import {physicalSection} from './physicalMember.js';
const finite=Number.isFinite,sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
function geometryKey(r){const m=r.recovery.member,s=m.section;return JSON.stringify([r.recovery.a,r.recovery.b,m.arc??null,m.rigid??false,s?{OD:s.OD,wall:s.wall,A:s.A,I:s.I,J:s.J,end:s.end}:null]);}
export function physicalRange(definition,cases,sources=[],baseSettings={}){
 const a=cases[definition.from]?.frame,b=cases[definition.to]?.frame,records={},warnings=[];
 if(!a?.results?.nodeResults||!b?.results?.nodeResults)return {id:definition.id,status:'UNDEFINED',members:records,warnings:['Both solved endpoint cases required.']};
 const cold=a.results.memberResults,hot=b.results.memberResults,byId=new Map(sources.map(s=>[s.id,s]));
 if(Object.keys(cold).length!==Object.keys(hot).length||Object.keys(cold).some(id=>!hot[id]||geometryKey(cold[id])!==geometryKey(hot[id])))return {id:definition.id,status:'UNDEFINED',members:records,warnings:['Range requires identical physical route and section ownership.']};
 for(const [id,h] of Object.entries(hot)){
  const c=cold[id],m=h.recovery.member,positions=[...new Set([...c.stations,...h.stations].map(s=>s.stationMm))].sort((x,y)=>x-y);
  const stations=positions.flatMap(s=>['LEFT','RIGHT'].filter(side=>side==='RIGHT'||[...c.stations,...h.stations].some(p=>p.stationMm===s&&p.side==='LEFT')).map(side=>{
   const x=recoverPhysicalStation(c,s,side),y=recoverPhysicalStation(h,s,side),forceN=sub(y.forceN,x.forceN),momentNmm=sub(y.momentNmm,x.momentNmm),axialN=dot(forceN,y.localAxes[0]),torsionNmm=dot(momentNmm,y.localAxes[0]),bendingNmm=Math.hypot(dot(momentNmm,y.localAxes[1]),dot(momentNmm,y.localAxes[2]));
   const p=m.rigid?null:physicalSection(m,s/h.lengthMm),stressMPa=p?.OD?Math.hypot(Math.abs(axialN/p.A)+bendingNmm*p.OD/(2*p.I),Math.sqrt(3)*torsionNmm*p.OD/(2*p.J)):null;
   return {stationMm:s,side,forceN,momentNmm,axialN,torsionNmm,bendingNmm,stressMPa,displacementMm:sub(y.displacement,x.displacement),rotationRad:sub(y.rotation,x.rotation)};
  }));
  const peak=stations.map(s=>s.stressMPa).filter(finite);
  if(JSON.stringify(c.input?.pressure)!==JSON.stringify(h.input?.pressure))warnings.push(id+': pressure state changes; this is a total mechanical force range, not a displacement-only range.');
  const source=byId.get(id),settings={...cases[definition.to]?.effectiveSettings,...(definition.settings??{}),codeEdition:definition.settings?.codeEdition??baseSettings.codeEdition??cases[definition.to]?.effectiveSettings?.codeEdition};
  let codeStress=null;try{codeStress=source?physicalCodeAssessment({record:h,coldRecord:c,source,settings,coldSettings:cases[definition.from]?.effectiveSettings,category:'DISPLACEMENT_RANGE',definition,complete:a.status==='CALCULATED'&&b.status==='CALCULATED'&&!a.results.missingThermalMembers?.length&&!b.results.missingThermalMembers?.length}):null;}catch(e){warnings.push(id+': optional code range assessment unavailable: '+e.message);}
  records[id]={stations,stressMPa:peak.length?Math.max(...peak):null,ratio:null,codeStress,status:codeStress?.status??'PARTIAL',basis:'SAMPLED_SIGNED_FORCE_RANGE_NOMINAL_VM'};
 }
 return {id:definition.id,from:definition.from,to:definition.to,status:Object.values(records).some(m=>m.status==='FAILED')?'FAILED':'PARTIAL',members:records,warnings:[...warnings,'Nominal range and optional edition-specific equation are separate; numerical extrema are not certified bounds.']};
}
