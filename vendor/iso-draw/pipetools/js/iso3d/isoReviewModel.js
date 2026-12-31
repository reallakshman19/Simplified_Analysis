import { isoReviewNodeLimits, readIsoNodeLimits } from '../../../src/iso3d/isoReviewNodeLimits.js';
import { isoReviewElbows } from '../../../src/iso3d/isoReviewElbows.js';
import { isoReviewLiftOff } from '../../../src/iso3d/isoReviewLiftOff.js';
import { isoReviewSupportGaps } from '../../../src/iso3d/isoReviewSupportGaps.js';
import { defaultIsoReviewCase, isoReviewResult } from '../../../src/iso3d/isoReviewResult.js';
import { isoCurrentReviewCheck } from './isoReviewChecks.js';

export const ISO_REVIEW_TOOLS = {
  limits:'Node Limits', elbows:'Elbow Deflection', liftoff:'Lift-off', gaps:'Support Gaps', clashes:'Clash Check',
};
export const activeIsoReview = iso => iso.review?.active ?? 'limits';
const axes=['X','Y','Z'];
export const isoReviewDefaults = (iso,module) => ({
  caseId:defaultIsoReviewCase(iso.job), reference:'SUS', plane:'elbow', openOnly:true, includeStations:false,
  axes:Object.fromEntries(axes.map(axis=>[axis,{mode:'positive',threshold:''}])),
  gapFilter:'',required:module==='clashes'?0:iso.review?.applied?.clashes?.required??0,
});

export function isoReviewFormValues(form,module,iso) {
  const data=new FormData(form), field=name=>data.get(name);
  const values={...isoReviewDefaults(iso,module),...iso.review?.drafts?.[module],caseId:field('caseId')??'DRAWN'};
  if (module==='limits') {
    values.axes=Object.fromEntries(axes.map(axis=>[axis,{mode:field(axis+'Mode'),threshold:field(axis+'Limit')}]));
    values.includeStations=data.has('stations');
  }
  if (module==='elbows') values.plane=field('plane');
  if (module==='liftoff') { values.reference=field('reference');values.openOnly=data.has('openOnly'); }
  if (module==='clashes') values.required=field('required');
  return values;
}

export function verifyIsoReviewValues(values,module) {
  if (module==='limits') readIsoNodeLimits(values.axes);
  const required=Number(values.required);
  if (!Number.isFinite(required) || required<0) throw Error('Enter a finite nonnegative required clearance.');
  return {...values,required};
}

const resultCache=new WeakMap();
export function isoReviewSolvedResult(iso,id) {
  const job=iso.job;
  if (job?.status!=='DONE' || !id || id==='DRAWN') return null;
  if (!resultCache.has(job)) resultCache.set(job,new Map());
  const map=resultCache.get(job);
  if (!map.has(id)) map.set(id,isoReviewResult(job,iso.doc,id));
  return map.get(id);
}

const dataCache=new WeakMap();
export function isoReviewView(iso,module=activeIsoReview(iso)) {
  const check=isoCurrentReviewCheck(iso,module), applied=iso.review?.applied?.[module];
  if (!applied) return {rows:[],applied:null,check};
  if (module==='clashes') return {rows:check?.report?.rows??[],applied,check,
    range:isoReviewSolvedResult(iso,applied.caseId)?.from!=null };
  const {doc,job}=iso;
  const up=iso.drawingUpAxis??'Z';
  const previous=dataCache.get(applied);
  if (previous?.nodes===doc.nodes && previous.segments===doc.segments && previous.job===job && previous.up===up) {
    return {...previous.data,check};
  }
  const result=isoReviewSolvedResult(iso,applied.caseId);
  let data={rows:[],applied,unavailable:!result};
  if (module==='gaps') {
    const effective=result ? job.raw?.readiness?.geometry?.nodes : [];
    const gaps=isoReviewSupportGaps(doc,effective,up);
    data={...data,...gaps,unavailable:false,rows:gaps.rows.filter(row=>!applied.gapFilter || row.key===applied.gapFilter)};
  } else if (result && module==='limits') {
    data={...data,...isoReviewNodeLimits(doc,result,readIsoNodeLimits(applied.axes),applied.includeStations)};
  } else if (result && module==='elbows') {
    data={...data,...isoReviewElbows(doc,result,applied.plane)};
  } else if (result && module==='liftoff') {
    const end=result.to?isoReviewSolvedResult(iso,result.to):result;
    const referenceId=result.from??applied.reference;
    const start=referenceId===end?.caseId?null:isoReviewSolvedResult(iso,referenceId);
    const search=isoReviewLiftOff(doc,end,start,up);
    data={...data,...search,unavailable:!search.available,
      basis:end?.caseId?(start?.caseId?start.caseId+' → '+end.caseId:end.caseId):null,
      open:search.rows.filter(row=>row.open).length,
      rows:search.rows.filter(row=>!applied.openOnly || row.open)};
  }
  if (data.unavailable) data.reason=job?.cases?.[applied.caseId]?.reason;
  dataCache.set(applied,{nodes:doc.nodes,segments:doc.segments,job,up,data});
  return {...data,check};
}
