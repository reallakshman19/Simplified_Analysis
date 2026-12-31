import {GRAVITY_MM_S2} from '../units.js';
import {physicalRecoveryBasis} from '../flexibility/recovery.js';
// Mass audit from actual prepared solver elements, rigid COGs and nodal loads.
// No re-estimation from source catalog weights or duplicate mesh ownership.
const finite=Number.isFinite,xyz=n=>[n.x,n.y,n.z],add=(a,b)=>a.map((x,i)=>x+b[i]),mul=(a,s)=>a.map(x=>x*s),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],zero=()=>[0,0,0];
export function collectAppliedMassProperties(prepared,result,settings,source){
 const nodes=new Map(prepared.geometry.nodes.map(n=>[n.id,n])),original=new Map((source.segments??[]).map(s=>[s.id,s])),resolved=new Map(prepared.pressureGeometry.segments.map(s=>[s.id,s])),children=new Map(),groups=new Map(),warnings=[];
 for(const [id,map] of Object.entries(prepared.map))for(const child of map.children)children.set(child,id);
 const owner=id=>original.get(id)?.meta?.massOwnerId??(original.has(id)?'member:'+id:null);
 const group=(key,kind)=>{if(!groups.has(key))groups.set(key,{id:key,kind,memberIds:[],sections:[],knownMassKg:0,knownDryKg:0,fluidKg:0,insulationKg:0,unclassifiedKg:0,firstMomentKgMm:zero(),unavailableDry:false,inputIssues:[],sources:[]});return groups.get(key);};
 for(const s of source.segments??[]){const o=group(owner(s.id),'PHYSICAL_COMPONENT'),r=resolved.get(s.id)??s,m=r.meta??{};o.memberIds.push(s.id);o.sections.push({id:s.id,type:s.type,material:r.material,nps:m.nps??m.pipe?.nps??null,schedule:m.schedule??m.pipe?.schedule??null,odMm:m.pipe?.od_mm??m.od_mm??r.diameter,wallMm:m.pipe?.wall_mm??m.wall_mm??r.thickness,outletOdMm:m.outletOdMm??null,outletWallMm:m.outletWallMm??null,developedLengthMm:prepared.map[s.id]?.lengthMm??null});}
 const push=(key,kind,m,center,unclassified=false)=>{
  const o=group(key,kind),kg=m.totalKg;if(!finite(kg)||kg<0||!center?.every(finite)){warnings.push(key+': invalid applied mass or centre; excluded from audit.');return;}
  o.inputIssues.push(...(m.inputIssues??[]));o.knownMassKg+=kg;o.firstMomentKgMm=add(o.firstMomentKgMm,mul(center,kg));
  if(unclassified)o.unclassifiedKg+=kg;else{o.knownDryKg+=m.steelKg??0;o.fluidKg+=m.fluidKg??0;o.insulationKg+=m.insKg??0;o.unavailableDry ||= m.steelKg==null||m.dryMassKnown===false||m.sourceStatus==='UNAVAILABLE'||m.basis==='UNAVAILABLE';if(m.warnings?.some(w=>w.includes('fluid weight omitted')))o.unavailableFluid=true;}
  if(m.basis||m.source)o.sources.push({basis:m.basis??null,source:m.source??null,row:m.sourceRow??null});
 };
 for(const s of prepared.geometry.segments){const key=owner(children.get(s.id)??s.id)??'mesh:'+s.id,e=result.elementResults[s.id],rigid=result.rigidResults?.[s.id]?.mass;
  if(rigid){push(key,'PHYSICAL_COMPONENT',rigid,rigid.centerMm);continue;}if(!e?.mass)continue;
  const m=e.mass,a=xyz(nodes.get(s.startNodeId)),b=xyz(nodes.get(s.endNodeId)),[l,q]=m.massVariationKg??[0,0],f=m.totalKg>0?.5+(l+q)/(12*m.totalKg):.5;
  const curve=e.curveRecord?physicalRecoveryBasis(e.curveRecord):null;
  const center=curve?add(a,mul(curve.el.path.integral(curve.el.path.L),1/curve.el.path.L)):a.map((x,i)=>x+(b[i]-x)*f);
  push(key,'PHYSICAL_COMPONENT',m,center);
 }
 for(const n of prepared.geometry.nodes){const kg=settings.nodeOverrides?.[n.id]?.massKg??n.meta?.massKg??0;if(kg>0)push('node:'+n.id,'NODAL_MASS',{totalKg:kg},xyz(n),true);
  for(const p of n.meta?.componentPointMasses??[]){const key=owner(p.id),center=add(xyz(n),p.offsetMm);push(key??'point:'+n.id+':'+p.id,key?'PHYSICAL_COMPONENT':'POINT_MASS',{totalKg:p.massKg,steelKg:p.massKg,fluidKg:0,insKg:0,basis:p.basis,source:p.source},center,!key);}
 }
 for(const [id,o] of groups){const legacy=result.physicalOwnerResults?.[id];if(legacy?.unavailableMembers?.length)o.unavailableDry=true;o.inputIssues=[...new Set(o.inputIssues)];o.unavailableFluid ||= o.inputIssues.includes('FLUID_DENSITY_UNKNOWN');o.unavailableInsulation=o.inputIssues.some(x=>x.startsWith('INSULATION_'));o.assumedDry=o.inputIssues.includes('DRY_DENSITY_ASSUMED');o.count=o.kind==='PHYSICAL_COMPONENT'?1:null;o.centerMm=o.knownMassKg>0?mul(o.firstMomentKgMm,1/o.knownMassKg):null;o.dryKg=o.unavailableDry?null:o.knownDryKg;o.sources=[...new Map(o.sources.map(s=>[JSON.stringify(s),s])).values()];}
 const rows=[...groups.values()],knownMassKg=rows.reduce((s,o)=>s+o.knownMassKg,0),firstMomentKgMm=rows.reduce((s,o)=>add(s,o.firstMomentKgMm),zero()),acceleration=(settings.accelerationMmS2??[0,0,-GRAVITY_MM_S2]).map(x=>x*(result.caseMechanicalFactor??1)),gravityForceN=mul(acceleration,knownMassKg/1000),gravityMomentOriginNmm=cross(firstMomentKgMm,mul(acceleration,.001));
 for(const o of rows)o.gravityForceN=mul(acceleration,o.knownMassKg/1000);
 const deltaKg=knownMassKg-result.totalMassKg;if(Math.abs(deltaKg)>1e-9*Math.max(1,result.totalMassKg))warnings.push('Mass audit differs from solver mass by '+deltaKg+' kg.');
 if(rows.some(o=>o.unavailableFluid))warnings.push('One or more fluid mass inputs unavailable; known applied mass only.');
 if(rows.some(o=>o.unavailableInsulation))warnings.push('One or more insulation inputs unavailable; known applied mass only.');
 if(rows.some(o=>o.assumedDry))warnings.push('One or more geometric dry masses use configurable steel-density screening assumption; supply actual material density.');
 if(rows.some(o=>o.unavailableDry))warnings.push('One or more physical dry masses are unavailable or estimated; known applied mass/COG only.');
 if(rows.some(o=>o.unclassifiedKg>0))warnings.push('Nodal/standalone point masses have no dry/fluid classification.');
 return {basis:'ACTUAL_APPLIED_MESH_MASS_AND_FIRST_MOMENT',rows,knownMassKg,knownDryComponentKg:rows.reduce((s,o)=>s+o.knownDryKg,0),fluidKg:rows.reduce((s,o)=>s+o.fluidKg,0),insulationKg:rows.reduce((s,o)=>s+o.insulationKg,0),unclassifiedKg:rows.reduce((s,o)=>s+o.unclassifiedKg,0),firstMomentKgMm,accelerationMmS2:acceleration,centerMm:knownMassKg>0?mul(firstMomentKgMm,1/knownMassKg):null,gravityForceN,gravityMomentOriginNmm,solverMassKg:result.totalMassKg,deltaKg,complete:!rows.some(o=>o.unavailableDry||o.unavailableFluid||o.unavailableInsulation||o.assumedDry)&&Math.abs(deltaKg)<=1e-9*Math.max(1,result.totalMassKg),warnings};
}
export function* massScheduleCsvRows(cases={}){
 const cell=v=>v==null?'':typeof v==='number'?finite(v)?String(v):'':'"'+String(v).replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
 yield 'Case,Owner,Kind,Count,Members,Types,Material,NPS,Schedule,OD mm,Wall mm,Outlet OD mm,Outlet wall mm,Developed length mm,Known mass kg,Dry kg,Fluid kg,Insulation kg,Unclassified kg,COG X mm,COG Y mm,COG Z mm,Source,Input issues';
 for(const [id,c] of Object.entries(cases))for(const r of c.rows)yield [id,r.id,r.kind,r.count,r.memberIds.join('; '),[...new Set(r.sections.map(s=>s.type))].join('; '),[...new Set(r.sections.map(s=>s.material))].join('; '),...['nps','schedule','odMm','wallMm','outletOdMm','outletWallMm','developedLengthMm'].map(k=>r.sections.map(s=>s[k]??'').join('; ')),r.knownMassKg,r.dryKg,r.fluidKg,r.insulationKg,r.unclassifiedKg,...(r.centerMm??[null,null,null]),r.sources.map(s=>s.source??s.basis??'').join('; '),(r.inputIssues??[]).join('; ')].map(cell).join(',');
}

export function massScheduleCsv(cases={}){return [...massScheduleCsvRows(cases)].join('\r\n');}
