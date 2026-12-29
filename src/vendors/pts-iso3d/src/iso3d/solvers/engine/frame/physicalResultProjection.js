/**
 * Project computational station results into source-member coordinates without
 * adding duplicate elements to the mechanical result map. Curved local axes
 * remain attached to each section; rigid intervals have no fictitious stress.
 */
const best=(rows,key)=>rows.reduce((a,b)=>!a||b[key]>a[key]?b:a,null);
export function projectPhysicalSections(result,map){
 const stations=map.stations??[],sections=[],coverage=[];
 for(const station of stations){
  const e=result.elementResults[station.childId],rigid=result.rigidResults?.[station.childId];
  const interval={...station,status:e?'RECOVERED_ELASTIC':rigid?'RIGID_NO_SECTION_STRESS':'UNAVAILABLE'};
  coverage.push(interval);
  if(!e?.sectionRecovery?.sections?.length)continue;
  const length=station.endMm-station.startMm;
  for(const row of e.sectionRecovery.sections){
   const fraction=row.positionMm/e.lengthMm;
   const positionMm=station.startMm+length*(station.reversed?1-fraction:fraction);
   const side=station.reversed?({LEFT:'RIGHT',RIGHT:'LEFT'}[row.side]??row.side):row.side;
   sections.push({...row,positionMm,side,childId:station.childId,childPositionMm:row.positionMm,localAxes:row.localAxes??e.localAxes});
  }
 }
 sections.sort((a,b)=>a.positionMm-b.positionMm||({LEFT:0,INTERIOR:1,RIGHT:2}[a.side]??1)-({LEFT:0,INTERIOR:1,RIGHT:2}[b.side]??1));
 const governing=best(sections,'nominalEquivalentStressMPa'),governingIntensified=best(sections,'intensifiedEquivalentStressMPa');
 return {stationCoverage:coverage,sectionRecovery:sections.length?{sections,governing,governingIntensified,stressBasis:'SOURCE_DEVELOPED_STATION_CHILD_LOCAL_AXES',maxBending:best(sections,'bendingResultantNmm')}:null,governingPositionMm:governing?.positionMm??null,intensifiedGoverningPositionMm:governingIntensified?.positionMm??null};
}

/** Count each canonical member once per original physical mass owner. */
export function physicalOwnerLedger(segments,components){
 const ledger={};
 for(const member of segments){
  const key=member.meta?.massOwnerId??'member:'+member.id,record=components[member.id];
  const owner=ledger[key]??(ledger[key]={id:key,sourceComponentId:member.meta?.sourceComponentId??null,members:[],knownDryKg:0,fluidKg:0,insulationKg:0,unavailableMembers:[],unverifiedMembers:[],massSources:[]});
  owner.members.push(member.id);
  const mass=record?.massBreakdown;
  if(!mass){owner.unavailableMembers.push(member.id);continue;}
  owner.knownDryKg+=mass.knownDryKg;
  owner.fluidKg+=mass.fluidKg;owner.insulationKg+=mass.insulationKg;
  if(mass.hasUnknownDryMass)owner.unavailableMembers.push(member.id);
  if(record.massBasis==='IMPORTED_UNVERIFIED'||record.massSourceStatus==='UNAVAILABLE')owner.unverifiedMembers.push(member.id);
  owner.massSources.push({memberId:member.id,basis:record.massBasis??null,source:record.massSource??null});
 }
 for(const owner of Object.values(ledger)){
  owner.dryKg=owner.unavailableMembers.length?null:owner.knownDryKg;
  owner.totalKnownKg=owner.knownDryKg+owner.fluidKg+owner.insulationKg;
  owner.totalKg=owner.unavailableMembers.length?null:owner.totalKnownKg;
 }
 return ledger;
}
