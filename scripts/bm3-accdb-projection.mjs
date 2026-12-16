import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {accdbBendEndEvidence as bm3BendEndEvidence} from './accdb-bend-end-evidence.mjs';
export {bm3BendEndEvidence};
import { projectAccdbSource } from './bm4l-accdb-projection.mjs';
import { compileBm3MechanicalInputs } from './bm3-source-mechanics-projection.mjs';
import { bm3WeldoletGeometry } from './bm3-weldolet-geometry.mjs';
import { readCaesarBendRanges } from './reviewed-sustained-ledger.mjs';

export const BM3_LFEA_SOURCE_REVISION = '08858076ed5782b3c6a374ec2001eb1936baacf6';
export const BM3_INPUTS = Object.freeze([
  Object.freeze({ name:'1001-P', bytes:2908160, sha:'ab732add1568aab6a334beff7de2d13c50ea409a7094d107153c461bb87ed7e5', edition:'B31_3_2018_APPENDIX_D', smooth90:false }),
  Object.freeze({ name:'RELIEF-FLANGED', bytes:2899968, sha:'cdee1b0fdc7925ff64ec0015f1f42bf8061584b5696216f3a4e713079fa55926', edition:'B31_3_2018_APPENDIX_D', smooth90:false }),
  Object.freeze({ name:'INLET-SEPARATOR-SKID-C2', bytes:3604480, sha:'fdab79bc3a18f62f26a4d2530ce8c36b1666c4a1bf2905f9fe6ef8ada4f54f60', edition:'B31_3_2022_B31J_2017', smooth90:true }),
]);
export const identifyBm3 = bytes => BM3_INPUTS.find(row=>bytes.byteLength===row.bytes&&createHash('sha256').update(bytes).digest('hex')===row.sha)??null;

function loadPinned(lfeaCheckout){
  const lfea=resolve(lfeaCheckout);
  const git=(...args)=>execFileSync('git',['-C',lfea,...args],{encoding:'utf8',windowsHide:true}).trim();
  if(git('rev-parse','HEAD')!==BM3_LFEA_SOURCE_REVISION||git('status','--porcelain','--untracked-files=all','--','src','package.json','package-lock.json'))
    throw Error('BM3 requires an unmodified LFEA #50 source checkout at '+BM3_LFEA_SOURCE_REVISION+'.');
  return rel=>import(pathToFileURL(join(lfea,'src',rel)).href);
}

export function bm3RestraintEvidence(label, row, units, isUnset){
  const present=v=>Number.isFinite(v)&&!isUnset(v);
  if(present(row.CNODE)&&row.CNODE!==0)throw Error('Connected restraint is outside this BM3 projection.');
  if(label==='ANC')return {kind:'ANCHOR',frame:'GLOBAL',direction:null,sourceType:label};
  const sourceAxis=/^[+-]?[XYZ]$/u.test(label)?label.at(-1):null;
  const vector=[row.XCOSINE,-row.ZCOSINE,row.YCOSINE];
  const idx=vector.findIndex(x=>Math.abs(x)===1);
  if(idx<0||vector.some((x,i)=>i!==idx&&x!==0)||(!sourceAxis&&!['GUI','LIM'].includes(label)))throw Error('Unsupported BM3 restraint '+label+'.');
  const direction='XYZ'[idx];
  if(sourceAxis&&direction!==({X:'X',Y:'Z',Z:'Y'})[sourceAxis])throw Error('BM3 restraint type and vector disagree.');
  const sign=/^[+-]/u.test(label)?(label[0]==='-'?-1:1)*(sourceAxis==='Z'?-1:1):null;
  return {kind:label==='GUI'?'GUIDE':label==='LIM'?'LINESTOP':direction==='Z'?'REST':'GUIDE',frame:'GLOBAL',direction,
    unilateral:sign!==null,...(sign===null?{}:{unilateralSign:sign}),sourceType:label,
    ...(present(row.FRIC_COEF)?{friction:row.FRIC_COEF}:{}),
    ...(present(row.GAP)?{gap:row.GAP*units.length*1000}:{}),
    ...(present(row.STIFFNESS)&&row.STIFFNESS>0?{spring_N_per_mm:row.STIFFNESS*units.translationalStiffness/1000}:{}),
  };
}

export function verifyReviewedBendEnd({ends,sourceNode,declaredK,reportRows,compiledK}){
 if(ends?.count==null||![0,1,2].includes(ends.count))
  throw Error('Bend '+sourceNode+': '+(ends?.issue??'No explicit supported flange count')+'.');
 const matches=reportRows.filter(row=>row.node===Number(sourceNode));
 if(matches.length>1)throw Error('Bend '+sourceNode+': ambiguous OUT bend records.');
 if(matches.length===1&&matches[0].flangedEnds!==ends.count)
  throw Error('Bend '+sourceNode+': ACCDB and OUT flange counts disagree.');
 if(ends.count===2)throw Error('Bend '+sourceNode+': two-flange correction is not verified for reviewed replay.');
 if(declaredK==null)return;
 if(!Number.isFinite(declaredK)||declaredK<=0)throw Error('Bend '+sourceNode+': invalid explicit K override.');
 if(ends.count===1)throw Error('Bend '+sourceNode+': explicit K override plus flange correction is not verified.');
 if(!Number.isFinite(compiledK)||Math.abs(compiledK-declaredK)>1e-9)
  throw Error('Bend '+sourceNode+': compiled stiffness did not preserve the explicit K override.');
}

// Source-only inputs to the separate case-SIF display. The solver's precomputed
// rigidity is independent of this display. This importer admits only pinned BM3 jobs.
export function bm3BendSifBasis(raw,row,units,calculate,ends){
 if(ends?.count!==0&&!ends?.correction)return null;
 const od=raw?.DIAMETER*units.length, wall=raw?.WALL_THICK*units.length;
 const radius=row?.RADIUS*units.length, modulus=raw?.MODULUS*units.emodulus;
 const slots=Array.from({length:9},(_,i)=>raw?.['PRESSURE'+(i+1)]);
 if(![od,wall,radius,modulus,units.pressure].every(Number.isFinite)
  ||!(wall>0&&od>2*wall&&radius>od/2&&modulus>0&&units.pressure>0)
  ||!Number.isFinite(slots[0])||slots[0]<0)return null;
 const maximum=Math.max(...slots.filter(x=>Number.isFinite(x)&&x>=0));
 const at=p=>{
  const pressure=p*units.pressure;
  const f=calculate({outerDiameter:od,wallThickness:wall,bendRadius:radius,elasticModulus:modulus,pressure}).displacementSifs;
  return {pressureMPa:pressure/1e6,inPlane:Math.max(1,f.inPlaneBending*(ends.correction?.coefficient??1)),outOfPlane:Math.max(1,f.outOfPlaneBending*(ends.correction?.coefficient??1)),torsional:f.torsional};
 };
 return {p1:at(slots[0]),maximum:at(maximum),maximumSlot:slots.indexOf(maximum)+1};
}

export function reviewedSustainedProfile(bytes, profileJson, reportBytes){
 const profile=JSON.parse(profileJson), replay=profile.sustainedReplay;
 const sha=createHash('sha256').update(bytes).digest('hex');
 const reportHash=reportBytes?createHash('sha256').update(reportBytes).digest('hex'):null;
 if(!replay||profile.schema!=='lfea-accdb-job-profile/v1'||profile.sourceSha256!==sha||
    !reportHash||reportHash!==replay.reportSha256||
    replay.edition!=='B31_3_2022_B31J_2017'||!['NONE','TRANSLATION'].includes(replay.bourdon)||
    typeof replay.smooth90!=='boolean'||!Number.isInteger(replay.caseNumber)||replay.caseNumber<1||
    replay.expression!=='W+P1'||!Number.isFinite(replay.ambientC)||replay.ambientC<=-273.15||
    profile.thermal!==undefined&&(!Number.isFinite(profile.thermal.installationTemperature)||
      Math.abs(profile.thermal.installationTemperature-(replay.ambientC+273.15))>1e-6)||
    typeof replay.name!=='string'||!replay.name.trim()||!profile.evidence?.trim())
   throw Error('Non-pinned ACCDB requires a source-bound sustained W+P1 profile with reviewed execution settings.');
 const report=Buffer.from(reportBytes).toString('latin1');
 const ambient=report.match(/Ambient Temperature\s*\.{2,}\s*([-+]?\d+(?:\.\d+)?)\s*C\b/iu);
 const bourdon=report.match(/Bourdon Option\s*\.{2,}\s*(\d+(?:\.\d+)?)/iu);
 const loadCase=new RegExp('^\\s*'+replay.caseNumber+'\\s*\\(SUS\\)\\s*W\\+P1[ \\t]*\\r?$','imu');
 if(!/B31\.3\s*[-(]\s*2022/iu.test(report)||!/\bB31J\b/iu.test(report)||!loadCase.test(report)||
    !ambient||Number(ambient[1])!==replay.ambientC||!bourdon||Number(bourdon[1])!==(replay.bourdon==='TRANSLATION'?1:0))
    throw Error('Sustained profile disagrees with the CAESAR report edition, case, ambient or Bourdon mode.');
 return {...replay,name:replay.name.trim(),sha,sourceReplay:true};
}

// The original edition/report remain the source of record. These explicitly
// requested changes are valid only for the already reviewed sustained route.
export function bm3ProjectionChoice(source,ends,requested){
 if(requested==null)return {model:source,override:null};
 if(!source.sourceReplay||typeof requested!=='object'||Array.isArray(requested)
   ||Object.keys(requested).some(key=>!['edition','unflanged'].includes(key)))
  throw Error('Mechanical reprojection requires a supported reviewed source case.');
 const {edition,unflanged}=requested;
 if(edition!==undefined&&edition!=='B31_3_2018_APPENDIX_D')
  throw Error('Only the Appendix D alternate edition is available for this reviewed case.');
 if(unflanged!==undefined){
  const declared=unflanged&&ends.get(unflanged.owner);
  if(declared?.count!==1||declared.pointer!==unflanged.pointer)
   throw Error('Flange removal requires the exact source-declared one-flange bend and pointer.');
 }
 if(edition&&[...ends].some(([owner,end])=>end.count!==0&&owner!==unflanged?.owner))
  throw Error('Appendix D what-if is supported here only for unflanged bends. Single- or two-end Appendix D corrections have not been qualified.');
 const override={...(edition?{edition}:{}),...(unflanged?{unflanged:{owner:unflanged.owner,pointer:unflanged.pointer}}:{})};
 if(!Object.keys(override).length)return {model:source,override:null};
 return {model:edition?{...source,edition,smooth90:false}:source,override};
}

export async function convertBm3Accdb(bytes,lfeaCheckout,profileJson,reportBytes,requested){
  const sourceModel=identifyBm3(bytes)??reviewedSustainedProfile(bytes,profileJson,reportBytes);
  const load=loadPinned(lfeaCheckout);
  const [
    {readLfeaAccdbSource,createLfeaAccdbIntake,prepareLfeaAccdbPreFlight},
    {readLfeaAccdbJobProfile}, {accdbRestraintTypeCorrespondence}, {isCaesarUnsetSentinel},
    {calculateBendFactors,calculateB31JWeldingTeeFactors}, {resolveAccdbUnitScale}, {sealInputXmlProductionBendFactorAuthority}, {sealInputXmlProductionBranchFactorAuthority},
  ]=await Promise.all([
    load('workspace/lfea-accdb-source.js'),load('workspace/lfea-accdb-job-profile.js'),
    load('core/geometry/adapters/accdb-restraint-type-correspondence.js'),
    load('core/geometry/adapters/caesar-unset-sentinel.js'),
    load('core/linear-fea-b31-factor-calculator/equations.js'),
    load('core/geometry/adapters/accdb-unit-system.js'),
    load('core/linear-piping-analysis-consumer/inputxml-production-bend-factor-authority.js'),
    load('core/linear-piping-analysis-consumer/inputxml-production-branch-factor-authority.js'),
  ]);
  const fileName=sourceModel.name+'.ACCDB';
  const original=await readLfeaAccdbSource({name:fileName,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)},{retainUnresolvedGeometry:true});
  if(sourceModel.sourceReplay){
   const job=original.tables.INPUT_CONTROL?.rows?.[0]?.JOBNAME?.trim();
   const jobNames=Buffer.from(reportBytes).toString('latin1').split(/\r?\n/u)
     .flatMap(line=>line.match(/^\s*Job Name:\s*(.*?)\s*$/iu)?.[1]??[]);
   if(!job||!jobNames.some(name=>name.toUpperCase()===job.toUpperCase()))
     throw Error('The report job does not match the ACCDB control record.');
  }
  const rawProfile=JSON.parse(profileJson);
  const rawOnly=sourceModel.sourceReplay&&!rawProfile.thermal&&!rawProfile.includeRigidTeeLoad&&
    ['reducers','selectedHangers','prescribedZeroD1'].every(key=>rawProfile[key]===undefined);
  // A reviewed reducer may be needed to build the source geometry; inspect
  // bend ends only after the existing source-bound profile has been applied.
  const {source:src,thermalBasis,label}=rawOnly?{source:original,
    thermalBasis:{installationTemperature:sourceModel.ambientC+273.15,meanCoefficientCurveByMaterial:{}},
    label:rawProfile.evidence}:readLfeaAccdbJobProfile(profileJson,original);
  assert.equal(src.sha256,sourceModel.sha);
  if(!src.sourceBundle)throw Error('BM3 source geometry is unavailable: '+(src.geometryError?.message??src.geometryError??'no usable geometry'));
  const bendEvidence=bm3BendEndEvidence(src);
  const {model,override}=bm3ProjectionChoice(sourceModel,bendEvidence,requested);
  assert.ok(Object.keys(src.tables).every(k=>k.startsWith('INPUT_')),'Result tables must never enter SA import.');
  const intake=createLfeaAccdbIntake(src,{requestedCaseIds:['IXP-W']});
  const authority={editionProfileId:model.edition,sourceId:override?.edition?'SA_BM3_EXPLICIT_WHAT_IF_EDITION':'SA_BM3_CAESAR_OUT_JOB_EDITION',sourceRevision:model.sha};
  const pre=prepareLfeaAccdbPreFlight(src,intake,{
    bourdonMode:'NONE',
    bendFactorAuthority:sealInputXmlProductionBendFactorAuthority({...authority,authorityId:'BM3-BEND-'+model.name,smooth90FlexibilityCorrection:model.smooth90}),
    branchFactorAuthority:sealInputXmlProductionBranchFactorAuthority({...authority,authorityId:'BM3-BRANCH-'+model.name}),
    preparationOptions:{authorityOptions:{thermalDefaultBasis:rawOnly?null:thermalBasis}},
  });
  if(pre.status==='BLOCK')throw Error('BM3 source preparation blocked: '+pre.preparation.findings.filter(x=>x.disposition==='BLOCK').map(x=>x.message).join(' '));
  const units=src.sourceBundle.unitSystem.rawToSi;
  const supports=[];
  for(const raw of src.tables.INPUT_HANGERS?.rows??[]){
    if(!(raw.SPRING_RATE>0&&raw.COLD_LOAD>0&&raw.NUM_HANGERS>0))throw Error('Unresolved spring hanger '+raw.NODE+'.');
    supports.push({station:String(raw.NODE),raw,mechanics:{kind:'HANGER',frame:'GLOBAL',direction:'Z',sourceType:'CAESAR_SELECTED_HANGER',
      spring_N_per_mm:raw.NUM_HANGERS*raw.SPRING_RATE*units.translationalStiffness/1000,
      preload_N:raw.NUM_HANGERS*raw.COLD_LOAD*units.force}});
  }
  for(const raw of src.tables.INPUT_DISPLMNT?.rows??[]){
    if(!Number.isInteger(raw.NODE_NUM)||raw.NODE_NUM<=0||raw.VECTOR_NUM!==1)continue;
    const zero=['DX','DY','DZ','RX','RY','RZ'].every(k=>raw[k]===0);
    if(!zero)throw Error('Only the reviewed all-zero D1 vectors are supported by this projection.');
    supports.push({station:String(raw.NODE_NUM),raw,mechanics:{kind:'PRESCRIBED_DISPLACEMENT',frame:'GLOBAL',sourceType:'CAESAR_D1',
      vector:1,translation_mm:[0,0,0],rotation_rad:[0,0,0]}});
  }
  const mechanicalInputs=await compileBm3MechanicalInputs(load,pre);
  const weldolets=bm3WeldoletGeometry({edition:model.edition,declarations:src.tables.INPUT_SIFTEES.rows,
    members:mechanicalInputs.members,segments:pre.preparation.sourcePreparation.normalizedGeometry.segments,
    existingTees:mechanicalInputs.tees,weldingFactors:calculateB31JWeldingTeeFactors,lengthToMm:units.length*1000,isUnset:isCaesarUnsetSentinel,
    allowNonAdjacentNominalRigid:JSON.parse(profileJson).weldoletHeaderBasis==='CAESAR_NOMINAL_NON_ADJACENT_RIGID'});
  mechanicalInputs.tees.push(...weldolets.tees);
  mechanicalInputs.unmodeledWeldolets=weldolets.unmodeled;
  mechanicalInputs.weldoletSifEvidence=weldolets.sifEvidence;
  assert.equal(bendEvidence.size,mechanicalInputs.bends.length,'BM3 bend declaration coverage changed.');
  const elementByBend=new Map(src.sourceBundle.elementRecords.map(el=>['BEND-'+el.accdbElementId,el]));
  const unitsRow=src.tables.INPUT_UNITS.rows[0];
  const factorUnits={...units,emodulus:resolveAccdbUnitScale(unitsRow,'emodulus').factor,
    pressure:resolveAccdbUnitScale(unitsRow,'pressure').factor};
  const rowByPointer=new Map(src.tables.INPUT_BENDS.rows.map(row=>[row.BEND_PTR,row]));
  const reportBends=model.sourceReplay?readCaesarBendRanges(Buffer.from(reportBytes).toString('latin1')):[];
  mechanicalInputs.bends=mechanicalInputs.bends.map(bend=>{
    const ends=bendEvidence.get(bend.owner);
    assert.ok(ends,'Missing ACCDB bend pointer for '+bend.owner);
    const el=elementByBend.get(bend.owner);
    const row=ends.issue?null:rowByPointer.get(ends.pointer);
    const kField=row?.KFACTOR;
    const declaredK=Number.isFinite(kField)&&kField>0?kField:null;
    if(model.sourceReplay){
      // OUT declarations corroborate source identity only; no reference factors enter the frame.
      const explicitK=kField==null||kField===0||Number.isFinite(kField)&&isCaesarUnsetSentinel(kField)?null:kField;
      verifyReviewedBendEnd({ends,sourceNode:el.toNodeId,declaredK:explicitK,reportRows:reportBends,compiledK:bend.k});
    }
    const raw=el.rawAttributes, present=v=>Number.isFinite(v)&&!isCaesarUnsetSentinel(v)&&v>=0;
    const pressureMPa=value=>present(value)?value*factorUnits.pressure/1e6:null;
    const elbowPressureInputs={
      slotsMPa:Array.from({length:9},(_,i)=>pressureMPa(raw['PRESSURE'+(i+1)])),
      hydroMPa:pressureMPa(raw.HYDRO_PRESSURE),
    };
    let adjusted=bend, effectiveEnds=ends;
     const removed=override?.unflanged?.owner===bend.owner;
     if(removed)effectiveEnds={...ends,count:0,override:'REMOVE_END_CORRECTION',sourceCount:1};
     if(model.sourceReplay&&ends.count===1&&!removed){
      const diameter=raw.DIAMETER*units.length, wall=raw.WALL_THICK*units.length, radius=row.RADIUS*units.length;
      if(!(diameter>2*wall&&wall>0&&radius>diameter/2))throw Error('Invalid flanged elbow section.');
      const h=wall*radius/((diameter-wall)/2)**2, coefficient=h**(1/6), k=Math.max(1,bend.k*coefficient);
      const ratio=bend.k/k;
      adjusted={...bend,k,rigidity:{...bend.rigidity,EIy_Nmm2:bend.rigidity.EIy_Nmm2*ratio,EIz_Nmm2:bend.rigidity.EIz_Nmm2*ratio}};
      effectiveEnds={...ends,correction:{rule:'B31J_SINGLE_FLANGED_H_1_6',characteristic:h,coefficient}};
    }
    return {...adjusted,elbowPressureInputs,flangedEnds:effectiveEnds,sourceNode:String(el.toNodeId),
      declaredK,
      hasSourceInletStation:[1,2,3].some(k=>row?.["ANGLE"+k]===0&&row["NODE"+k]>0),
      caseSifBasis:bm3BendSifBasis(el.rawAttributes,row,factorUnits,calculateBendFactors,effectiveEnds)};
  });
  const summary={name:model.name,edition:model.edition,smooth90:model.smooth90,bourdon:model.bourdon??'NONE',
    ...(model.sourceReplay?{sustainedReplay:{caseNumber:model.caseNumber,expression:model.expression,reportSha256:model.reportSha256,ambientC:model.ambientC}}:{}),
    thermalBasis,jobProfileSha256:createHash('sha256').update(profileJson).digest('hex'),reviewedProjection:BM3_LFEA_SOURCE_REVISION,
    includeRigidTeeLoad:JSON.parse(profileJson).includeRigidTeeLoad===true,label,
    ...(override?{projectionOverride:override,sourceEdition:sourceModel.edition}:{}),
    mechanicalInputs};
  return projectAccdbSource({src,sp:pre.preparation.sourcePreparation,accdbRestraintTypeCorrespondence,
    job:{summary,supports,originalReducerRows:original.tables.INPUT_REDUCERS?.rows??[],mapRestraint:(label,raw)=>bm3RestraintEvidence(label,raw,units,isCaesarUnsetSentinel)}});
}
