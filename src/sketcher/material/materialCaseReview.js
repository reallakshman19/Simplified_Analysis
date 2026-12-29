// Provisional data review, never a native allowable/E override. Explicit
// project reference records the user's declared basis, not independent code authority.
import {materialIdentityForMember,evaluateMaterial} from './materialReview.js';
import {analysisProperties} from '../adapters/analysisProperties.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {multiSpanTransaction} from '../commands/multiSpanTransaction.js';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),finite=Number.isFinite;
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=512;
const stateOf=p=>{const a=analysisProperties(p);return {material:a.material??null,density:a.materialDensity_kg_m3??null,operatingTemperature:a.designTemperature_C??null,pressure:a.designPressure_barg??null,sourceProcess:p.sourceProcess??null,section:[p.pipe?.od_mm??p.od_mm??null,p.pipe?.wall_mm??p.wall_mm??null]};};
function rawOwnerCurrent(s,m){
 if(!s.sourceModel)return true;
 const source=s.sourceModel;if(!['uxml','pcf'].includes(source.format)||typeof source.rawText!=='string'||source.rawText.length>2e6)return false;
 const id=m.sourceComponentUid??m.properties?.sourceComponentUid??m.properties?.sourceRecordId;
 try{const raw=prepareSourceImport(source.format,source.rawText,{verticalAxis:source.appliedOrientation?.projectUpAxis??source.legacyRestraintAxis??'Z',orientation:source.appliedOrientation??null});
 const current=(source.records??[]).filter(r=>id?r.id===id:(r.entityIds??[]).includes(m.id));const orig=(raw.sourceModel.records??[]).filter(r=>current.length===1&&r.id===current[0].id);
 return current.length===1&&orig.length===1&&same(current[0].raw,orig[0].raw);
 }catch{return false;}
}
export function previewMaterialCases(s,id,pack,code,temps,reference,edition){
 const m=s.segments.find(x=>x.id===id);
 if(s.interactionMode!=='edit'||!m||m.manualLock||m.properties?.manualLock||m.properties?.locked||!text(reference)||!text(edition)||!Array.isArray(temps)||temps.length!==3||!temps.every(v=>finite(v)&&v>-273.15)||!rawOwnerCurrent(s,m))return null;
 const i=materialIdentityForMember(s,m);if(i.status!=='READY')return null;
 const r=evaluateMaterial(pack,i.segment,...temps,code);if(r.status!=='MAPPED_PROVISIONAL')return null;
 const review={basis:'PROVISIONAL_MATERIAL_CASE_INPUT_ONLY',memberId:id,identity:r.identity,sourceIdentity:i.segment,memberBasis:stateOf(m.properties),temperatures_C:temps,declaredEdition:edition,declaredReference:reference,editionVerified:false,sourceEdition:r.edition,scenarios:{INSTALL:r.cold,OPE1:r.ope1,OPE2:r.ope2},densityKgM3:r.densityKgM3,expansion:r.expansion};
 return {id,reference,edition,code,temps,review,base:s.segments,source:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function materialCaseReviewCurrent(s,m){
 const r=m?.properties?.reviewedMaterialCases;if(!r)return null;const i=materialIdentityForMember(s,m);
 const valid=r.basis==='PROVISIONAL_MATERIAL_CASE_INPUT_ONLY'&&r.memberId===m.id&&r.editionVerified===false&&same(r.memberBasis,stateOf(m.properties))&&i.status==='READY'&&same(r.sourceIdentity,i.segment)&&rawOwnerCurrent(s,m);
 return {...r,valid};
}
export function commitMaterialCases(s,p,pack){
 if(!p||p.base!==s.segments||p.source!==s.sourceModel||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.selectedSegmentId!==p.id)return null;
 const q=previewMaterialCases(s,p.id,pack,p.code,p.temps,p.reference,p.edition);if(!q||!same(q.review,p.review))return null;
 const m=s.segments.find(x=>x.id===p.id),tx=multiSpanTransaction(s,[{id:m.id,segments:[{...m,properties:{...m.properties,reviewedMaterialCases:q.review}}]}]);return tx?{...tx,selectedSegmentId:m.id}:null;
}
