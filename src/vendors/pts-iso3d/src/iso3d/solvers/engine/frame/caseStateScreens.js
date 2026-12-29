// Physical state screening, independent of edition-specific stress utilization.
// All output derives from achieved solver states; physical owner IDs are stable
// across direct physical integration and the reference frame mesh.
const finite=Number.isFinite,peak=rows=>rows.filter(r=>finite(r.value)).reduce((a,b)=>!a||b.value>a.value?b:a,null);
function sourcePeak(stationByChild,e,value,childPositionMm,side){
 const interval=stationByChild.get(e.id);
 if(!interval||!finite(childPositionMm)||!(e.lengthMm>0))return {value,childId:e.id,childPositionMm,stationMm:null,side:null};
 const t=childPositionMm/e.lengthMm;
 return {value,childId:e.id,childPositionMm,stationMm:interval.startMm+(interval.endMm-interval.startMm)*(interval.reversed?1-t:t),side:interval.reversed?({LEFT:'RIGHT',RIGHT:'LEFT'}[side]??side):side};
}
function knownFluid(m){return m&&finite(m.fluidKg)&&m.fluidBasis!=='UNAVAILABLE'&&m.fluidBasis!=='CASE_VOLUME_UNAVAILABLE'&&!(m.inputIssues??[]).some(x=>x.startsWith('FLUID_'))?m.fluidKg:null;}
export function caseStateScreens(frame,geometry,definition={}){
 const category=definition.category??'OPERATING',r=frame?.results;
 if(!['OPERATING','HYDROTEST'].includes(category)||!r?.nodeResults)return null;
 const physical=!!r.memberResults,rows=Object.create(null);
 for(const source of geometry.segments??[]){
  const id=source.id,record=physical?r.memberResults[id]:null,component=r.componentResults?.[id];
  const mapping=r.componentMesh?.[id]??component;
  const stationByChild=new Map((mapping?.stations??[]).map(s=>[s.childId,s]));
  const childIds=mapping?.children??[id];
  const missingChildren=physical?(!record?[id]:[]):childIds.filter(k=>!r.elementResults?.[k]&&!r.rigidResults?.[k]);
  const elastic=physical?(record&&!record.recovery?.member?.rigid?[record]:[]):childIds.map(k=>r.elementResults?.[k]).filter(Boolean);
  const rigid=source.type==='RIGID'||source.meta?.rigid===true;
  const children=physical?[record?.input?.mass]:childIds.map(k=>r.elementResults?.[k]?.mass??r.rigidResults?.[k]?.mass);
  const fluidParts=children.map(knownFluid),fluidKg=children.length&&fluidParts.every(finite)?fluidParts.reduce((s,v)=>s+v,0):null;
  const mechanical=peak(elastic.map(e=>physical?{value:e.nominalMaxEquivalentStressMPa,childId:id,stationMm:e.extrema?.quantities?.nominalEquivalentStressMPa?.max?.stationMm,side:e.extrema?.quantities?.nominalEquivalentStressMPa?.max?.side}:sourcePeak(stationByChild,e,e.nominalMaxEquivalentStressMPa,e.governingPositionMm,e.sectionRecovery?.governing?.side)));
  const pressures=elastic.map(e=>physical?e.input?.pressure:e.pressure);
  const combinedRows=elastic.map(e=>physical?{value:e.extrema?.quantities?.pressureCombinedVMMPa?.max?.value,childId:id,stationMm:e.extrema?.quantities?.pressureCombinedVMMPa?.max?.stationMm,side:e.extrema?.quantities?.pressureCombinedVMMPa?.max?.side}:sourcePeak(stationByChild,e,e.pressureCombinedPeak?.result?.governing?.vonMisesMPa,e.pressureCombinedPeak?.positionMm,e.pressureCombinedPeak?.side));
  const combined=!missingChildren.length&&combinedRows.length&&combinedRows.every(x=>finite(x.value))?peak(combinedRows):null;
  const zero=pressures.length>0&&pressures.every(p=>p?.internalMPa===0&&p?.externalMPa===0),family=rigid?'RIGID':source.meta?.arc?'ELBOW':String(source.type??'PIPE').toUpperCase();
  const pressurePeak=combined??(zero&&!missingChildren.length?mechanical:null);
  const warnings=[];
  const assessment=r.rigidResults?.[id]?.sectionAssessment;
  if(rigid){
   if(!assessment?.bodyComplete)warnings.push('Rigid body coverage incomplete. Review root and hotspot checks.');
  }
  else if(!pressurePeak)warnings.push('Combined pressure stress unavailable for this physical member; mechanical stress retained.');
  if(family!=='PIPE'&&!rigid)warnings.push('Local section screen only; fitting shell/junction stress not established.');
  if(missingChildren.length)warnings.push('Source member recovery incomplete; known mechanical stress is a subtotal screen, not a complete governing result. Missing: '+missingChildren.join(', '));
  if(!physical&&children.some(x=>!x))warnings.push('Source member child recovery incomplete; mass subtotal cannot establish complete fluid mass.');
  if(fluidKg===null)warnings.push('Fluid mass not fully established.');
  if(r.missingThermalMembers?.length)warnings.push('Requested thermal state unavailable; achieved mechanical state only.');
  if(category==='HYDROTEST'&&definition.settings?.fluidDensityOverrideKgM3==null)warnings.push('Hydrotest fluid density not explicitly overridden in this case; inherited mass basis shown.');
  rows[id]={id,category,family,nominalMechanicalVMMPa:mechanical?.value??null,nominalPressureCombinedVMMPa:pressurePeak?.value??null,mechanicalPeak:mechanical,pressurePeak,fluidKg,
   pressureStates:pressures.map(p=>p?{internalMPa:p.internalMPa,externalMPa:p.externalMPa,axialBasis:p.axialBasis,axialMembraneMPa:p.axialMembraneMPa}:null),
   recoveryCoverage:{expected:physical?1:childIds.length,missing:missingChildren,complete:!missingChildren.length},...(assessment?{sectionAssessment:assessment}:{}),basis:rigid?(assessment?.basis??'RIGID_LOAD_TRANSFER_ONLY'):family==='PIPE'?'NOMINAL_CIRCULAR_SECTION':'NOMINAL_LOCAL_SECTION_ONLY',status:assessment?.status==='FAILED'?'FAILED':warnings.length||frame.status!=='CALCULATED'?'PARTIAL':'CALCULATED',warnings,codeCompliance:'NOT_ASSESSED'};
 }
 return {category,rows,knownMassKg:r.totalMassKg??null,pressureBasis:'ACHIEVED_STATE',status:Object.values(rows).some(x=>x.status==='FAILED')?'FAILED':Object.keys(rows).length&&Object.values(rows).every(x=>x.status==='CALCULATED')?'CALCULATED':'PARTIAL'};
}
