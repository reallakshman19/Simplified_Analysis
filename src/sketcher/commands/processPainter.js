// Pick committed donor process values only. Working fields are staged in
// Sketcher engineering units; source/allowable design-only inputs are
// separately labelled reference evidence, never solver/code authority.
import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
const finite=Number.isFinite,blank=v=>v===null||v===undefined||v==='',valid=v=>typeof v==='number'&&finite(v),record=x=>x&&typeof x==='object'&&!Array.isArray(x),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const PROCESS_PAINT_FIELDS=Object.freeze({temperature_C:['operating','designTemperature_C'],pressure_barg:['operating','designPressure_barg'],fluidDensity_kg_m3:['contents','fluidDensity_kg_m3'],insulation_mm:['insulation','thickness_mm'],insulationDensity_kg_m3:['insulation','density_kg_m3']});
export const PROCESS_REFERENCE_FIELDS=Object.freeze(['installation_C','externalPressure_MPa','allowableMPa','axialBasis','corrosion_mm','millTolerance_pct','qualityFactor','weldStrengthFactor','coefficientY','sourceDescription']);
const referenceKeys=new Set(PROCESS_REFERENCE_FIELDS);
const allowedAxial=['CLOSED_END_EXTENSION','MEMBRANE_ONLY','AXIAL_INCLUDED_IN_FRAME','OPEN_END','UNSPECIFIED'];
const read=(p,k)=>{const [g,f]=PROCESS_PAINT_FIELDS[k];return p[g]?.[f]??p[f]??(k==='insulation_mm'?p.insulationThickness_mm:null);};
const validField=(k,v)=>valid(v)&&(k==='temperature_C'?v>=-273.15:k==='pressure_barg'?v>=-1.01325:v>=0);
const validRef=(k,v)=>k==='axialBasis'?allowedAxial.includes(v):k==='sourceDescription'?typeof v==='string'&&v.trim()&&v.length<=500:valid(v)&&(k==='installation_C'?v>=-273.15:k==='millTolerance_pct'?v>=0&&v<100:['qualityFactor','weldStrengthFactor'].includes(k)?v>0&&v<=1:k==='allowableMPa'?v>0:v>=0);
function committedReferences(p){
 const m=p.ptsNativeMember?.meta??{},u=p.sourceProcess??{},old=p.processPaintReview?.reference??{};
 // PTS native source temperatures °F / pressure MPa; ordinary UXML source
 // process normalized °C/MPa. Never reinterpret absolute or unknown pressure.
 const fields={installation_C:valid(m.tInstall)?(m.tInstall-32)*5/9:u.temperatureInstall_C,externalPressure_MPa:m.externalMPa??u.externalPressure_MPa,allowableMPa:m.allowableMPa??u.allowableMPa,axialBasis:m.axialBasis??u.pressureAxialBasis,corrosion_mm:m.corrosionMm??u.corrosion_mm,millTolerance_pct:valid(m.millTolerance)?m.millTolerance:u.millTolerance_pct,qualityFactor:m.qualityFactor??u.qualityFactor,weldStrengthFactor:m.weldStrengthFactor??u.weldStrengthFactor,coefficientY:m.coefficientY??u.coefficientY,sourceDescription:m.source??u.sourceDescription};
 return Object.fromEntries(Object.entries({...old,...Object.fromEntries(Object.entries(fields).filter(([k,v])=>validRef(k,v)))}).filter(([k,v])=>referenceKeys.has(k)&&validRef(k,v)));
}
export function pickCommittedProcess(s,id){
 const idx=connectionIndex(s.segments);if(s.interactionMode==='view'||idx.byId.size!==s.segments.length||!idx.byId.has(id))return null;
 const m=idx.byId.get(id),p=m.properties??{},src=p.sourceProcess??{},raw=p.ptsNativeMember?.meta??{},fallback={temperature_C:valid(raw.tOperate)?(raw.tOperate-32)*5/9:src.temperature_C,pressure_barg:valid(raw.internalMPa)?raw.internalMPa*10:valid(src.pressure_MPa)&&src.format==='UXML'&&src.pressureBasis!=='ABSOLUTE'?src.pressure_MPa*10:null,fluidDensity_kg_m3:raw.fluidDensityKgM3??src.fluidDensity_kg_m3,insulation_mm:raw.insulationMm??src.insulation_mm,insulationDensity_kg_m3:raw.insulationDensityKgM3??src.insulationDensity_kg_m3};
 const working={},basis={};
 for(const k of Object.keys(PROCESS_PAINT_FIELDS)){const v=read(p,k);if(validField(k,v)){working[k]=v;basis[k]='COMMITTED_WORKING';}else if(blank(v)&&validField(k,fallback[k])){working[k]=fallback[k];basis[k]='DECLARED_SOURCE';}}
 const reference=committedReferences(p);
 return Object.keys(working).length||Object.keys(reference).length?{donorId:id,working,reference,basis,revision:s.modelRevision,epoch:s.interactionEpoch}:null;
}
export function previewProcessPaint(s,request){
 const donor=pickCommittedProcess(s,request?.donorId),idx=connectionIndex(s.segments),ids=request?.ids,fields=request?.fields,errors=[],issues=[],changes=[],skipped=[],edits=[];
 const issue=(id,field,reason)=>{const message=id+': '+reason;errors.push(message);issues.push({id,field,message});};
 if(!donor||!request||!Array.isArray(ids)||!ids.length||ids.includes(donor.donorId)||new Set(ids).size!==ids.length||!Array.isArray(fields)||!fields.length||new Set(fields).size!==fields.length||!['fill','overwrite'].includes(request.mode)||!same(donor,request.donor))return {ok:false,errors:['Choose a different committed donor and unique checked destination(s); pick again if stale.'],issues:[]};
 if(fields.some(k=>!Object.hasOwn(donor.working,k)&&!Object.hasOwn(donor.reference,k)))return {ok:false,errors:['Donor field unavailable or invalid.'],issues:[]};
 for(const id of ids){
  const m=idx.byId.get(id),orig=m?.properties??{};if(!m){issue(id,null,'destination missing');continue;}
  if(m.manualLock||orig.manualLock||orig.locked){issue(id,null,'manual lock');continue;}
  let p=orig,ref={...orig.processPaintReview?.reference},refChanged=false,local=[];
  for(const k of fields){
   if(orig.manualLocks?.[k]||orig.lockedFields?.includes?.(k)){issue(id,k,'field locked');continue;}
   const isReference=Object.hasOwn(donor.reference,k),v=isReference?donor.reference[k]:donor.working[k],before=isReference?ref[k]??null:read(orig,k);
   if(request.mode==='fill'&&!blank(before)){skipped.push({id,field:k,value:before});continue;}
   if(before===v)continue;
   if(isReference){ref[k]=v;refChanged=true;}else{const [g,key]=PROCESS_PAINT_FIELDS[k];p={...p,[g]:{...p[g],[key]:v},engineeringTableProvenance:{...p.engineeringTableProvenance,[k]:{basis:'REVIEWED_PROCESS_DONOR',sourceMemberId:donor.donorId,donorBasis:donor.basis[k],...(k==='pressure_barg'?{pressureBasis:'gauge'}:{})}}};}
   local.push({id,field:k,before,after:v,referenceOnly:isReference});
  }
  if(local.length){if(refChanged)p={...p,processPaintReview:{reference:ref,referenceOnly:true,provenance:{...orig.processPaintReview?.provenance,...Object.fromEntries(local.filter(x=>x.referenceOnly).map(x=>[x.field,donor.donorId]))}}};changes.push(...local);edits.push({id,segments:[{...m,properties:p}]});}
 }
 if(errors.length||!changes.length)return {ok:false,errors:errors.length?errors:['No eligible changes. Zero is not blank.'],issues,skipped};
 return {ok:true,request:structuredClone(request),nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch,changes,skipped,issues:[],edits};
}
export function processPaintCurrent(s,p){return !!p?.ok&&s.interactionMode!=='view'&&s.nodes===p.nodes&&s.segments===p.segments&&s.sourceModel===p.sourceModel&&s.modelRevision===p.revision&&s.interactionEpoch===p.epoch;}
export function commitProcessPaint(s,p){if(!processPaintCurrent(s,p))return null;const q=previewProcessPaint(s,p.request);return q.ok&&same(q.changes,p.changes)?multiSpanTransaction(s,q.edits,{}):null;}
