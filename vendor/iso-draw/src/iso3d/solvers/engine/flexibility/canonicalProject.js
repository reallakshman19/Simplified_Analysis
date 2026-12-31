import {buildClearanceBasis} from '../rack/clearanceBasis.js';
// Canonical project adapter. No call to frame assembly or mesh generation.
import {physicalMassCoverage,summarizeAssessments} from '../frame/resultMeaning.js';
import {solveFlexibility} from './solveFlexibility.js';
import {createPositiveCaseSession} from './sparsePositive.js';
import {createCaseRecordOwner} from '../frame/caseRecordOwner.js';
import {physicalPath,physicalSection} from './physicalMember.js';
import {add,sub,scale,cross,finite} from './vector.js';
import {resolveSourceMember,applyOwnedMemberMass} from '../project/resolvedSourceMember.js';
import {massForSegment} from '../props/sectionProps.js';
import {resolveMemberConstitutive} from '../project/resolvedMemberProperties.js';
import {fittingContext,resolveFittingProperties} from '../project/resolvedFittingProperties.js';
import {rigidInsulationKg,resolveMassInputs,resolveRigidFluidMass} from '../props/massInputBasis.js';
import {resolveOwnedMasses} from '../frame/componentMassOwnership.js';
import {modelRestraint,DOF_KEYS} from '../frame/supportPresets.js';
import {prepareFrameCase} from '../frame/frameCaseInputs.js';
import {normalizeMomentKeys,applyNodeLoadTerms,partitionNodeLoadTerms} from '../frame/nodalLoads.js';
import {centerDefinition} from '../frame/physicalMemberMesh.js';
import {pressureCombinedStress} from '../frame/pressureStress.js';
import {resolvePressureThrusts} from '../frame/pressureThrust.js';
import {pressureActionOwnership} from '../frame/pressureActionOwnership.js';
import {reactionSchedule,equipmentSchedule} from '../frame/staticResults.js';
import {physicalExtrema} from './physicalExtrema.js';
import {physicalCaseAssessments} from './physicalCodeAssessment.js';
import {caseStateScreens} from '../frame/caseStateScreens.js';
import {physicalRange} from './physicalRange.js';
import {compileJoint} from './junctionCompliance.js';
import {recoverJunctionState} from '../frame/junctionMechanics.js';
import {recoverLocalComponentEnds} from '../project/localComponentStress.js';
import {settingsFor} from '../frame/caseExecution.js';
const xyz=n=>[n.x,n.y,n.z],present=v=>v!==undefined&&v!==null&&v!=='',positive=v=>Number.isFinite(v)&&v>0;
const unique=a=>[...new Set(a)];
function mechanicalProperties(s,settings,warn){
 const resolved=resolveMemberConstitutive(s,settings),{sec,E,G}=resolved;
 [...resolved.materialWarnings,...resolved.pressureWarnings].forEach(v=>warn(s.id,v));
 const section={E,G,OD:sec.nominalOD,wall:sec.effectiveWall,factor:sec.factor};
 if(sec.taper)section.end={OD:sec.taper.end.od,wall:sec.taper.end.effectiveWall};
 return {section,thermalStrain:resolved.strain,pressure:resolved.pressure,materialBasis:resolved.trace,sec,missingThermal:resolved.missingThermal,pressureStrain:resolved.pressureStrain};
}
function massInput(s,L,settings,warn){
 const mass=massForSegment(s,L,settings);
 if(!mass.dryMassKnown)warn(s.id,'Dry density or component weight unknown; dry contribution omitted, not assumed zero.');
 for(const issue of mass.inputIssues)warn(s.id,issue);
 return {...mass,steelKg:mass.dryMassKnown?mass.steelKg:null,knownDryKg:mass.steelKg};
}
function nodeInput(n,settings,g,thrust,terms,warn){
 const m=n.meta??{},o=settings.nodeOverrides?.[n.id]??{},base=modelRestraint(n),mf=settings.caseMechanicalFactor??1;
 const loads=applyNodeLoadTerms(normalizeMomentKeys(settings.includeNodeLoads===false?{}:m.loads,o.loads),n.id,terms);
 const movement=settings.includeMovements===false?{}:{...m.movement,...o.movement},springs={...m.springs,...o.springs},supports={};
 for(const k of DOF_KEYS){const stiffness=springs[k],fixed=(o.restraint?.[k]??base[k])===true||movement[k]!=null;
  const rackValue=settings.rackCompatibilityMovements?.[n.id]?.[k];
  if(rackValue!==undefined){if(!fixed||!Number.isFinite(rackValue)||stiffness)throw Error(n.id+': invalid rack compatibility boundary '+k);supports[k]={value:rackValue};}
  else if(fixed)supports[k]={value:(movement[k]??0)*mf};else if(stiffness!=null&&stiffness!==0)supports[k]={value:0,stiffness};
 }
 const mass=o.massKg??m.massKg??0;if(!Number.isFinite(mass)||mass<0)throw Error(n.id+': invalid nodal mass');
 let load=DOF_KEYS.map((k,i)=>mf*(loads[k]??0)+(i<3?g[i]*mass/1000+(thrust.loads.get(n.id)?.[i]??0):(thrust.moments.get(n.id)?.[i-3]??0)));
 let totalMassKg=mass;
 for(const p of m.componentPointMasses??[]){if(!Number.isFinite(p.massKg)||p.massKg<0||!finite(p.offsetMm,3))throw Error(n.id+': invalid nodal COG mass');const f=scale(g,p.massKg/1000);load=add(load,[...f,...cross(p.offsetMm,f)]);totalMassKg+=p.massKg;}
 if(m.analysisDatum===true)warn(n.id,'Source analysis datum is not a verified physical support.');
 return {id:n.id,xyz:xyz(n),load,supports,totalMassKg,auxiliarySupport:m.auxiliarySupport??null};
}
export function compileCanonicalFlexibility(geometry,settings={}){
 const warnings=[],warn=(id,msg)=>warnings.push(id+': '+msg),source=prepareFrameCase(geometry,settings);
 warnings.push(...(geometry.warnings??[]),...source.warnings);
 const mf=settings.caseMechanicalFactor??(settings.loadCase==='THERMAL_ONLY'?0:1);
 settings={...settings,caseMechanicalFactor:mf,caseThermalFactor:settings.caseThermalFactor??(settings.loadCase==='MECHANICAL_ONLY'?0:1)};
 const rawG=settings.accelerationMmS2??[0,0,-9806.65];
 if(!finite(rawG,3)||!Number.isFinite(mf)||!Number.isFinite(settings.caseThermalFactor))throw Error('Invalid load factor or acceleration');
 if(settings.accelerationMmS2==null)warnings.push('Gravity convention [0,0,-9806.65] mm/s²; editable in Properties/Loads.');
 const g=scale(rawG,mf),original=source.geometry,sourceNodes=new Map(original.nodes.map(n=>[n.id,n]));
 const segments=original.segments.map(s=>{const r=resolveSourceMember(s,settings,sourceNodes);r.warnings.forEach(v=>warn(s.id,v));return r.member;}),model={...original,segments};
 const context=fittingContext(model,settings),owned=resolveOwnedMasses(segments,sourceNodes,settings);warnings.push(...owned.warnings);
 const thrust=resolvePressureThrusts(settings,sourceNodes,3,model);
 warnings.push(...thrust.warnings);settings={...settings,pressureActionOwnership:pressureActionOwnership(model,thrust.records,settings)};
 const terms=partitionNodeLoadTerms(settings.nodeLoadTerms??[],sourceNodes);warnings.push(...terms.warnings);
 const nodes=original.nodes.map(n=>nodeInput(n,settings,g,thrust,terms.terms,warn)),members=[],records={},thermal=new Map();
 for(const originalMember of segments){
  const ownedEntry=owned.byMember.get(originalMember.id),massSource=ownedEntry.mass,s=applyOwnedMemberMass(originalMember,ownedEntry),m=s.meta;
  const a=sourceNodes.get(s.startNodeId),b=sourceNodes.get(s.endNodeId);
  if(!a||!b)throw Error(s.id+': endpoint unavailable');
  const delta=sub(xyz(b),xyz(a)),rigid=s.type==='RIGID'||m.rigid===true,arc=m.arc?{center:m.arc.centerMm,normal:m.arc.normal,sweepRad:m.arc.sweepRad}:undefined;
  const p={id:s.id,a:a.id,b:b.id,rigid,...(arc?{arc}:{})},path=physicalPath(p,xyz(a),xyz(b),1e-8),L=path.L;
  const center=centerDefinition(s,arc?path.tangent(0):delta,settings);
  let mass,mech=null,fitting=null;
  if(rigid){
   const input=resolveMassInputs(m,settings),dry=m.massKg??(present(m.massKgPerM)?m.massKgPerM*L/1000:null);
   const fluidState=resolveRigidFluidMass(m,input,settings),fluid=fluidState.kg;
   if(dry===null)warn(s.id,'Rigid dry mass unavailable; known loads only.');
   if(fluid===null)warn(s.id,'Rigid fluid mass unavailable ('+fluidState.basis+'); known loads only.');
   const insulation=rigidInsulationKg(m,input,L);
   if(insulation===null)warn(s.id,'Rigid insulation mass unavailable unless separately represented.');
   const total=(dry??0)+(fluid??0)+(insulation??0);if(!Number.isFinite(total)||total<0)throw Error(s.id+': invalid rigid mass');
   mass={steelKg:dry,fluidKg:fluid,fluidBasis:fluidState.basis,insKg:insulation,totalKg:total};
   const f=center?.fraction??settings.rigidMassCenterFraction??.5,offset=center?.offset??[0,0,0];
   if(!center)warn(s.id,'Rigid COG fraction '+f+' is a configurable screening assumption.');
   const force=scale(g,total/1000);p.pointLoads=[{stationMm:L*f,forceN:force,momentNmm:cross(offset,force)}];
  }else{
   mech=mechanicalProperties(s,settings,warn);thermal.set(s.id,mech);
   fitting=resolveFittingProperties(s,a,b,settings,context);fitting.warnings.forEach(v=>warn(s.id,v));
   Object.assign(p,{section:mech.section,thermalStrain:mech.thermalStrain,bendFlexibility:fitting.scalarFlexibility,bodyStiffness:m.componentStiffness,stressFactors:fitting.stressFactors,stressPlaneNormal:fitting.planeNormal});
   if(fitting.factors)p.directionalBending={normal:fitting.planeNormal,inPlane:fitting.factors.flexibilityInPlane,outOfPlane:fitting.factors.flexibilityOutOfPlane};
   if(['ELBOW','BEND','ARC'].includes(s.type)&&!arc)warn(s.id,'No actual arc geometry; source chord used as nominal screening.');
   if(['TEE','OLET'].includes(s.type)&&!m.componentStiffness)warn(s.id,'Junction local flexibility unavailable; connected centerline mechanics only.');
   mass=massInput(s,L,settings,warn);const pointDry=center?mass.knownDryKg:0;
   p.q=scale(g,(mass.totalKg-pointDry)/L/1000);
   if(!arc&&mass.massVariationKg?.some(v=>v!==0)&&!center)p.qVariation=g.map(v=>mass.massVariationKg.map(k=>v*k/L/1000));
   if(center){const force=scale(g,pointDry/1000);p.pointLoads=[{stationMm:center.fraction*L,forceN:force,momentNmm:cross(center.offset,force)}];if(mass.massVariationKg?.some(v=>v!==0))warn(s.id,'Variable section plus explicit dry COG: remaining distributed mass treated as uniform.');}
   if(m.rigidEndOffsetsMm?.some(v=>v>0))warn(s.id,'Rigid end-arm compliance correction not yet applied.');
  }
  massSource.warnings?.forEach(v=>warn(s.id,v));members.push(p);records[s.id]={type:s.type,lengthMm:L,material:mech?.materialBasis??null,section:mech?.section??null,pressure:mech?.pressure??null,fitting,auxiliarySource:m.auxiliarySource??{},mass:{...mass,basis:massSource.basis,source:massSource.source,catalogRowId:massSource.catalogRowId},loads:{q:p.q??[0,0,0],pointLoads:p.pointLoads??[],thermalStrain:p.thermalStrain??0}};
 }
 const missingThermalMembers=[...thermal].filter(([,v])=>v.missingThermal).map(([id])=>id);
 if(missingThermalMembers.length){warnings.push('Thermal loading omitted from entire mechanical-only solution; missing strain on '+missingThermalMembers.join(', '));for(const p of members){const m=thermal.get(p.id);if(!m)continue;p.thermalStrain=m.pressureStrain;records[p.id].loads.thermalStrain=m.pressureStrain;}}
 const thermalLoadBasis=missingThermalMembers.length?'MECHANICAL_ONLY_MISSING_THERMAL':settings.thermalEnabled===false?'THERMAL_DISABLED':'THERMAL_INCLUDED';
 for(const link of settings.rigidLinks??geometry.rigidLinks??[]){if(link.enabled===false)continue;members.push({id:link.id??'rigid:'+link.masterNodeId+':'+link.slaveNodeId,a:link.masterNodeId,b:link.slaveNodeId,rigid:true});}
 if(settings.contacts?.length)warnings.push('Unilateral contact/friction not solved by this static linear method; no fictitious bearing restraints added.');
 const junctions=[];
 for(const j of original.junctions??[]){const a=sourceNodes.get(j.startNodeId),b=sourceNodes.get(j.endNodeId);if(!j.id||!a||!b||a.id===b.id)throw Error('Invalid junction identity or endpoint');const joint=compileJoint(j,xyz(a),xyz(b),settings.flexibilityOptions?.relativeTolerance);const id='@junction:'+j.id;if(members.some(m=>m.id===id)||junctions.some(x=>x.id===j.id))throw Error('Duplicate junction '+j.id);members.push({id,a:a.id,b:b.id,junction:joint});junctions.push(j);if(!j.source)warnings.push(j.id+': supplied junction stiffness has no source reference.');}
 if(settings.constraints?.length)warnings.push('Explicit general constraint mechanics not represented by physical force method.');
 if(settings.wind||segments.some(s=>s.meta?.wind))warnings.push('Wind load not compiled by this method; apply explicit nodal loads.');
 return {project:{units:'N-mm-MPa',nodes,members},records,junctions,sourceSegments:segments,warnings:unique(warnings),pressureActions:thrust.records,thermalLoadBasis,missingThermalMembers,appliedAccelerationMmS2:g,caseMechanicalFactor:mf,caseThermalFactor:settings.caseThermalFactor};
}
export function solveCanonicalFlexibility(geometry,settings={},caseSession){
 try{
  const compiled=compileCanonicalFlexibility(geometry,settings),out=solveFlexibility(compiled.project,{...settings.flexibilityOptions,factorCacheSize:settings.flexibilityOptions?.factorCacheSize??settings.factorCacheSize},caseSession);
  const warnings=unique([...compiled.warnings,...out.warnings]);
  if(!out.results)return {...out,warnings,results:{inputRecords:compiled.records,physicalProject:compiled.project}};
  for(const m of compiled.project.members){const result=out.results.memberResults[m.id],record=compiled.records[m.id];if(!result||!record)continue;
   result.input=record;
   result.extrema=physicalExtrema(result,settings.flexibilityOptions);
   result.nominalMaxEquivalentStressMPa=result.extrema?.quantities.nominalEquivalentStressMPa.max?.value??null;
   result.intensifiedMaxEquivalentStressMPa=result.extrema?.quantities.intensifiedEquivalentStressMPa.max?.value??null;
   result.intensifiedStressBasis=record.fitting?.stressFactors?'DIRECTIONAL_BENDING_FACTOR_SCREEN':null;
   if(!m.rigid)for(const row of result.stations){const s=physicalSection(m,row.stationMm/result.lengthMm),torsion=s.OD?row.torsionNmm*s.OD/(2*s.J):null;row.nominalEquivalentStressMPa=Number.isFinite(torsion)&&Number.isFinite(row.nominalBendingMPa)?Math.hypot(Math.abs(row.nominalAxialMPa)+row.nominalBendingMPa,Math.sqrt(3)*torsion):null;}
   const stress=result.stations.map(s=>s.nominalEquivalentStressMPa).filter(Number.isFinite);result.sampledNominalVMMPa=stress.length?Math.max(...stress):null;
   if(record.pressure&&!m.rigid&&!m.section.end)for(const row of result.stations){const s=physicalSection(m,row.stationMm/result.lengthMm);row.pressureCombined=pressureCombinedStress({A:s.A,Z:s.I/(s.OD/2),nominalOD:s.OD},{axialN:row.axialN,torsionNmm:row.torsionNmm,bendingResultantNmm:row.bendingNmm},record.pressure);}
  }
  const junctionResults=Object.fromEntries(compiled.junctions.map(j=>{const a=out.results.nodeResults[j.startNodeId],b=out.results.nodeResults[j.endNodeId],link=compiled.project.members.find(m=>m.id==='@junction:'+j.id),d=[...sub(b.displacement,a.displacement),...sub(b.rotation,a.rotation)],R=link.junction.R;const local=[...R.map(r=>r.reduce((sum,v,i)=>sum+v*d[i],0)),...R.map(r=>r.reduce((sum,v,i)=>sum+v*d[i+3],0))];delete out.results.memberResults[link.id];return [j.id,recoverJunctionState(j,local)];}));
  const localComponentEnds=recoverLocalComponentEnds(compiled.sourceSegments,out.results.memberResults,'PHYSICAL',settings);warnings.push(...localComponentEnds.warnings);
  for(const n of compiled.project.nodes){const result=out.results.nodeResults[n.id];result.fixed=Object.entries(n.supports).filter(([,s])=>s.stiffness==null).map(([k])=>k);result.springs=DOF_KEYS.map(k=>n.supports[k]?.stiffness??0);result.auxiliarySupport=n.auxiliarySupport??null;}
  const totalMassKg=Object.values(compiled.records).reduce((a,m)=>a+m.mass.totalKg,0)+compiled.project.nodes.reduce((a,n)=>a+n.totalMassKg,0);
  const massCoverage=physicalMassCoverage(compiled.records,totalMassKg);
  return {...out,status:warnings.length?'PARTIAL':out.status,warnings,results:{...out.results,junctionResults,localComponentEnds:localComponentEnds.records,inputRecords:compiled.records,physicalProject:compiled.project,clearanceBasis:buildClearanceBasis(compiled.sourceSegments,settings),pressureActions:compiled.pressureActions,thermalLoadBasis:compiled.thermalLoadBasis,missingThermalMembers:compiled.missingThermalMembers,totalMassKg,massCoverage,appliedAccelerationMmS2:compiled.appliedAccelerationMmS2,caseMechanicalFactor:compiled.caseMechanicalFactor,caseThermalFactor:compiled.caseThermalFactor}};
 }catch(e){return {methodId:'PHYSICAL_FORCE_FLEXIBILITY_3D',status:'UNDEFINED',warnings:[e.message],results:{}};}
}
export function solveFlexibilityCases({geometry,baseSettings={},cases=[],ranges=[]}={}){
 const definitions=cases.length?cases:[{id:'BASE',settings:baseSettings,settingsBasis:'RESOLVED'}],results=Object.create(null),warnings=[],caseSession=createPositiveCaseSession(),recordOwner=createCaseRecordOwner();let priorRecord=null;
 for(const c of definitions){if(!c.id||Object.hasOwn(results,c.id)){warnings.push('Missing or duplicate case ID.');continue;}const effectiveSettings=settingsFor(baseSettings,c),frame=solveCanonicalFlexibility(geometry,effectiveSettings,caseSession);let members={},assessmentError=null;try{members=physicalCaseAssessments(frame,geometry.segments??[],effectiveSettings,c);}catch(e){assessmentError='Optional member assessment: '+e.message;frame.warnings.push(assessmentError);}if(frame.results)frame.results.codeAssessments=members;results[c.id]={id:c.id,category:c.category??'OPERATING',status:Object.values(members).some(m=>m.status==='FAILED')?'FAILED':assessmentError||Object.values(members).some(m=>m.status==='PARTIAL')?'PARTIAL':frame.status,effectiveSettings,frame,members,stateScreens:caseStateScreens(frame,geometry,c),warnings:frame.warnings};if(definitions.length>1&&effectiveSettings.caseResultSharing!==false&&frame.results){recordOwner.compactCase(results[c.id],priorRecord);priorRecord=results[c.id];}else priorRecord=null;}
 const rangeResults=Object.fromEntries(ranges.filter(c=>c?.id).map(c=>[c.id,physicalRange(c,results,geometry.segments??[],baseSettings)]));
 const byCase=Object.fromEntries(Object.entries(results).map(([id,c])=>[id,c.frame]));
 const assessment=summarizeAssessments(results,rangeResults);
 return {methodId:'PHYSICAL_FORCE_FLEXIBILITY_CASES',status:assessment.status,warnings,results:{cases:results,ranges:rangeResults,assessment,reactionSchedule:reactionSchedule(geometry,byCase),equipment:equipmentSchedule(geometry,byCase,baseSettings.nozzleDefinitions??[],Object.keys(byCase),baseSettings.auxiliaryData)}};
}
