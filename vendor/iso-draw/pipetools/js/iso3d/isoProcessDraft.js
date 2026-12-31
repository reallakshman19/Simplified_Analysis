/** Presentation units and unsaved form values, separate from canonical F/MPa model properties. */
import { tempToDegF, pressureToMPa } from '../../../src/iso3d/isoProcessAndSupportModel.js';
const temps=new Set(['tOperate','tInstall']),pressures=new Set(['internalMPa','externalMPa']);
const finite=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
const fromF=(v,u)=>u==='C'?(v-32)*5/9:v;
const fromMPa=(v,u)=>u==='bar'?v*10:u==='psi'?v/0.006894757293168361:v;
const fmt=v=>String(Math.round(v*1e10)/1e10);
export function isoProcessDisplay(key,value,units){
 if(!finite(value))return value??'';
 return temps.has(key)?fmt(fromF(Number(value),units.tempUnit)):pressures.has(key)?fmt(fromMPa(Number(value),units.pressureUnit)):value;
}
export function convertIsoProcessDraft(values,oldUnits,newUnits){
 const out={...values};
 for(const [key,raw] of Object.entries(values)){
  if(!finite(raw))continue;
  if(temps.has(key))out[key]=isoProcessDisplay(key,tempToDegF(Number(raw),oldUnits.tempUnit),newUnits);
  if(pressures.has(key))out[key]=isoProcessDisplay(key,pressureToMPa(Number(raw),oldUnits.pressureUnit),newUnits);
 }
 return out;
}
function currentDraft(iso,segId){
 const d=iso.processDraft;
 return d?.segId===segId&&d.segments===iso.doc.segments?d:null;
}
export const getIsoProcessDraft=(iso,segId)=>currentDraft(iso,segId)?.values ?? {};
export const getIsoProcessCopy=(iso,segId)=>currentDraft(iso,segId)?.copy;
export function setIsoProcessDraft(state,segId,values,copy){
 state.iso3d={...state.iso3d,processDraft:{segId,segments:state.iso3d.doc.segments,values,copy}};
}
export function editIsoProcessDraft(state,segId,key,value){
 const iso=state.iso3d, copy=getIsoProcessCopy(iso,segId);
 const fields={...copy?.fields};
 delete fields[key];
 setIsoProcessDraft(state,segId,{...getIsoProcessDraft(iso,segId),[key]:value},
  copy && Object.keys(fields).length ? {...copy,fields} : undefined);
}
export function processDraftForApply(iso,segId){
 const values=getIsoProcessDraft(iso,segId), copy=getIsoProcessCopy(iso,segId);
 const units={temp:iso.solverConfig?.tempUnit ?? 'F',pressure:iso.solverConfig?.pressureUnit ?? 'MPa'};
 if(!copy)return {values,units};
 const converted={...values};
 for(const [key,raw] of Object.entries(values)){
  if(!finite(raw))continue;
  if(temps.has(key))converted[key]=tempToDegF(Number(raw),units.temp);
  if(pressures.has(key))converted[key]=pressureToMPa(Number(raw),units.pressure);
 }
 return {values:{...converted,...copy.fields},units:{temp:'F',pressure:'MPa'}};
}
