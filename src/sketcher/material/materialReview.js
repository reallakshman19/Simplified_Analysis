// ISO03A: exact reviewed material identity data. No implicit solver setting/allowable
// publication; actual code edition/product applicability remains separately reviewed.
import {ISO_MATERIAL_CODES,ISO_DEFAULT_MATERIAL_CODE,ISO_MATERIAL_REVISION,isoMaterialCode,matchIsoMaterial,isoMaterialRecord,validateIsoMaterialPack} from './isoMaterialLibrary.js';
import {interpolateSourcePoints} from '../../vendors/pts-iso3d/src/iso3d/solvers/engine/props/engineeringData.js';
import {analysisProperties} from '../adapters/analysisProperties.js';
import {multiSpanTransaction} from '../commands/multiSpanTransaction.js';
const finite=Number.isFinite,cToF=c=>Math.round((c*1.8+32)*1e8)/1e8;
const text=x=>typeof x==='string'&&x.trim().length>0;
const identityKey=x=>JSON.stringify(x??null);
function rawOwner(s,m){
 const id=m.sourceComponentUid??m.properties?.sourceComponentUid??m.properties?.sourceRecordId;
 if(!s.sourceModel)return {raw:null,status:'AUTHORED'};
 const yes=(s.sourceModel.records??[]).filter(r=>id?r.id===id:(r.entityIds??[]).includes(m.id));
 if(yes.length!==1)return {raw:null,status:'SOURCE_UNBOUND'};
 return {raw:yes[0].raw?.rawAttributes??yes[0].raw?.attributes??null,status:'SOURCE_RAW',owner:yes[0].id};
}
const alias=(raw,keys)=>{const vals=[...new Set(keys.map(k=>raw?.[k]).filter(v=>v!=null&&String(v).trim()!=='').map(v=>String(v).trim()))];return vals.length>1?{conflict:true}: {value:vals[0]??null};};
export function materialIdentityForMember(s,m){
 const p=m.properties??{},saved=p.materialLibraryIdentity,a=analysisProperties(p),owner=rawOwner(s,m),raw=owner.raw;
 if(saved){
  if(saved.revision!==ISO_MATERIAL_REVISION||saved.name!==a.material||!ISO_MATERIAL_CODES.includes(saved.code)||!Number.isInteger(saved.number)||!Number.isInteger(saved.ordinal))return {status:'STALE_IDENTITY',message:'Stored material identity no longer matches the current working grade.'};
  return {status:'READY',segment:{material:saved.name,meta:{materialNumber:saved.number,materialCode:saved.code}},basis:'Assigned exact library grade',saved};
 }
 if(owner.status==='SOURCE_UNBOUND')return {status:'SOURCE_UNBOUND',message:'Source material owner is not unique.'};
 if(raw){
  const number=alias(raw,['MATERIAL-NUMBER','MATERIAL-NO','MAT-NO']),code=alias(raw,['MATERIAL-CODE','PIPING-CODE','MAT-CODE']),name=alias(raw,['MATERIAL','MATERIAL-NAME']);
  if(number.conflict||code.conflict||name.conflict)return {status:'CONFLICT',message:'Conflicting source material aliases; review the source record.'};
  const rawName=name.value??a.material;
  // If a native user has changed the actual working grade, do not label that
  // altered material as the original source record.
  if(name.value&&a.material&&name.value!==a.material&&!/^\d+$/.test(name.value)&&String(a.material).trim().toUpperCase()!==name.value.trim().toUpperCase())
   return {status:'SOURCE_WORKING_DIFFER',message:'Raw and working material identities differ; no automatic identity assumed.'};
  return {status:'READY',basis:'Raw source '+owner.owner,segment:{material:rawName,meta:{materialNumber:number.value,materialCode:code.value,rawMaterial:name.value}}};
 }
 return {status:'READY',basis:'Working grade only; explicit data code required',segment:{material:a.material,meta:{}}};
}
export function evaluateMaterial(pack,segment,install_C,ope1_C,ope2_C,code=ISO_DEFAULT_MATERIAL_CODE){
 const selected=isoMaterialCode(segment,code);
 if(!ISO_MATERIAL_CODES.includes(selected))return {status:'UNMATCHED',reason:'Unsupported material code '+selected};
 try{validateIsoMaterialPack(pack,selected);}catch(e){return {status:'UNAVAILABLE',reason:e.message};}
 const match=matchIsoMaterial(pack,segment);
 if(match.status!=='MAPPED')return {status:match.status,reason:'No unique exact material number/name/code record.'};
 const record=isoMaterialRecord(match),data=record.properties;
 const value=(p,c)=>finite(c)&&data[p]?.points?interpolateSourcePoints(data[p].points,cToF(c)):null;
 const epsCold=value('expansion',install_C),epsHot1=value('expansion',ope1_C),epsHot2=value('expansion',ope2_C);
 const at=c=>({temperature_C:finite(c)?c:null,allowableMPa:value('basicAllowable',c),elasticModulusMPa:value('elasticModulus',c),yieldMPa:value('yieldStrength',c),ultimateMPa:value('ultimateStrength',c),poisson:value('poisson',c)});
 return {status:'MAPPED_PROVISIONAL',identity:{revision:ISO_MATERIAL_REVISION,code:selected,number:match.record.number,ordinal:match.record.ordinal,name:match.record.name},
  cold:at(install_C),ope1:at(ope1_C),ope2:at(ope2_C),densityKgM3:data.density?.nominalDensityKgM3??null,
  expansion:{ope1:finite(epsCold)&&finite(epsHot1)?epsHot1-epsCold:null,ope2:finite(epsCold)&&finite(epsHot2)?epsHot2-epsCold:null,basis:'Assumed source secant coefficient from 21°C; unverified'},
  authority:'PROVISIONAL_SOURCE_DATA_ONLY',edition:'Source code '+selected+' · edition/product form/condition unspecified',registryRecord:record};
}
// Explicit reviewed authored grade assignment only. Source-owned records remain raw
// and are mapped read-only until the source authority/neutral exchange is extended.
export function previewMaterialAssignment(s,id,pack,number,code,name=null){
 if(s.interactionMode!=='edit'||s.sourceModel||!ISO_MATERIAL_CODES.includes(code))return null;
 try{validateIsoMaterialPack(pack,code);}catch{return null;}
 const matches=s.segments.filter(m=>m.id===id);if(matches.length!==1)return null;
 const m=matches[0],p=m.properties??{},chosen=matchIsoMaterial(pack,{material:name??String(number),meta:{materialCode:code,materialNumber:number}});
 if(chosen.status!=='MAPPED'||pack.code!==code||!Number.isInteger(chosen.record.number)||!text(chosen.record.name))return null;
 // If a library record has no density, refuse assignment rather than borrowing density from another grade.
 if(!finite(chosen.record.densityKgM3)||chosen.record.densityKgM3<=0)return null;
 const identity={revision:ISO_MATERIAL_REVISION,code,number:chosen.record.number,ordinal:chosen.record.ordinal,name:chosen.record.name};
 const after={...m,properties:{...p,pipe:{...p.pipe,material:identity.name,materialDensity_kg_m3:chosen.record.densityKgM3},material:identity.name,materialDensity_kg_m3:chosen.record.densityKgM3,materialLibraryIdentity:identity}};
 return {id,identity,old:{material:analysisProperties(p).material??null,density:analysisProperties(p).materialDensity_kg_m3??null},newDensity:chosen.record.densityKgM3,after,nodes:s.nodes,segments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitMaterialAssignment(s,p,pack){
 if(!p||s.interactionMode!=='edit'||s.nodes!==p.nodes||s.segments!==p.segments||s.modelRevision!==p.revision||s.interactionEpoch!==p.epoch)return null;
 const q=previewMaterialAssignment(s,p.id,pack,p.identity.number,p.identity.code,p.identity.name);
 if(!q||identityKey(q.identity)!==identityKey(p.identity)||q.newDensity!==p.newDensity)return null;
 return multiSpanTransaction(s,[{id:p.id,segments:[q.after]}]);
}
