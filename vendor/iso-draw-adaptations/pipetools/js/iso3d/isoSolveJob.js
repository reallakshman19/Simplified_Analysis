/** Per-workspace worker ownership and exact input freshness for Iso full solves and previews. */
import { isoMaterialLoading, isoMaterialSolverConfig } from './isoMaterialLoader.js';
import { isIsoUiSolverMode } from './isoUiModes.js';
import { clearIsoCanvasAction } from './isoCanvasGestureActions.js';
import { isoStagedInputs } from './isoProjectState.js';
import { resolveIsoSourceRigids } from '../../../src/iso3d/isoSourceRigid.js';
import { isoContactSourceChanges } from '../../../src/iso3d/isoContactSourceReceipt.js';
import { rustOptions,rustSelected,rustReady,rustWorkerRequest } from './isoRustOptions.js';
import { workerIssueInputs } from '../../../src/iso3d/isoEngineeringIssues.js';

const jobs = new WeakMap();
const runtime = state => {
  if (!jobs.has(state)) jobs.set(state,{ sequence:0, channels:{} });
  return jobs.get(state);
};
const solveConfig=iso=>{const {tempUnit,pressureUnit,...physical}=isoMaterialSolverConfig(iso);return physical;};
const rowsFor = iso => [...(iso.catalog?.pipeRows??[]),...(iso.catalog?.rows??[])];
const input = iso => ({
  nodes:iso.doc.nodes, segments:iso.doc.segments, cases:iso.doc.caseInputs, mode:iso.solverMode,
  decisions:iso.doc.restraintDecisions, issues:iso.doc.exchangeRestraintIssues, sourceMap:iso.doc.sourceMap, effectiveSegments:resolveIsoSourceRigids(iso.doc),
  config:JSON.stringify(solveConfig(iso)), rows:JSON.stringify(rowsFor(iso)),
  rust:rustSelected(iso)?{options:JSON.stringify(rustOptions(iso)),review:iso.rustReview?.key,files:iso.rustFiles}:null,
});
const current = (iso, snapshot) => iso.doc.nodes===snapshot.nodes && iso.doc.segments===snapshot.segments &&
  iso.doc.restraintDecisions===snapshot.decisions && iso.doc.exchangeRestraintIssues===snapshot.issues && iso.doc.sourceMap===snapshot.sourceMap && iso.doc.caseInputs===snapshot.cases &&
  iso.solverMode===snapshot.mode && JSON.stringify(solveConfig(iso))===snapshot.config &&
  JSON.stringify(rowsFor(iso))===snapshot.rows && (snapshot.rust ? rustSelected(iso)&&snapshot.rust.options===JSON.stringify(rustOptions(iso))&&snapshot.rust.review===iso.rustReview?.key&&snapshot.rust.files===iso.rustFiles : !rustSelected(iso));
function stop(state, kind) {
  const channel=runtime(state).channels[kind];
  if (channel) { channel.worker?.terminate(); delete runtime(state).channels[kind]; }
}
export function cancelIsoSolveJob(state) {
  stop(state,'solve'); stop(state,'preview'); stop(state,'sensitivity');
  if (state?.iso3d?.job?.status==='RUNNING') state.iso3d={
    ...state.iso3d,job:{...state.iso3d.job,status:'CANCELLED',error:'Cancelled by user.'}
  };
}
export function disposeIso3dWorker(state) { cancelIsoSolveJob(state); }
export function invalidateIsoResults(state) {
  const iso=state.iso3d;
  cancelIsoSolveJob(state);
  state.iso3d={...state.iso3d,livePreview:null,
    job:iso.job?.result || iso.job?.status==='RUNNING'
      ? {...state.iso3d.job,status:'STALE',error:'Model or solve inputs changed; run a new check.'}
      : state.iso3d.job};
}
function fingerprint(snapshot) {
  // Deterministic local identity, not a cryptographic evidence digest.
  let h=2166136261;
  const values=[snapshot.nodes,snapshot.effectiveSegments,snapshot.cases,snapshot.mode,snapshot.config,snapshot.rows,snapshot.issues,snapshot.decisions];
  if(snapshot.rust)values.push(snapshot.rust.options,snapshot.rust.review);
  const str=JSON.stringify(values);
  for (let i=0;i<str.length;i++) h=Math.imul(h^str.charCodeAt(i),16777619);
  return (h>>>0).toString(16).padStart(8,'0');
}
export function startIsoSensitivity(state,done){
  run(state,'sensitivity',()=>{},done);
  const channel=runtime(state).channels.sensitivity;
  return ()=>{if(runtime(state).channels.sensitivity===channel)stop(state,'sensitivity');};
}
function run(state, kind, rerender, comparison) {
  const iso=state.iso3d, rt=runtime(state), snapshot=input(iso), id=++rt.sequence;
  stop(state,kind);
  if (kind==='solve') stop(state,'preview');
  const identity={id,kind,inputFingerprint:fingerprint(snapshot),profileVersion:kind==='solve'&&rustSelected(iso)?'iso-rust-v1.3-reference':'iso-existing-solver/v1',mode:iso.solverMode};
  const payload={...identity, doc:{...iso.doc,...workerIssueInputs(iso.doc),segments:snapshot.effectiveSegments,history:undefined,sourceMap:undefined},
    solverMode:iso.solverMode,solverConfig:structuredClone(isoMaterialSolverConfig(iso)),componentRows:rowsFor(iso)};
  if(kind==='solve'&&rustSelected(iso))payload.rustRequest=rustWorkerRequest(iso);
  if(comparison)payload.solverConfig.contactFriction=false;
  if (kind==='solve') {
    state.iso3d={...iso,activeDrawer:'solver',errorBanner:null,livePreview:null,
      // A pending request has its own fingerprint, not the preceding accepted result.
      // Keep prior results exportable while STALE, but never pair them with a new request identity.
      job:{status:'RUNNING',requestId:id,solverId:iso.solverMode,result:null,error:null,identity,solverConfig:payload.solverConfig}};
    rerender();
  }
  const channel={snapshot,identity,worker:null};
  rt.channels[kind]=channel;
  const accept = msg => {
    if (rt.channels[kind]!==channel) return;
    stop(state,kind);
    const staged = kind==='solve' && isoStagedInputs(state.iso3d);
    if (!current(state.iso3d,snapshot) || staged) {
      if (kind==='solve' && state.iso3d.job?.requestId===id) {
        const error=staged?'Apply or cancel pending edits before running Check again.':'Solve inputs changed.';
        state.iso3d={...state.iso3d,job:{...state.iso3d.job,status:'STALE',error}};
        rerender();
      }
      return;
    }
    if(comparison){comparison(msg);return;}
    if (kind==='preview') {
      if (msg.ok && state.iso3d.job?.status!=='RUNNING' && state.iso3d.job?.status!=='DONE') {
        state.iso3d={...state.iso3d,livePreview:msg.projected};rerender();
      }
      return;
    }
    // Keep the source graph on the main thread and compare it with the accepted contact inputs.
    const contactAnalysis = msg.out?.contactAnalysis;
    if (contactAnalysis?.contacts) contactAnalysis.sourceMappingChanges = isoContactSourceChanges(
      iso.doc,contactAnalysis.contacts,msg.out?.readiness?.geometry?.nodes);
    const job={status:msg.ok&&msg.out?.ok?'DONE':'ERROR',requestId:id,
      solverId:msg.projected?.solverId??iso.solverMode,result:msg.ok?msg.projected:null,cases:msg.cases,
      error:msg.ok?(msg.out?.ok?null:msg.out?.warnings?.[0]??'Check missing inputs'):msg.error,
      raw:msg.out,elapsedMs:msg.elapsedMs,identity,solverConfig:payload.solverConfig};
    const next=job.status==='DONE' && job.result?.ok && !job.result.referenceOnly
      ? {...clearIsoCanvasAction(state.iso3d),editMode:false,toolMode:'PICK'}
      : state.iso3d;
    state.iso3d={...next,job};rerender();
  };
  try {
    if (typeof Worker!=='function') throw Error('Web Worker unavailable; model remains editable and exportable.');
    const w=new Worker(new URL('./isoSolveWorker.js',import.meta.url),{type:'module'});
    channel.worker=w;
    w.addEventListener('message',event=>{
      const msg=event.data??{};
      if (msg.id===id && msg.kind===kind && msg.inputFingerprint===identity.inputFingerprint) accept(msg);
    });
    w.addEventListener('error',e=>accept({ok:false,error:e.message||'Solver worker failed.'}));
    w.postMessage(payload);
  } catch(e) { accept({ok:false,error:e.message}); }
}
export function startIsoSolveJob(state,rerender) {
  const iso=state.iso3d;
  if (!isIsoUiSolverMode(iso.solverMode)) return;
  if(rustSelected(iso)&&!rustReady(iso)){state.iso3d={...iso,errorBanner:'Review and confirm the exact cold Rust input first.'};rerender();return;}
  if(!rustSelected(iso)&&isoMaterialLoading(iso)){state.iso3d={...iso,errorBanner:'Material data is loading. Run Check when loading completes.'};rerender();return;}
  if (isoStagedInputs(iso)) {
    state.iso3d={...iso,errorBanner:'Apply or cancel pending edits before running Check.'};
    rerender();
    return;
  }
  run(state,'solve',rerender);
}
export function scheduleIsoLivePreview(state,nextDoc,rerender) {
  if (!nextDoc?.segments?.length || nextDoc.segments.some(s=>!(s.diameter>0&&s.thickness>0))) return;
  if (state.iso3d.job?.status==='RUNNING'||isoMaterialLoading(state.iso3d)||rustSelected(state.iso3d)) return;
  run(state,'preview',rerender);
}
