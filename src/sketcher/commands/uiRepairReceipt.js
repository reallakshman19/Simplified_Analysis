// Session-scoped UI evidence. It is not an engineering approval, nor a
// new write path. Only the existing validated owner transaction edits graphs.
const changed=(a,b)=>a.nodes!==b.nodes||a.segments!==b.segments||a.sourceModel!==b.sourceModel||a.sketchCaseProfile!==b.sketchCaseProfile;
const totals=s=>({nodes:Object.keys(s.nodes??{}).length,members:s.segments?.length??0});
const sourceRelease=s=>s.sourceModel?.cii14GeometryReview?.analysisRelease??null;
export function uiRepairReceipt(before,after,owner,changes,action='APPLY'){
 if(!before||!after||!changed(before,after)||!Number.isSafeInteger(before.modelRevision)||!Number.isSafeInteger(after.modelRevision)||after.modelRevision<=before.modelRevision||!owner)return null;
 return {schema:'sketcher-ui-repair-receipt/v1',action,owner,fromRevision:before.modelRevision,toRevision:after.modelRevision,before:totals(before),after:totals(after),originalSourcePreserved:before.sourceModel?.rawText===after.sourceModel?.rawText,sourceReleaseBefore:sourceRelease(before),sourceReleaseAfter:sourceRelease(after),changes:structuredClone(changes??[]),engineeringQualification:'NOT_ESTABLISHED'};
}
export function appendUiRepairEvidence(state,receipt){
 if(!receipt)return null;const previous=state.uiRepairReceipts??[],dropped=state.uiRepairReceiptDropped??0;
 return {uiRepairReceipts:[...previous,receipt].slice(-500),uiRepairReceiptDropped:dropped+Math.max(0,previous.length+1-500)};
}
