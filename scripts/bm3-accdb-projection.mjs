import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectAccdbSource } from './bm4l-accdb-projection.mjs';
import { compileBm3MechanicalInputs } from './bm3-source-mechanics-projection.mjs';
import { bm3WeldoletGeometry } from './bm3-weldolet-geometry.mjs';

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

// Keep ACCDB declarations separate from applied factors. TYPE is on the bend
// row, not the neighbouring component or job name.
export function bm3BendEndEvidence(src){
 const rows=new Map();
 for(const row of src.tables.INPUT_BENDS.rows){
  const matches=rows.get(row.BEND_PTR)??[];
  matches.push(row);
  rows.set(row.BEND_PTR,matches);
 }
 return new Map(src.sourceBundle.elementRecords.flatMap(el=>{
  const pointer=el.rawAttributes?.BEND_PTR;
  if(!Number.isInteger(pointer)||pointer<=0)return [];
  const matches=rows.get(pointer)??[];
  const type=matches.length===1?(matches[0].TYPE??null):null;
  const count=[0,1,2].includes(type)?type:null;
  return [['BEND-'+el.accdbElementId,{pointer,type,count}]];
 }));
}

// Source-only inputs to the separate case-SIF display. The solver's precomputed
// rigidity is independent of this display. This importer admits only pinned BM3 jobs.
export function bm3BendSifBasis(raw,row,units,calculate,ends){
 if(ends?.count!==0)return null;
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
  return {pressureMPa:pressure/1e6,inPlane:f.inPlaneBending,outOfPlane:f.outOfPlaneBending,torsional:f.torsional};
 };
 return {p1:at(slots[0]),maximum:at(maximum),maximumSlot:slots.indexOf(maximum)+1};
}

export async function convertBm3Accdb(bytes,lfeaCheckout,profileJson){
  const model=identifyBm3(bytes);
  if(!model)throw Error('This converter supports only the three reviewed BM3 ACCDB files.');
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
  const fileName=model.name+'.ACCDB';
  const original=await readLfeaAccdbSource({name:fileName,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)},{retainUnresolvedGeometry:true});
  const {source:src,thermalBasis,label}=readLfeaAccdbJobProfile(profileJson,original);
  assert.equal(src.sha256,model.sha);
  assert.ok(Object.keys(src.tables).every(k=>k.startsWith('INPUT_')),'Result tables must never enter SA import.');
  const intake=createLfeaAccdbIntake(src,{requestedCaseIds:['IXP-W']});
  const authority={editionProfileId:model.edition,sourceId:'SA_BM3_CAESAR_OUT_JOB_EDITION',sourceRevision:model.sha};
  const pre=prepareLfeaAccdbPreFlight(src,intake,{
    bourdonMode:'NONE',
    bendFactorAuthority:sealInputXmlProductionBendFactorAuthority({...authority,authorityId:'BM3-BEND-'+model.name,smooth90FlexibilityCorrection:model.smooth90}),
    branchFactorAuthority:sealInputXmlProductionBranchFactorAuthority({...authority,authorityId:'BM3-BRANCH-'+model.name}),
    preparationOptions:{authorityOptions:{thermalDefaultBasis:thermalBasis}},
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
  const bendEvidence=bm3BendEndEvidence(src);
  assert.equal(bendEvidence.size,mechanicalInputs.bends.length,'BM3 bend declaration coverage changed.');
  const elementByBend=new Map(src.sourceBundle.elementRecords.map(el=>['BEND-'+el.accdbElementId,el]));
  const unitsRow=src.tables.INPUT_UNITS.rows[0];
  const factorUnits={...units,emodulus:resolveAccdbUnitScale(unitsRow,'emodulus').factor,
    pressure:resolveAccdbUnitScale(unitsRow,'pressure').factor};
  const rowByPointer=new Map(src.tables.INPUT_BENDS.rows.map(row=>[row.BEND_PTR,row]));
  mechanicalInputs.bends=mechanicalInputs.bends.map(bend=>{
    const ends=bendEvidence.get(bend.owner);
    assert.ok(ends,'Missing ACCDB bend pointer for '+bend.owner);
    const el=elementByBend.get(bend.owner);
    const row=rowByPointer.get(ends.pointer);
    const raw=el.rawAttributes, present=v=>Number.isFinite(v)&&!isCaesarUnsetSentinel(v)&&v>=0;
    const pressureMPa=value=>present(value)?value*factorUnits.pressure/1e6:null;
    const elbowPressureInputs={
      slotsMPa:Array.from({length:9},(_,i)=>pressureMPa(raw['PRESSURE'+(i+1)])),
      hydroMPa:pressureMPa(raw.HYDRO_PRESSURE),
    };
    return {...bend,elbowPressureInputs,flangedEnds:ends,sourceNode:String(el.toNodeId),
      declaredK:Number.isFinite(row?.KFACTOR)&&row.KFACTOR>0?row.KFACTOR:null,
      hasSourceInletStation:[1,2,3].some(k=>row?.["ANGLE"+k]===0&&row["NODE"+k]>0),
      caseSifBasis:bm3BendSifBasis(el.rawAttributes,row,factorUnits,calculateBendFactors,ends)};
  });
  const summary={name:model.name,edition:model.edition,smooth90:model.smooth90,bourdon:'NONE',
    thermalBasis,jobProfileSha256:createHash('sha256').update(profileJson).digest('hex'),reviewedProjection:BM3_LFEA_SOURCE_REVISION,
    includeRigidTeeLoad:JSON.parse(profileJson).includeRigidTeeLoad===true,label,
    mechanicalInputs};
  return projectAccdbSource({src,sp:pre.preparation.sourcePreparation,accdbRestraintTypeCorrespondence,
    job:{summary,supports,mapRestraint:(label,raw)=>bm3RestraintEvidence(label,raw,units,isCaesarUnsetSentinel)}});
}
