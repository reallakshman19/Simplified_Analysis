import {stableJson} from './ciiReviewCustody.js';
import {ISO_MATERIAL_CODES,ISO_MATERIAL_REVISION,validateIsoMaterialPack} from '../isoMaterialLibrary.js';
import {verifyCii14NativeReview} from './cii14NativeReview.js';
import {pushIsoHistory} from '../isoRouteModel.js';
const fields=['coldModulusMPa','poisson','pipeDensityKgM3'];
const dbField={coldModulusMPa:'coldModulusMPa',poisson:'poisson',pipeDensityKgM3:'densityKgM3'};
const valid=(key,v)=>Number.isFinite(v)&&v>0&&(key!=='poisson'||v<.5);
const fail=reason=>({ok:false,reason});
export function reviewCii14MaterialCandidates(native,packs){
 if(native.status!=='VERIFIED_ORIGINAL_BYTES'||native.memberInputs?.status!=='NATIVE_FIELDS_REVIEWED')throw Error('Verified original native members required.');
 const pool=new Map();
 for(const code of ISO_MATERIAL_CODES){
  const pack=validateIsoMaterialPack(packs[code],code);
  for(const r of pack.materials){const list=pool.get(r.number)??[];list.push({code,ordinal:r.ordinal,name:r.name,record:r});pool.set(r.number,list);}
 }
 const rows=native.memberInputs.rows.map(r=>{
  const all=pool.get(r.materialId)??[],code=r.explicitCodeId===null?null:String(r.explicitCodeId),exact=code===null?[]:all.filter(v=>v.code===code),eligible=exact.length?exact:all;
  const props=Object.fromEntries(fields.map(key=>{
   const raw=r[key],choices=eligible.map(x=>x.record[dbField[key]]),values=[...new Set(choices)];
   if(raw!==null)return [key,{value:raw,basis:valid(key,raw)?(key==='pipeDensityKgM3'&&r.pipeDensityStatus==='TINY_EXPLICIT_REVIEW_REQUIRED'?'NATIVE_EXPLICIT_TINY_REVIEW':'NATIVE_EXPLICIT'):'NATIVE_EXPLICIT_INVALID_HOLD',candidates:[]}];
   if(!choices.length||values.length!==1||!valid(key,values[0]))return [key,{value:null,basis:choices.length?'AMBIGUOUS_OR_INVALID_HOLD':'NO_MATERIAL_ID_HOLD',candidates:values}];
   return [key,{value:values[0],basis:exact.length?'EXACT_NATIVE_CODE_ID':'INVARIANT_ACROSS_ALL_CODE_SHARDS',candidates:values}];
  }));
  return {element:r.element,sourceLine:r.sourceLine,from:r.from,to:r.to,materialId:r.materialId,nativeCode:code,codeDisposition:code===null?'NOT_DECLARED':exact.length?'MATCHED_NUMERIC_CODE_NOT_EDITION':'DECLARED_CODE_HAS_NO_MATCH',records:eligible.map(({code,ordinal,name})=>({code,ordinal,name})),properties:props};
 });
 const totals={elements:rows.length,proposed:0,preserved:0,tiny:0,unresolved:0,codeMismatch:0};
 for(const r of rows){if(r.codeDisposition==='DECLARED_CODE_HAS_NO_MATCH')totals.codeMismatch++;for(const p of Object.values(r.properties)){if(p.basis==='NATIVE_EXPLICIT')totals.preserved++;else if(p.basis==='NATIVE_EXPLICIT_TINY_REVIEW')totals.tiny++;else if(p.basis.endsWith('_HOLD'))totals.unresolved++;else totals.proposed++;}}
 return {schema:'cii14-cold-material-review/v1',sourceSha256:native.sourceSha256,libraryRevision:ISO_MATERIAL_REVISION,authority:'EXPLICIT_REVIEW_ONLY_NOT_CODE_ALLOWABLE_OR_SOLVER_RELEASE',analysisRelease:'BLOCKED',totals,rows};
}

export async function previewCii14MaterialReview(doc,confirmed,loadPack){
 if(!confirmed||!doc.cii14SourceReview||doc.cii14SourceReview.materialReview)return fail('Confirm original cold-property review; Undo before replacing existing evidence.');
 try{const n=await verifyCii14NativeReview(doc.cii14SourceReview.rawText),packs=Object.fromEntries(await Promise.all(ISO_MATERIAL_CODES.map(async c=>[c,await loadPack(c)])));
  return {ok:true,doc,receipt:reviewCii14MaterialCandidates(n,packs)};
 }catch(e){return fail(String(e.message??e));}
}
export function applyCii14MaterialReview(doc,p){
 if(!p?.ok||p.doc!==doc||doc.cii14SourceReview.materialReview||p.receipt?.authority!=='EXPLICIT_REVIEW_ONLY_NOT_CODE_ALLOWABLE_OR_SOLVER_RELEASE')return null;
 return {...doc,history:pushIsoHistory(doc).history,cii14SourceReview:{...doc.cii14SourceReview,materialReview:p.receipt}};
}

export async function verifyCii14MaterialArchive(doc,loadPack){
 const saved=doc.cii14SourceReview?.materialReview;if(!saved)return true;
 const n=await verifyCii14NativeReview(doc.cii14SourceReview.rawText),packs=Object.fromEntries(await Promise.all(ISO_MATERIAL_CODES.map(async c=>[c,await loadPack(c)])));
 if(stableJson(saved)!==stableJson(reviewCii14MaterialCandidates(n,packs)))throw Error('CII14 material review receipt differs from verified original bytes or data shards.');
 return true;
}
