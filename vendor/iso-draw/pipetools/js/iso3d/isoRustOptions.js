import {EVENT_SCHEDULE_DEFAULTS} from './isoRustEventSchedule.js';
import {isoMaterialSolverConfig} from './isoMaterialLoader.js';
export const getCiiPayload=doc=>doc?.sourceMap?.graph?.sources?.find(s=>s.kind==='cii14-source-v1')?.payload??null;
const fixed={engine:'EXISTING',source:'LIVE',formula:'W',auto:false,scheduleMode:'NATIVE_AUTO',...EVENT_SCHEDULE_DEFAULTS};
export const rustOptions=iso=>({...fixed,...iso.rustOptions});
export const rustSelected=iso=>rustOptions(iso).engine!=='EXISTING';
const physicalConfig=iso=>JSON.stringify(isoMaterialSolverConfig(iso));
export const refs=iso=>({nodes:iso.doc.nodes,segments:iso.doc.segments,cases:iso.doc.caseInputs,source:iso.doc.sourceMap,decisions:iso.doc.restraintDecisions,
  issues:iso.doc.exchangeRestraintIssues,files:iso.rustFiles,config:physicalConfig(iso),options:JSON.stringify(rustOptions(iso))});
export const matches=(a,b)=>a&&b&&Object.keys(a).every(k=>a[k]===b[k]);
export const rustReviewCurrent=iso=>matches(iso.rustReview?.refs,refs(iso));
export const rustReady=iso=>rustSelected(iso)&&rustReviewCurrent(iso)&&iso.rustReview?.reviewed===true;
export function rustWorkerRequest(iso){
  if(!rustReady(iso))return null;
  const options=rustOptions(iso);
  return {options,reviewKey:iso.rustReview.key,reviewed:true,...(options.source==='PRIOR'?{prior:{files:iso.rustFiles,sourcePayload:getCiiPayload(iso.doc)}}:{})};
}
