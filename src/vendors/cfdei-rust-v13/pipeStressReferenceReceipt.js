// Generated locally from frozen CFDEI TypeScript; do not edit.
                                                                                             
import {canonicalPriorEvidenceJson} from "./pipeStressPriorEvidence.js";
import {validPipeStressReferenceCase} from "./pipeStressReferenceCase.js";
export async function createAcceptedPipeReferenceReceipt(spec                        ,result                          ,digest                            ){
 const fail=(m       )      =>{throw Error("Reference receipt HOLD: "+m);};
 if(!validPipeStressReferenceCase(spec.referenceCase)||canonicalPriorEvidenceJson(spec.referenceCase)!==canonicalPriorEvidenceJson(result.referenceCase)||result.passesB313!==null||result.codeAssessmentStatus!=="NOT_EVALUATED_REFERENCE_CASE"||!result.susConverged||!result.opeConverged||!result.occConverged||!result.caseResults||result.caseResults.length!==1||result.caseResults[0].caseId!==spec.referenceCase.id)fail("no accepted named mechanical reference");
 const accepted=result.caseHistory?.filter(h=>h.accepted)??[];
 if(!accepted.length||accepted.at(-1)?.fraction!==1||accepted.some(h=>h.caseId!==spec.referenceCase .id||h.residual===null||!Number.isFinite(h.residual)||h.residual<0||h.residual>1e-6)||spec.referenceCase .loadFractions&&canonicalPriorEvidenceJson(spec.referenceCase .loadFractions)!==canonicalPriorEvidenceJson(accepted.map(s=>s.fraction)))fail("missing exact accepted source path");
 const c=result.caseResults [0],eq=c.equilibrium;if(![eq.forceRelative,eq.momentRelative].every(v=>Number.isFinite(v)&&v>=0&&v<=1e-6)||c.nodeDofs.some(v=>v.length!==6||!v.every(Number.isFinite))||c.supportReactions.some(v=>![...v.forceN,...v.momentNm].every(Number.isFinite)))fail("physical signed equilibrium or result completeness failed");
 if(result.maxSusRatio!==null||result.maxExpRatio!==null||result.maxOccRatio!==null||result.elementStresses.some(e=>e.susRatio!==null||e.susAllowableMpa!==null||e.expStressMpa!==null||e.expRatio!==null||e.expAllowableMpa!==null||e.occStressMpa!==null||e.occRatio!==null||e.occAllowableMpa!==null))fail("code-only fields cannot be represented by this receipt");
 const body={schema:"cfdei-accepted-cold-mechanical-reference/1",engineeringQualified:false,sourceRelease:"BLOCKED",solverRoute:"RUST_WASM_EXPLICIT_REFERENCE",spec,result};
 return{...body,receiptSha256:await digest(canonicalPriorEvidenceJson(body))};
}
