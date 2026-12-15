import {normalizeTangentialStiffness} from './loadCases.js';
import {BOURDON_MODES} from './sourceMechanics.js';

export const BM3_BOURDON_MODES=Object.freeze(['NONE',...BOURDON_MODES]);
const caseKey=id=>/^[1-9]\d{0,3}$/u.test(id);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
export const validBm3Multiplier=v=>Number.isFinite(v)&&v>=0;

export const validBm3BendFactor=v=>Number.isFinite(v)&&v>=1;
export const BM3_BEND_FIELDS=Object.freeze(['k','sustainedInPlane','sustainedOutOfPlane']);
export function normalizeBm3Overrides(raw,notes=[]){
 const out={};
 if(!record(raw))return out;
 if(raw.ambientC!=null){
  if(Number.isFinite(raw.ambientC)&&raw.ambientC>-273.15)out.ambientC=raw.ambientC;
  else notes.push('Invalid reviewed-case ambient temperature; source temperature kept.');
 }
 if(raw.bourdon!=null){
  if(BM3_BOURDON_MODES.includes(raw.bourdon))out.bourdon=raw.bourdon;
  else notes.push('Invalid reviewed-case Bourdon override; source setting kept.');
 }
 const kt=normalizeTangentialStiffness(raw.tangentialStiffnessNPerMm,notes);
 if(kt!=null)out.tangentialStiffnessNPerMm=kt;
 if(record(raw.frictionMultipliers)){
  const entries=Object.entries(raw.frictionMultipliers).filter(([id,v])=>caseKey(id)&&validBm3Multiplier(v));
  if(entries.length!==Object.keys(raw.frictionMultipliers).length)notes.push('Invalid reviewed-case friction multiplier ignored.');
  if(entries.length)out.frictionMultipliers=Object.fromEntries(entries);
 }
 if(record(raw.bendFactors)){
  const cases=Object.entries(raw.bendFactors).flatMap(([id,value])=>{
   if(!caseKey(id)||!record(value))return [];
   const bends=Object.entries(value).flatMap(([owner,rawFields])=>{
    if(!/^BEND-[1-9]\d*$/u.test(owner)||!record(rawFields))return [];
    const fields=Object.fromEntries(BM3_BEND_FIELDS.filter(key=>validBm3BendFactor(rawFields[key])).map(key=>[key,rawFields[key]]));
    if(Object.keys(fields).length!==Object.keys(rawFields).length)notes.push('Invalid explicit bend factor ignored.');
    return Object.keys(fields).length?[[owner,fields]]:[];
   });
   return bends.length?[[id,Object.fromEntries(bends)]]:[];
  });
  if(cases.length)out.bendFactors=Object.fromEntries(cases);
 }
 return out;
}

export function normalizeBm3ReviewProfile(raw,notes=[]){
 if(raw==null)return null;
 if(!record(raw)||!/^[a-f0-9]{64}$/u.test(raw.digest??'')){
  notes.push('Reviewed-case settings lack a valid ACCDB digest and were not loaded.');
  return null;
 }
 const mechanics=normalizeBm3Overrides(raw.mechanics,notes), elbows=raw.elbows;
 const entries=record(elbows?.overrides)?Object.entries(elbows.overrides):[];
 const valid=entries.filter(([id,v])=>caseKey(id)&&record(v)
  &&(['RECORDED','PMAX','OFF','HYDRO'].includes(v.pressure)||/^P[1-9]$/u.test(v.pressure??''))
  &&(v.modulus==='EC'||/^EH[1-9]$/u.test(v.modulus??'')));
 if(valid.length!==entries.length)notes.push('Invalid reviewed elbow settings were ignored.');
 return {digest:raw.digest,mechanics,elbows:{digest:raw.digest,
  mode:elbows?.mode==='CUSTOM'?'CUSTOM':'RECORDED',overrides:Object.fromEntries(valid.map(([id,{pressure,modulus}])=>[id,{pressure,modulus}]))}};
}

export function bm3WhatIf(elbow,mechanics,caseNumber){
 return (elbow?.pressure!=null&&elbow.pressure!=='RECORDED')||mechanics?.ambientC!=null||mechanics?.bourdon!=null
  ||mechanics?.tangentialStiffnessNPerMm!=null||mechanics?.frictionMultipliers?.[caseNumber]!=null||Object.keys(mechanics?.bendFactors?.[caseNumber]??{}).length>0;
}
