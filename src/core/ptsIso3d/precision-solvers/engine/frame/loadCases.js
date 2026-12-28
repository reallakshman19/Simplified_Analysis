import {caseStateScreens} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/caseStateScreens.js';
import {nominalPressureIdentity,nominalRangePressure} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/nominalRangePressure.js';
import {summarizeAssessments} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/resultMeaning.js';
import {subtractVariation} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/distributedLoads.js';
import {settingsFor,executeStaticCase} from './caseExecution.js';
import {createCaseFactorSession} from './caseFactorSession.js';
import { reactionSchedule,equipmentSchedule } from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/staticResults.js';
import { evaluateB313Member, sameDisplacementPressure } from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/codeStress.js';
import { recoverMemberSections } from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/memberRecovery.js';
import {nativeArcRange} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/nativeArcElement.js';
import {physicalIndexedPeak} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/flexibility/physicalCodeAssessment.js';
import { pressureMembrane,straightPipePressureDesign } from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/props/pressureDesign.js';
import {describeContactFailure} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactFailure.js';
const finite=Number.isFinite;
const max=(a,f)=>a.reduce((v,x)=>Math.max(v,f(x)),0);
const pick=(a,b,k)=>b?.[k]??a?.[k];
function nativeIndexedRecovery(member,cold,settings){if(!member?.curveRecord)return undefined;const callback=physicalIndexedPeak(member.curveRecord,cold?.curveRecord,settings.flexibilityOptions??{});if(!callback)return undefined;return inputs=>{const peak=callback(inputs);return peak?{...peak,physicalStationMm:peak.positionMm,positionMm:member.lengthMm*peak.positionMm/member.curveRecord.lengthMm}:null;};}
export {settingsFor} from './caseExecution.js';
function categoryStress(recovery,sec,category,p,axialBasis){
 const records=recovery.sections.map(s=>{
  const A=s.sectionA??sec.A,Z=s.sectionZ??sec.Z;
  const axial=s.axialN/A,bending=(s.intensifiedBendingNmm??recovery.bendingStressFactor*s.bendingResultantNmm)/Z,torsion=s.torsionNmm/(2*Z);
  if(category==='DISPLACEMENT_RANGE')return {positionMm:s.positionMm,stressMPa:Math.hypot(Math.abs(axial)+bending,2*torsion),axialRangeMPa:Math.abs(axial),bendingTorsionRangeMPa:Math.hypot(bending,2*torsion)};
  const pressureAxial=p&&axialBasis==='MEMBRANE'?p.axialClosedEndMPa:0;
  const rawBending=s.bendingResultantNmm/Z;
  const longitudinal=Math.abs(axial+pressureAxial)+bending;
  // Nominal longitudinal stress screen, not edition-specific piping-code equation.
  const stress=Math.hypot(longitudinal,2*torsion);
  let vm=null;
  if(p){
   const innerB=rawBending*p.innerRadiusMm/p.outerRadiusMm,innerT=torsion*p.innerRadiusMm/p.outerRadiusMm;
   const vmAt=(z,h,r,t)=>Math.sqrt(((z-h)**2+(h-r)**2+(r-z)**2)/2+3*t*t);
   vm=Math.max(...[-1,1].flatMap(sign=>[vmAt(axial+pressureAxial+sign*rawBending,p.hoopOuterMPa,0,torsion),vmAt(axial+pressureAxial+sign*innerB,p.hoopInnerMPa,p.radialInnerMPa,innerT)]));
  }
  return {positionMm:s.positionMm,stressMPa:stress,nominalPressureCombinedVMMPa:vm,nominalMechanicalVMMPa:s.nominalEquivalentStressMPa,longitudinalMPa:longitudinal};
 });
 const metric=x=>['OPERATING','HYDROTEST'].includes(category)?x.nominalPressureCombinedVMMPa??x.nominalMechanicalVMMPa:x.stressMPa;
 return records.reduce((a,b)=>!a||metric(b)>metric(a)?b:a,null);
}
function pressureBasis(source,settings,c,member){
 const p=member?.pressure;
 if(p){
  const axialBasis=p.axialMembraneMPa===null?undefined:['MEMBRANE_ONLY','CLOSED_END_EXTENSION'].includes(p.axialBasis)?'MEMBRANE':p.axialBasis==='AXIAL_INCLUDED_IN_FRAME'?'ALREADY_IN_FRAME':p.axialBasis==='OPEN_END'?'OPEN_END':undefined;
  return {P:p.internalMPa,externalMPa:p.externalMPa,axialBasis,ownership:p.axialBasis};
 }
 const P=settings.pressureMPa??c.pressureMPa??source?.meta?.pressureMPa;
 return {P,axialBasis:settings.pressureAxialBasis??c.pressureAxialBasis??source?.meta?.pressureAxialBasis};
}
function assessMember(member,source,settings,c,recovery=member.sectionRecovery){
 const sec=member.recoverySection,category=c.category??'OPERATING';
 const {P,axialBasis,externalMPa,ownership}=pressureBasis(source,settings,c,member);
 const membrane=finite(P)&&!sec.taper?pressureMembrane({pressureMPa:P,odMm:sec.odMm,wallMm:sec.wallMm}):null;
 const warnings=[];
 if(category!=='DISPLACEMENT_RANGE'&&P>0&&axialBasis==='MEMBRANE'&&(settings.pressureSurfaces??[]).length)warnings.push('Axial membrane addition plus explicit pressure surfaces: confirm the frame axial force does not already include closed-end pressure.');
 if(category!=='DISPLACEMENT_RANGE'&&P==null)warnings.push('Internal pressure not supplied; mechanical stress only.');
 if(category!=='DISPLACEMENT_RANGE'&&P!=null&&P!==0&&!membrane&&!sec.taper)warnings.push('Invalid pressure/section input; mechanical stress only.');
 if(category!=='DISPLACEMENT_RANGE'&&P>0&&source?.type==='REDUCER')warnings.push(...(member.reducerRecovery?.warnings??['Reducer pressure shell stresses unavailable; mechanical local-section results retained.']));
 if(!member.reducerRecovery?.peak&&category!=='DISPLACEMENT_RANGE'&&P>0&&!['MEMBRANE','ALREADY_IN_FRAME'].includes(axialBasis))warnings.push('Select pressure axial basis to avoid omitted or double-counted axial pressure load.');
 if(externalMPa>0&&category!=='DISPLACEMENT_RANGE')warnings.push('External pressure requires detailed pressure recovery; internal-only category screen is not a complete stress check.');
 const availablePressure=category==='DISPLACEMENT_RANGE'||P===0||P==null||(membrane&&['MEMBRANE','ALREADY_IN_FRAME','OPEN_END'].includes(axialBasis)&&!(externalMPa>0));
 const recovered=categoryStress(recovery,sec,category,availablePressure&&category!=='DISPLACEMENT_RANGE'?membrane:null,axialBasis);
 const allow=c.memberAllowablesMPa ? c.memberAllowablesMPa[source?.id] : source?.meta?.allowablesMPa?.[category]??c.allowableMPa;
 const actualPressurePeak=member.pressureCombinedPeak?.result?.governing?.vonMisesMPa;
 let stress=category==='OPERATING'||category==='HYDROTEST'?actualPressurePeak??recovered.nominalPressureCombinedVMMPa??recovered.nominalMechanicalVMMPa:recovered.stressMPa;
 if(member.reducerRecovery?.peak)stress=Math.max(stress??0,actualPressurePeak,recovered.nominalMechanicalVMMPa??0,member.reducerRecovery.membrane?.vonMisesMPa??0);
 const ratio=finite(allow)&&allow>0?stress/allow:null;
 const straight=(source?.type??'PIPE')==='PIPE'&&!source?.meta?.arc;
 const design=straight&&c.pressureDesign?straightPipePressureDesign({...c.pressureDesign,pressureMPa:P,odMm:sec.odMm,nominalWallMm:sec.nominalWallMm}):null;
 if(design){warnings.push(...(design.warnings??[]));if(design.missing?.length)warnings.push('Pressure-design inputs missing: '+design.missing.join(', '));}
 return {category,stressMPa:stress,allowableMPa:allow??null,allowableSource:allow==null?null:c.memberAllowablesMPa||source?.meta?.allowablesMPa?.[category]!=null?'MEMBER_CATEGORY_INPUT':'CASE_INPUT',basis:member.reducerRecovery?.peak?'TAPER_PRESSURE_MECHANICAL_ENVELOPE':['OPERATING','HYDROTEST'].includes(category)?'REFERENCE_NOMINAL_VM':category==='DISPLACEMENT_RANGE'?'REFERENCE_SIGNED_RANGE_LONGITUDINAL':'REFERENCE_NOMINAL_LONGITUDINAL',ratio,nominalPressureBasis:category==='DISPLACEMENT_RANGE'?null:nominalPressureIdentity({P,externalMPa,axialBasis,ownership},settings),positionMm:member.reducerRecovery?.membrane&&member.reducerRecovery.membrane.vonMisesMPa===stress?member.reducerRecovery.membrane.positionMm:finite(actualPressurePeak)&&actualPressurePeak===stress?member.pressureCombinedPeak.positionMm:recovered.positionMm,...(member.curveRecord?{physicalStationMm:['OPERATING','HYDROTEST'].includes(category)&&finite(actualPressurePeak)?member.pressureCombinedPeak.physicalStationMm:recovered.positionMm*member.curveRecord.lengthMm/member.lengthMm}:{}),membrane,pressureDesign:design,
  status:(ratio!=null&&ratio>1)||design?.status==='FAILED'?'FAILED':!availablePressure||ratio==null||warnings.length||(design&&['PARTIAL','MISSING_DATA','UNDEFINED'].includes(design.status))?'PARTIAL':'CALCULATED',warnings,details:recovered};
}
export function solvePipingLoadCasesKernel({geometry,cases=[],ranges=[],baseSettings={}}={}, contactCaseFrames={}){
 const solved=Object.create(null),rangeResults=Object.create(null),warnings=[],factorSession=createCaseFactorSession();
 const sources=new Map((geometry?.segments??[]).map(s=>[s.id,s]));
 let priorRecord=null;const multiCase=cases.length>1;
 const sourceMaps=new WeakMap();const sourceFor=(frame,id)=>{if(sources.has(id))return sources.get(id);let map=sourceMaps.get(frame);if(!map){map=new Map();for(const [key,m] of Object.entries(frame.results.componentMesh??{}))for(const child of m.children)map.set(child,sources.get(key));sourceMaps.set(frame,map);}return map.get(id);};
 for(const c of cases){
  if(!c?.id||Object.hasOwn(solved,c.id)){warnings.push('Duplicate or missing case ID.');continue;}
  try{
   const contactFrame=contactCaseFrames[c.id];
   if(contactFrame?.reason){
    solved[c.id]={id:c.id,status:'UNDEFINED',warnings:[contactFrame.reason],contactFailure:contactFrame.contactFailure};
    continue;
   }
   const settings=settingsFor(baseSettings,c),frame=contactFrame?.frame??executeStaticCase(geometry,multiCase?settings:{...settings,memberRecoveryReuse:false},factorSession);
   if(settings.requireContactEquilibrium&&frame.results?.contactConverged===false){
    const contactFailure=describeContactFailure(frame,settings,{loadStep:c.id});
    solved[c.id]={id:c.id,status:'UNDEFINED',warnings:[contactFailure.reason],contactFailure};
    continue;
   }
   const members={},assessmentWarnings=[],thermalZero=Object.values(frame.results.elementResults??{}).every(x=>(x.thermalStrain??x.strain)===0);
   // The static equilibrium remains available even when an optional code/allowable
   // calculation cannot be assessed. Do not replace it with a fictitious result.
   for(const [id,member] of Object.entries(frame.results.elementResults??{})){
    const source=sourceFor(frame,id);let m;
    try{m=assessMember(member,source,settings,c);}catch(e){const warning=id+': stress assessment unavailable: '+e.message;m={category:c.category??'OPERATING',status:'PARTIAL',stressMPa:null,ratio:null,warnings:[warning]};assessmentWarnings.push(warning);}
    m.nominalStatus=m.status;m.nominalWarnings=[...m.warnings];
    try{const p=pressureBasis(source,settings,c,member),code=evaluateB313Member({member,source,settings,recoverPeak:nativeIndexedRecovery(member,null,settings),category:c.category,occasionalIncludesSustained:c.occasionalIncludesSustained===true,pressureMPa:p.P,pressureAxialBasis:p.axialBasis,complete:frame.status==='CALCULATED'&&thermalZero&&!frame.results.missingThermalMembers?.length&&!(p.externalMPa>0)&&p.axialBasis!=='OPEN_END'});if(code){m.codeStress=code;if(code.status==='FAILED')m.status='FAILED';else if(code.status==='PARTIAL'&&m.status!=='FAILED')m.status='PARTIAL';}}catch(e){const warning=id+': code assessment unavailable: '+e.message;m.warnings.push(warning);assessmentWarnings.push(warning);if(m.status!=='FAILED')m.status='PARTIAL';}
    members[id]=m;
   }
   if(frame.results.missingThermalMembers?.length)for(const m of Object.values(members)){m.mechanicalScreenRatio=m.ratio;m.ratio=null;m.nominalStatus='PARTIAL';m.status=m.status==='FAILED'||m.pressureDesign?.status==='FAILED'?'FAILED':'PARTIAL';m.warnings.push('Mechanical-only stress; requested thermal load unavailable.');}
   for(const [id,rigid] of Object.entries(frame.results.rigidResults??{}))if(rigid.mass&&!rigid.mass.generatedRigidArm){
    const check=rigid.sectionAssessment,stressMPa=check?.root?.stressMPa??check?.stressMPa??null;
    const allowableMPa=sources.get(id)?.meta?.rigidSection?.allowableMPa??c.memberAllowablesMPa?.[id]??check?.allowableMPa;
    const ratio=finite(stressMPa)&&finite(allowableMPa)&&allowableMPa>0?stressMPa/allowableMPa:null;
    const hotspot=check?.hotspots?.filter(h=>finite(h.ratio)&&h.ratio>(ratio??-1)).sort((a,b)=>b.ratio-a.ratio)[0];
    members[id]={category:c.category,stressMPa,allowableMPa,ratio,basis:check?.root?.basis??check?.basis,...hotspot,status:ratio>1||hotspot?.ratio>1?'FAILED':check?.bodyComplete&&finite(ratio)?'CALCULATED':'PARTIAL',
     warnings:check?.warnings??['Rigid component transmits forces; local body stress not computed.']};
   }
   for(const [id,j] of Object.entries(frame.results.junctionResults??{})){const stress=j.peakAbsoluteHotspotMPa,allow=c.junctionAllowablesMPa?.[id];members['junction:'+id]={category:c.category,stressMPa:stress,allowableMPa:allow??null,ratio:finite(stress)&&finite(allow)&&allow>0?stress/allow:null,status:finite(stress)&&finite(allow)&&allow>0?(stress>allow?'FAILED':'CALCULATED'):'PARTIAL',warnings:['Supplied junction hotspot influence coefficients; not code stress equations.']};}
   solved[c.id]={id:c.id,category:c.category??'OPERATING',effectiveSettings:settings,warnings:assessmentWarnings,status:Object.values(members).some(m=>m.status==='FAILED')?'FAILED':frame.status!=='CALCULATED'||!Object.keys(members).length||Object.values(members).some(m=>m.status!=='CALCULATED')?'PARTIAL':'CALCULATED',frame,members,stateScreens:caseStateScreens(frame,geometry,c)};
   if(multiCase&&settings.caseResultSharing!==false){factorSession.recordOwner.compactCase(solved[c.id],priorRecord);priorRecord=solved[c.id];}else priorRecord=null;
  }catch(e){solved[c.id]={id:c.id,status:'UNDEFINED',warnings:[e.message]};}
 }
 for(const c of ranges){
  if(!c?.id||Object.hasOwn(rangeResults,c.id)){warnings.push('Duplicate or missing range ID.');continue;}
  try{
   const hot=solved[c.to]?.frame,cold=solved[c.from]?.frame;
   if(!hot||!cold)throw Error('Both solved endpoint states required.');
   for(const key of ['elementResults','junctionResults']){const a=Object.keys(hot.results[key]??{}),b=Object.keys(cold.results[key]??{});if(a.length!==b.length||a.some(id=>!Object.hasOwn(cold.results[key]??{},id)))throw Error('Range requires identical endpoint member/junction ownership: '+key);}
   const records={};
   const referenceComplete=Object.entries(hot.results.elementResults).every(([id,a])=>{const r=sourceFor(hot,id)?.meta?.codeProperties?.referenceModulusMPa,b=cold.results.elementResults[id];return finite(r)&&r>0&&[a.E_MPa,b?.E_MPa].every(v=>finite(v)&&Math.abs(v-r)<=1e-8*r);});
   for(const [id,a] of Object.entries(hot.results.elementResults)){
    const b=cold.results.elementResults[id];
    if(!b||a.lengthMm!==b.lengthMm||a.startNodeId!==b.startNodeId||a.endNodeId!==b.endNodeId||JSON.stringify(a.localAxes)!==JSON.stringify(b.localAxes)||JSON.stringify(a.recoverySection)!==JSON.stringify(b.recoverySection))throw Error('Range requires identical member mesh and section at '+id);
    const endForces=a.localEndForces.map((v,i)=>v-b.localEndForces[i]),distributedLoad=a.distributedLoad.map((v,i)=>v-b.distributedLoad[i]);
    const distributedVariation=subtractVariation(a.distributedVariation,b.distributedVariation);
    if(Boolean(a.curveRecord)!==Boolean(b.curveRecord))throw Error('Range requires matching curved formulations at '+id);
    const recovery=a.curveRecord?nativeArcRange(a.curveRecord,b.curveRecord,a.lengthMm,baseSettings.flexibilityOptions):recoverMemberSections({lengthMm:a.lengthMm,endForces,distributedLoad,distributedVariation,section:a.recoverySection,bendingStressFactor:a.sectionRecovery.bendingStressFactor,bendingFactors:a.sectionRecovery.bendingFactors,taperSamples:a.sectionRecovery.taperSamples??64});
    const source=sourceFor(hot,id);records[id]=assessMember(a,source,{}, {...c,category:'DISPLACEMENT_RANGE'},recovery);
    const hotCase=solved[c.to],coldCase=solved[c.from],hp=pressureBasis(source,hotCase.effectiveSettings??{},{},a),cp=pressureBasis(source,coldCase.effectiveSettings??{},{},b),pressureSame=sameDisplacementPressure({pressureMPa:hp.P,externalMPa:hp.externalMPa,pressureAxialBasis:hp.axialBasis},{pressureMPa:cp.P,externalMPa:cp.externalMPa,pressureAxialBasis:cp.axialBasis})&&JSON.stringify(hotCase.effectiveSettings?.pressureSurfaces??[])===JSON.stringify(coldCase.effectiveSettings?.pressureSurfaces??[]);
    const nominal=records[id],pressure=nominalRangePressure(cp,hp,coldCase.effectiveSettings,hotCase.effectiveSettings);nominal.nominalPressureBasis=pressure;nominal.warnings.push(...pressure.warnings);if(pressure.warnings.length&&nominal.status!=='FAILED')nominal.status='PARTIAL';nominal.nominalStatus=nominal.status;nominal.nominalWarnings=[...nominal.warnings];
    const code=evaluateB313Member({member:a,coldMember:b,source,settings:settingsFor(baseSettings,c),recoverPeak:nativeIndexedRecovery(a,b,settingsFor(baseSettings,c)),category:'DISPLACEMENT_RANGE',endForces,distributedLoad,distributedVariation,pressureMPa:hp.P,pressureAxialBasis:hp.axialBasis,complete:hot.status==='CALCULATED'&&cold.status==='CALCULATED'&&!hot.results.missingThermalMembers?.length&&!cold.results.missingThermalMembers?.length&&referenceComplete&&pressureSame&&pressure.state==='UNCHANGED',displacementOnly:c.displacementOnly===true&&pressureSame&&pressure.state==='UNCHANGED'});if(code){if(!pressureSame)code.warnings.push('Pressure or axial ownership is unknown, unsupported or differs across endpoints; equation result is a signed force-range screen, not a displacement-only utilization.');records[id].codeStress=code;if(code.status==='FAILED')records[id].status='FAILED';else if(code.status==='PARTIAL'&&records[id].status!=='FAILED')records[id].status='PARTIAL';}
   }
   for(const [id,j] of Object.entries(hot.results.junctionResults??{})){const old=cold.results.junctionResults?.[id];if(!old)throw Error('Missing range junction '+id);const diffs=j.hotspots.map(h=>{const b=old.hotspots.find(x=>x.id===h.id);if(!b)throw Error('Missing junction hotspot '+h.id);return Math.abs(h.signedStressMPa-b.signedStressMPa);});const stress=diffs.length?Math.max(...diffs):null,allow=c.junctionAllowablesMPa?.[id];records['junction:'+id]={category:'DISPLACEMENT_RANGE',stressMPa:stress,allowableMPa:allow??null,ratio:finite(stress)&&finite(allow)&&allow>0?stress/allow:null,status:finite(stress)&&finite(allow)&&allow>0?(stress>allow?'FAILED':'CALCULATED'):'PARTIAL',warnings:['Signed hotspot range using supplied influence coefficients.']};}
   if(hot.results.missingThermalMembers?.length||cold.results.missingThermalMembers?.length)for(const m of Object.values(records)){m.ratio=null;m.status='PARTIAL';m.nominalStatus='PARTIAL';m.warnings.push('Thermal endpoint incomplete: force difference only, not a complete displacement stress range.');}
   rangeResults[c.id]={id:c.id,from:c.from,to:c.to,status:Object.values(records).some(m=>m.status==='FAILED')?'FAILED':hot.status!=='CALCULATED'||cold.status!=='CALCULATED'||!Object.keys(records).length||Object.values(records).some(m=>m.status!=='CALCULATED')?'PARTIAL':'CALCULATED',members:records};
  }catch(e){rangeResults[c.id]={id:c.id,status:'UNDEFINED',warnings:[e.message]};}
 }
 const frames=Object.fromEntries(Object.entries(solved).filter(([,c])=>c.frame).map(([id,c])=>[id,c.frame]));
 const equipment=equipmentSchedule(geometry,frames,baseSettings.nozzleDefinitions??[],Object.keys(solved),baseSettings.auxiliaryData);
 const assessment=summarizeAssessments(solved,rangeResults),status=assessment.status;
 const path=Object.keys(contactCaseFrames).length?'Operating cases continue from sustained contact equilibrium.':'Independent equilibrium per load case.';
 return {methodId:'PIPING_LOAD_CASES',engineeringLevel:'SCREENING',status,warnings:[...warnings,`${path} Ranges use signed member forces. Nominal longitudinal and pressure results are piping screens.`],results:{cases:solved,ranges:rangeResults,assessment,reactionSchedule:reactionSchedule(geometry,frames),equipment}};
}
