import {isoReviewPhysicalClashes} from './source/isoReviewClashes.js';
export function runClashReview(request,maxPairChecks=1000000){
 const v=isoReviewPhysicalClashes(request.doc,request.result,request.clearanceMm,[],maxPairChecks);
 const combine=c=>c&&({...c,total:request.total,uncovered:[...request.uncovered,...c.uncovered]});
 return {status:'REVIEW_DIAGNOSTIC',rows:v.rows.map(x=>({...x,kind:'member pair',detail:x.severity+' · '+x.change+' · as drawn '+(x.drawnMm??'unavailable')+' mm · case '+(x.caseMm??'unavailable')+' mm'})),caseId:request.caseId,fingerprint:request.fingerprint,drawn:combine(v.drawn),deformed:combine(v.deformed),examinedPairs:v.examinedPairs,total:request.total,evaluated:v.drawn.checked,missing:request.total-v.drawn.checked,basis:'Circular outside-envelope screening; deformed view uses actual 1× solved node translation/rotation where available. Explicit body outer envelopes use deformed 1× motion only when exact native rigid endpoints are verified; reducer taper as-drawn unless separately qualified. Other fitting, steel and hardware coverage incomplete; no certified clearance.'};
}
