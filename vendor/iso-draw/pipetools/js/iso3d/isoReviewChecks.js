import { isoReviewResult } from '../../../src/iso3d/isoReviewResult.js';

const runtimes=new WeakMap();
let reviewRun=0;
const snapshot=iso=>({nodes:iso.doc.nodes,segments:iso.doc.segments,source:iso.doc.sourceMap,
  caseInputs:iso.doc.caseInputs,jobId:iso.job?.requestId,status:iso.job?.status});

function checksEqual(a,b) {
  return a && Object.keys(b).every(key=>a[key]===b[key]);
}

export function isoCurrentReviewCheck(iso,module) {
  const check=iso.review?.checks?.[module], applied=iso.review?.applied?.[module];
  return check?.applied===applied && checksEqual(check?.input,snapshot(iso)) ? check : null;
}

export function disposeIsoReviewChecks(state) {
  const runtime=runtimes.get(state);
  for (const worker of runtime?.values()??[]) worker.terminate();
  runtimes.delete(state);
  if (state.iso3d?.review) state.iso3d.review={...state.iso3d.review,checks:{}};
}

export function runIsoReviewChecks(state,module,rerender) {
  const iso=state.iso3d, review=iso.review, applied=review?.applied?.[module];
  if (!applied) return;
  let runs=runtimes.get(state);
  if (!runs) { runs=new Map();runtimes.set(state,runs); }
  runs.get(module)?.terminate();
  const input=snapshot(iso);
  const pending={input,applied,status:'RUNNING',run:++reviewRun};
  review.checks={...review.checks,[module]:pending};
  const finish = data => {
    if (worker) worker.terminate();
    if (runs.get(module)===worker) runs.delete(module);
    const live=state.iso3d;
    if (state.activeModule!=='3D Iso Draw' || isoCurrentReviewCheck(live,module)!==pending) return;
    live.review.checks={...live.review.checks,[module]:{...pending,...data,status:data.error?'ERROR':'DONE'}};
    rerender();
  };
  let worker;
  try {
    worker=new Worker(new URL('./isoReviewClashWorker.js',import.meta.url),{type:'module'});
    runs.set(module,worker);
    worker.onmessage=event=>finish(event.data);
    worker.onerror=event=>finish({error:event.message||'Clash worker failed.'});
    const result=isoReviewResult(iso.job,iso.doc,applied.caseId);
    worker.postMessage({doc:{nodes:iso.doc.nodes,segments:iso.doc.segments},result,
      required:applied.required??0,componentRows:[...(iso.catalog?.pipeRows??[]),...(iso.catalog?.rows??[])]});
  } catch (error) {
    pending.status='ERROR';pending.error=error.message;
    worker?.terminate();
    runs.delete(module);
  }
}

export function refreshIsoReviewChecks(state,rerender) {
  const iso=state.iso3d;
  const applied=iso.review?.applied;
  if (!applied) return;
  // A new accepted solve or sketch revision refreshes all previously applied cases.
  for (const module of Object.keys(applied)) {
    if (!isoCurrentReviewCheck(iso,module)) runIsoReviewChecks(state,module,rerender);
  }
}
