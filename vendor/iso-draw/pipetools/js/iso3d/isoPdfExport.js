import { buildIsoExchange } from './isoExchangeDownload.js';
import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';

const runtimes = new WeakMap();
const filename = 'pipetools-isometric.pdf';
const makeWorker = () => {
  const url = new URL('./isoPdfWorker.js', import.meta.url);
  const revision = new URL(import.meta.url).searchParams.get('rev');
  if (revision) url.searchParams.set('rev', revision);
  return new Worker(url);
};
const sameDrawing = (a,b) => a.nodes===b.nodes && a.segments===b.segments &&
  a.sourceMap===b.sourceMap && a.caseInputs===b.caseInputs;

export function validIsoPdfResult(bytes,receipt) {
  return bytes instanceof Uint8Array && bytes.length>5 &&
    String.fromCharCode(...bytes.subarray(0,5))==='%PDF-' &&
    Number.isInteger(receipt?.pages) && receipt.pages>0 &&
    [receipt.layoutClashes,receipt.qaFindings].every(n=>Number.isInteger(n)&&n>=0);
}

function clearPdf(state,notice=null) {
  const run=runtimes.get(state);
  run?.worker?.terminate();
  if (run?.url) URL.revokeObjectURL(run.url);
  runtimes.delete(state);
  if (state.iso3d?.pdfExport) state.iso3d={...state.iso3d,pdfExport:notice};
}

export const disposeIsoPdfExport = state => clearPdf(state);

export function invalidateIsoPdfExport(state,doc) {
  const run=runtimes.get(state);
  if (run?.drawing && !sameDrawing(run.drawing,doc)) {
    // A warm idle renderer can still be used for the next sketch.
    if (run.request) clearPdf(state);
    else {
      if (run.url) URL.revokeObjectURL(run.url);
      run.url=null;
      run.drawing=null;
      state.iso3d={...state.iso3d,pdfExport:null};
    }
  }
}

function clickDownload(url) {
  const link=document.createElement('a');
  link.href=url;
  link.download=filename;
  link.click();
}

export function toggleIsoPdfExport(state,rerender,{settings={},workerFactory=makeWorker,download=clickDownload}={}) {
  const doc=state.iso3d.doc;
  let run=runtimes.get(state);
  if (run?.request) {
    clearPdf(state,{ status:'IDLE', message:'Isometric PDF export cancelled.' });
    rerender();
    return;
  }
  if (!doc.segments.length) return;

  const publish=pdfExport=>{
    state.iso3d={...state.iso3d,pdfExport};
    rerender();
  };
  const fail=message=>{
    clearPdf(state);
    publish({status:'ERROR',message});
  };
  try {
    const {xml,warning}=buildIsoExchange(doc);
    if (!run) {
      run={worker:workerFactory(),sequence:0};
      runtimes.set(state,run);
    }
    if (run.url) URL.revokeObjectURL(run.url);
    run.url=null;
    const id=++run.sequence;
    run.drawing=doc;
    run.request=id;
    const current = () => runtimes.get(state)===run && run.request===id &&
      state.activeModule==='3D Iso Draw' && sameDrawing(doc,state.iso3d.doc);
    run.worker.onmessage=({data})=>{
      if (!current() || data.id!==id) return;
      if (data.phase) { publish({status:'RUNNING',message:data.phase});return; }
      if (data.error || !validIsoPdfResult(data.bytes,data.receipt)) {
        fail('Isometric PDF export failed. '+(data.error??'The renderer returned an invalid PDF.'));
        return;
      }
      const {pages,layoutClashes,qaFindings}=data.receipt;
      run.request=null;
      run.url=URL.createObjectURL(new Blob([data.bytes],{type:'application/pdf'}));
      publish({status:'READY',url:run.url,pages,layoutClashes,qaFindings,warning,
        message:`Isometric PDF ready · ${pages} ${pages===1?'sheet':'sheets'} · ${layoutClashes} layout clashes · ${qaFindings} QA findings`});
      download(run.url);
    };
    run.worker.onerror=event=>{
      if (current()) fail('Could not start the PDF renderer. '+(event.message||'Try exporting again.'));
    };
    publish({status:'RUNNING',message:'Preparing isometric PDF…'});
    if (current()) run.worker.postMessage({id,xml,settings});
  } catch (error) {
    fail('Isometric PDF export failed. '+error.message);
  }
}

export function renderIsoPdfNotice(job) {
  if (!job) return '';
  const error=job.status==='ERROR';
  return `<div class="iso-banner ${error?'is-err':'is-info'}" role="${error?'alert':'status'}"
    data-iso-pdf-status="${esc(job.status)}">
    <span>${esc(job.message)}${job.warning?' · '+esc(job.warning):''}</span>
    ${job.status==='READY'?`<a class="iso-mini-btn" download="${filename}" href="${esc(job.url)}">Download PDF</a>`:''}
  </div>`;
}
