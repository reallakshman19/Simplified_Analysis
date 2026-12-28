import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {ISO_MATERIAL_CODES,ISO_MATERIAL_REVISION,validateIsoMaterialPack} from '../material/isoMaterialLibrary.js';
import {appendHistory} from '../commands/historyRetention.js';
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
export async function previewCii14MaterialReview(s,confirmed,loadPack){
 if(!confirmed||s.interactionMode!=='edit')return fail('Confirm cold-property review only in Edit mode.');
 const src=s.sourceModel;if(!src?.cii14GeometryReview||!src.rawText||src.cii14GeometryReview.materialReview)return fail('Original unreviewed native CII envelope required; Undo before replacing an existing review.');
 try{const n=await verifyCii14NativeReview(src.rawText),packs=Object.fromEntries(await Promise.all(ISO_MATERIAL_CODES.map(async c=>[c,await loadPack(c)])));
  const receipt=reviewCii14MaterialCandidates(n,packs);
  return {ok:true,receipt,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
 }catch(e){return fail(String(e.message??e));}
}
export function commitCii14MaterialReview(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit'||s.sourceModel.cii14GeometryReview.materialReview||p.receipt?.authority!=='EXPLICIT_REVIEW_ONLY_NOT_CODE_ALLOWABLE_OR_SOLVER_RELEASE')return null;
 return {sourceModel:{...s.sourceModel,cii14GeometryReview:{...s.sourceModel.cii14GeometryReview,materialReview:p.receipt}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}
