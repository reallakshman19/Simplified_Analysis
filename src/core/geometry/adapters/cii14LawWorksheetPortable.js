/** Portable source-only evidence. A checksum protects transfer integrity,
 * not authorship. Every imported original row is independently re-derived
 * from the current verified native source and exact graph owner. No DOFs or
 * effective stiffness are set by this module. */
import {nativeRestraintAuthority} from './cii14RestraintWitness.js';
import {nativeLawDecisionWorksheet,nativeRigidSourceAuthority,nativeCycleCorrectionCandidates} from './cii14SourceResolution.js';
const schema='cii14-source-law-decision-worksheets/v2',legacy='cii14-source-law-decision-worksheets/v1',single='cii14-source-law-decision-worksheet/v1';
const rigidSchema='cii14-rigid-source-evidence/v1';
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const sha=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stable(x))))).map(v=>v.toString(16).padStart(2,'0')).join('');
const fail=reason=>({ok:false,reason,workingAssignment:false});
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const sourceOK=(native,graph)=>native?.status==='VERIFIED_ORIGINAL_BYTES'&&/^[a-f0-9]{64}$/.test(native.sourceSha256)&&Array.isArray(graph?.supports);
const ensure=(condition,reason)=>{if(!condition)throw Error(reason);};
const exact=(a,b)=>stable(a)===stable(b);
const keyList=(a,b)=>exact(Object.keys(a).sort(),[...b].sort());
const choiceFromDecision=d=>{
 if(d===null)return null;
 ensure(isObject(d)&&d.basis==='EXPLICIT_WORKING_ASSUMPTION_NOT_ORIGINAL_CONFIGURATION','Invalid or non-explicit working decision.');
 if(d.mode==='IDEAL_NORMAL'){ensure(keyList(d,['mode','basis']),'Ideal law must not include an effective finite stiffness.');return {mode:d.mode};}
 ensure(d.mode==='FINITE_NORMAL'&&Number.isFinite(d.stiffnessNPerMm)&&d.stiffnessNPerMm>0&&keyList(d,['mode','stiffnessNPerMm','basis']),'Explicit finite stiffness must be positive and finite.');
 return {mode:d.mode,stiffnessNPerMm:d.stiffnessNPerMm};
};
function plansFor(native,graph,ids){
 ensure(sourceOK(native,graph),'Verify the current original native bytes before transferring a worksheet.');
 ensure(Array.isArray(ids)&&ids.every(x=>typeof x==='string'&&x.length>0)&&new Set(ids).size===ids.length,'Worksheet owner identities must be unique.');
 return ids.map(id=>{
  const plan=nativeRestraintAuthority(native,graph,id);
  ensure(plan.ok&&plan.sourceSha256===native.sourceSha256,'Original native owner '+id+' is unavailable or no longer corroborated.');
  return plan;
 });
}
function bodyFor(native,graph,ids,choices){
 ensure(isObject(choices)&&Object.keys(choices).every(id=>ids.includes(id)),'Choice does not identify a selected original owner.');
 const owners=plansFor(native,graph,[...ids].sort()).map(plan=>{
  const sheet=nativeLawDecisionWorksheet(plan,choices[plan.supportId]??{});
  ensure(sheet.ok,sheet.reason);
  ensure(!sheet.rows.some(r=>r.status==='INVALID_EXPLICIT_DECISION'),'An invalid explicit stiffness choice remains: enter positive K or clear that choice before exporting.');
  return sheet;
 });
 return {schema,sourceSha256:native.sourceSha256,owners,authority:'SOURCE_WITNESS_AND_EXPLICIT_WORKING_ASSUMPTIONS_ONLY',workingAssignment:false};
}
export async function createPortableLawWorksheet(native,graph,ids,choices={}){
 try{const body=bodyFor(native,graph,ids,choices);return {ok:true,worksheet:{...body,worksheetSha256:await sha(body)}};}catch(e){return fail(String(e.message??e));}
}
/** Verify without applying: reconstruct canonical sheets from current source,
 * import only valid explicit choices, and compare every other field exactly.
 * Old v1 worksheets lacked a transfer checksum; signal that explicitly. */
export async function verifyPortableLawWorksheet(payload,native,graph){
 try{
  ensure(sourceOK(native,graph),'Verify the current original native bytes before transferring a worksheet.');
  ensure(isObject(payload)&&payload.workingAssignment===false,'Worksheet must explicitly be source-only and not applied.');
  const version=payload.schema;
  let owners,integrity;
  if(version===schema){
   const {worksheetSha256,...body}=payload;
   ensure(payload.sourceSha256===native.sourceSha256,'Worksheet original SHA-256 differs from the current verified source.');
   ensure(typeof worksheetSha256==='string'&&worksheetSha256===await sha(body),'Worksheet checksum mismatch; review a fresh exported worksheet.');
   owners=payload.owners;integrity='CHECKSUM_VERIFIED_NOT_SIGNATURE';
  }else if(version===legacy){
   ensure(keyList(payload,['schema','owners','workingAssignment']),'Unknown legacy worksheet fields.');
   owners=payload.owners;integrity='LEGACY_NO_DECISION_CHECKSUM';
   ensure(Array.isArray(owners)&&owners.length>0,'A legacy empty worksheet has no source identity. Use a v2 source-bound export.');
  }else if(version===single){owners=[payload];integrity='LEGACY_NO_DECISION_CHECKSUM';}
  else throw Error('Unsupported source worksheet schema.');
  ensure(Array.isArray(owners)&&owners.every(isObject),'Worksheet owners must be an explicit list.');
  const ids=owners.map(o=>o.supportId),plans=plansFor(native,graph,ids),entries=[];
  for(const [i,owner] of owners.entries()){
   ensure(owner.sourceSha256===native.sourceSha256,'Worksheet owner original SHA-256 differs from the current verified source.');
   ensure(Array.isArray(owner.rows),'Worksheet original rows missing.');
   const choiceEntries=owner.rows.flatMap(r=>{
    ensure(isObject(r)&&typeof r.key==='string','Invalid worksheet row identity.');
    const c=choiceFromDecision(r.decision);return c?[[r.key,c]]:[];
   });
   ensure(new Set(owner.rows.map(r=>r.key)).size===owner.rows.length,'Duplicate worksheet pointer/slot/line.');
   const choices=Object.fromEntries(choiceEntries),expected=nativeLawDecisionWorksheet(plans[i],choices);
   ensure(expected.ok&&exact(expected,owner),'Original owner, pointer/slot/line, signed axis/gaps, stiffness evidence, or decision receipt differs from the currently verified source.');
   entries.push([owner.supportId,choices]);
  }
  const choices=Object.fromEntries(entries),expected=bodyFor(native,graph,ids,choices);
  if(version===schema){const {worksheetSha256,...body}=payload;ensure(exact(body,expected),'Worksheet scope/authority or decision metadata is inconsistent.');}
  return {ok:true,sourceSha256:native.sourceSha256,ownerIds:[...ids].sort(),choices,owners:expected.owners,integrity,
    recorded:expected.owners.reduce((n,o)=>n+o.recorded,0),unresolved:expected.owners.reduce((n,o)=>n+o.unresolved,0),workingAssignment:false};
 }catch(e){return fail(String(e.message??e));}
}
/** A source-only rigid evidence delivery, not a correction. Its dry-body
 * record and complete connected-component native cycles can be verified again
 * against the exact source without assigning mass or choosing a dimension. */
export async function createRigidSourceEvidenceReceipt(sourceWeight,closure){
 try{
  ensure(sourceWeight?.ok&&closure?.ok&&sourceWeight.sourceSha256===closure.sourceSha256&&sourceWeight.element===closure.element&&
    sourceWeight.workingAssignment===false&&closure.workingAssignment===false,'Verified source dry mass and native cycle evidence must share one original owner.');
  const body={schema:rigidSchema,sourceSha256:sourceWeight.sourceSha256,element:sourceWeight.element,sourceWeight,closure,
    dimensionAuthority:'UNVERIFIED_NO_ORIGINAL_DIMENSION_MEASUREMENT',workingAssignment:false,analysisRelease:'BLOCKED'};
  return {ok:true,receipt:{...body,receiptSha256:await sha(body)}};
 }catch(e){return fail(String(e.message??e));}
}
export async function verifyRigidSourceEvidenceReceipt(payload,native,graph){
 try{
  ensure(sourceOK(native,graph)&&payload?.schema===rigidSchema&&payload.sourceSha256===native.sourceSha256,'Rigid evidence is not for the current verified original source.');
  const e=payload.element,t=payload.closure?.toleranceMm,weight=nativeRigidSourceAuthority(native,graph,e),closure=nativeCycleCorrectionCandidates(native,e,t);
  const expected=await createRigidSourceEvidenceReceipt(weight,closure);
  ensure(expected.ok&&exact(expected.receipt,payload),'Rigid source evidence differs from original dry body, native vectors or checksum.');
  return {ok:true,receipt:expected.receipt,workingAssignment:false};
 }catch(e){return fail(String(e.message??e));}
}
