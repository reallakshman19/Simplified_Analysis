// Generated locally from frozen CFDEI TypeScript; do not edit.
import {canonicalPriorEvidenceJson,                           } from "./pipeStressPriorEvidence.js";
                                
const row=(v        )    =>v&&typeof v==="object"&&!Array.isArray(v)?v       :{};
const list=(v        )      =>Array.isArray(v)?v.map(row):[];
const hex=(x        )=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
                                                                                                                                                                                                                                                                            
/** Exact matching paired accepted source references; never relax or infer a prior Auto schedule. */
export async function verifyPriorColdSchedule(evidence        ,scheduleEvidence        ,pairedEvidence        ,inventory                       ,digestText                            )                                  {
 const fail=(m       )      =>{throw Error("Prior schedule HOLD: "+m);};
 const e=row(evidence),a=row(scheduleEvidence??e.resultReceipt),b=row(pairedEvidence),r=row(a.resultReceipt??a),peer=row(b.resultReceipt??b);
 if(!inventory.verifiedCustody||inventory.caseFormula===null||e.sourceSha256!==inventory.sourceSha256||e.inputSha256!==inventory.inputSha256)fail("stale source review");
 if(!Object.keys(r).length||canonicalPriorEvidenceJson(r)!==canonicalPriorEvidenceJson(peer))fail("source and peer result receipts must match exactly");
 if(r.sourceSha256!==inventory.sourceSha256||(r.baselineInputSha256??r.inputSha256)!==inventory.inputSha256||r.sourceRelease!=="BLOCKED"||r.engineeringQualified!==false||!hex(r.resultSha256)||!hex(r.precisionManifestSha256))fail("result receipt must refer to exact source, baseline and unreleased precision reference");
 const {resultSha256,...withoutDigest}=r;
 const receiptSha256=await digestText(canonicalPriorEvidenceJson(r)),selfHash=await digestText(canonicalPriorEvidenceJson(withoutDigest));
 let fractions         =[],caseId="",integrityBasis                                           ;
 if(Array.isArray(r.checks)){const q=list(r.checks);if(inventory.caseFormula!=="W+H"||r.status!=="REFERENCE_CALCULATED"||selfHash!==resultSha256||q.some(x=>typeof x.mechanicalFactor!=="number"||x.passed!==true||x.contactConverged!==true||row(x.wrench).passed!==true))fail("W+H source check or self-digest failed");fractions=q.map(x=>Number(x.mechanicalFactor));caseId=String(r.lastConvergedStep);integrityBasis="SELF_DIGEST_AND_PAIRED_RECEIPT";}
 else if(Array.isArray(r.trials)){const q=list(r.trials);if(inventory.caseFormula!=="W"||r.status!=="REFERENCE_CALCULATED"||selfHash!==resultSha256||q.some(x=>typeof x.mechanicalFactor!=="number"||x.pass!==true||x.contactConverged!==true||x.contactOK!==true||row(x.dimensionedWrench).passed!==true||x.lawCount!==inventory.bilinearLaws||x.lawPassed!==inventory.bilinearLaws||!Array.isArray(x.yieldedLawIds)||x.yieldedLawIds.length))fail("W source trial or bilinear self-digest failed");fractions=q.map(x=>Number(x.mechanicalFactor));caseId=String(r.lastConvergedStep);integrityBasis="SELF_DIGEST_AND_PAIRED_RECEIPT";}
 else if(Array.isArray(r.attempts)){const q=list(r.attempts);if(inventory.caseFormula!=="W"||r.status!=="GRAVITY_CONTACT_REFERENCE_CALCULATED"||r.solverStatus!=="CALCULATED"||r.terminalContactConverged!==true||r.terminalMechanicalFactor!==1||inventory.bilinearLaws!==0||q.some(x=>typeof x.mechanicalFactor!=="number"||x.converged!==true||x.thermalFactor!==0))fail("W source raw-result receipt or convergence failed");fractions=q.map(x=>Number(x.mechanicalFactor));caseId=String(r.lastConvergedStep);integrityBasis="PAIRED_RAW_RESULT_DIGEST";}
 else return fail("unknown prior receipt schema");
 if(!caseId||caseId==="undefined"||!fractions.length||fractions.length>256||fractions.at(-1)!==1||fractions.some((x,i)=>!Number.isFinite(x)||x<=0||x>1||i>0&&x<=fractions[i-1]))return fail("invalid accepted monotonic fractions");
 return{sourceSha256:inventory.sourceSha256,inputSha256:inventory.inputSha256,caseId,fractions,priorResultSha256:String(resultSha256),receiptSha256,integrityBasis,precisionManifestSha256:String(r.precisionManifestSha256)};
}
