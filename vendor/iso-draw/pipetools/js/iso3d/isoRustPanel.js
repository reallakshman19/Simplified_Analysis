/** Explicit cold solver selection and reviewed source input in the existing Check drawer. */
import {isoMaterialSolverConfig} from './isoMaterialLoader.js';
import {invalidateIsoResults} from './isoSolveJob.js';
import {rustOptions,rustSelected,rustReviewCurrent,refs,matches,getCiiPayload} from './isoRustOptions.js';
import {renderIsoSignedBenchmark,bindIsoSignedBenchmark} from './isoSignedBenchmarkPanel.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opt=(value,label,actual)=>`<option value="${value}" ${actual===value?'selected':''}>${label}</option>`;
const fileRow=(iso,key,label,accept)=>`<label>${label} <input type="file" style="max-width:100%" accept="${accept}" data-rust-file="${key}"> ${esc(iso.rustFileNames?.[key]??'No file')}</label>`;
export function renderIsoRustPanel(iso){
 const o=rustOptions(iso),on=rustSelected(iso),prior=o.source==='PRIOR',review=rustReviewCurrent(iso)?iso.rustReview:null,s=review?.summary;
 const ref=iso.job?.raw?.rustReference,done=iso.job?.status==='DONE'&&ref;
 const fractions=ref?.receipt?.result?.caseHistory?.filter(h=>h.accepted).map(h=>h.fraction)??[];
 const rejected=ref?.receipt?.result?.caseHistory?.filter(h=>!h.accepted).length??0;
 return `<section class="iso-rust-panel" style="display:grid;grid-template-columns:minmax(0,1fr);gap:6px;min-width:0;overflow-wrap:anywhere" data-rust-panel>
 <label>Solver engine <select data-rust-engine aria-label="Solver engine">
 ${opt('EXISTING','Existing (default)',o.engine)}${opt('RUST','Rust V1.3 High Precision',o.engine)}${opt('COMPARE','Compare Both (cold reference)',o.engine)}</select></label>
 ${on?`<p>Cold mechanical reference only. OPE / pressure / thermal / EXP / OCC and B31.3 code checks are NOT EVALUATED. No automatic fallback.</p>
 <label>Source <select data-rust-source aria-label="Rust source">
 ${opt('LIVE','Current reviewed sketch',o.source)}${opt('PRIOR','Original CII + prior benchmark receipt (separate review)',o.source)}</select></label>
 ${prior?`<p>Replay a separately reviewed canonical source. This does not solve or repair the displayed drawing. Signed result IDs are not painted onto it.</p>
 ${fileRow(iso,'cii','Original CII','.cii,.CII')}${fileRow(iso,'canonical','Canonical source JSON','.json')}${fileRow(iso,'schedule','Original accepted schedule JSON','.json')}${fileRow(iso,'peer','Paired accepted receipt JSON','.json')}
 <label><input type="checkbox" data-rust-auto ${o.auto?'checked':''}> Independent Rust Auto (rather than replay accepted prior schedule)</label>
 ${iso.rustOriginalBytes?`<button type="button" class="iso-mini-btn" data-rust-original>Download unchanged original UXML bytes</button>`:''}`:
 `<label>Cold reference <select data-rust-formula>${opt('W','W · gravity only',o.formula)}${opt('W+H','W+H · gravity + explicit hanger force',o.formula)}</select></label>
 <p>Explicit cold E, ν, metal/fluid/insulation mass and reviewed geometry/support laws required. Uses source chord reference and nominal stress only.</p>
 <label>Cold increment schedule <select data-rust-scheduleMode aria-label="Cold increment schedule">${opt('NATIVE_AUTO','Rust automatic (existing default)',o.scheduleMode)}${opt('EVENT_ALIGNED','Event-aligned native replay (optional)',o.scheduleMode)}</select></label>
 ${o.scheduleMode==='EVENT_ALIGNED'?`<label>Event fraction tolerance <input type="number" min="0.0000000001" max="0.01" step="any" data-rust-fractionTolerance value="${esc(o.fractionTolerance)}"></label>
 <label>Maximum native probe calls <input type="number" min="1" max="512" step="1" data-rust-maxProbeCalls value="${esc(o.maxProbeCalls)}"></label>
 <small>Locates observed gap and stick/slip mode transitions using the actual native solver. Hidden same-mode events are not certified; incomplete refinement retains the last accepted schedule with a notice.</small>`:''}`}
 <button type="button" class="iso-mini-btn" data-rust-review ${iso.rustReviewRunning?'disabled':''}>Error Check / Review cold input</button>
 ${iso.rustReviewRunning?'<p role="status">Reviewing exact source inputs…</p>':''}
 ${iso.rustError?`<p class="iso-warn-box" role="alert">${esc(iso.rustError)}</p><button type="button" class="iso-mini-btn" data-engineering-repair>Review / Fix in Engineering Table</button>`:''}
 ${s?`<div data-rust-reviewed-summary><b>Review available: ${esc(s.formula)} · ${s.nodes} solver nodes · ${s.members} source members · ${s.supports} supports</b>
 <p>Compiled mass ${s.massKg.toFixed(6)} kg. ${s.priorFractions?'Prior accepted steps: '+s.priorFractions.length:'Automatic stepping'} · ${esc(s.route)}</p>
 ${(s.warnings??[]).map(w=>`<p class="iso-warn-box">${esc(w)}</p>`).join('')}
 ${s.eventSchedule?`<p>Requested event alignment · fraction tolerance ${esc(s.eventSchedule.fractionTolerance)} · probe budget ${esc(s.eventSchedule.maxProbeCalls)}</p>`:''}
 <p>Input SHA-256: ${esc(s.inputSha256??review.key)}</p>
 <label><input type="checkbox" data-rust-confirm ${review.reviewed?'checked':''}> I review this exact cold mechanical reference and its scope.</label></div>`:''}
 ${iso.job?.status==='ERROR'&&iso.job.identity?.profileVersion==='iso-rust-v1.3-reference'?'<p class="iso-warn-box" role="alert">'+esc(iso.job.error)+'</p>':''}
 ${done?`<div data-rust-receipt><strong>Accepted numerical cold reference · code NOT EVALUATED</strong><p>Mass ${ref.massKg.toFixed(6)} kg · ${fractions.length} accepted · ${rejected} rejected · ${esc(ref.route)}</p>
 ${(ref.warnings??[]).map(w=>`<p class="iso-warn-box">${esc(w)}</p>`).join('')}
 ${ref.scheduleReceipt?`<p data-rust-event-receipt>Event alignment: ${esc(ref.scheduleReceipt.status)} · ${ref.scheduleReceipt.events.length} observed transitions · ${ref.scheduleReceipt.probes} native probes.</p>
 ${ref.scheduleReceipt.audit?`<p>Interior replay: ${esc(ref.scheduleReceipt.audit.status)} · ${ref.scheduleReceipt.audit.insertedFractions.length} extra samples · ${ref.scheduleReceipt.audit.sameEndpointWitnesses.length} same-endpoint mode witnesses. ${esc(ref.scheduleReceipt.scope)}</p>`:''}
 ${ref.scheduleReceipt.physicalSeats?`<p>Verified geometric seats: ${ref.scheduleReceipt.physicalSeats.length} · observed-mode-only closures: ${ref.scheduleReceipt.unverifiedSeats?.length??0}.</p>`:''}
 <button type="button" class="iso-mini-btn" data-rust-event-download>Download event schedule evidence JSON</button>`:''}
 <p>Receipt SHA-256: ${esc(ref.receipt.receiptSha256)}</p>
 ${ref.route==='PRIOR_SOURCE_REFERENCE'?'<p>Separate signed reference; no canvas overlay or current-drawing qualification.</p>':''}
 ${ref.comparison?`<details data-iso-case-detail="rust-compare"><summary>Existing solver comparison · ${esc(ref.comparison.status)}</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%">${esc(JSON.stringify(ref.comparison,null,2))}</pre></details>`:''}
 <button type="button" class="iso-mini-btn" data-rust-download>Download accepted Rust receipt JSON</button>
 <button type="button" class="iso-mini-btn" data-rust-signed>Download signed source-axis results JSON</button>
 ${renderIsoSignedBenchmark(ref.receipt)}
 </div>`:''}`:''}</section>`;
}
export function bindIsoRustPanel(host,state,rerender,downloadText){
 bindIsoSignedBenchmark(host,state,rerender,downloadText);
 const setOptions=patch=>{
  invalidateIsoResults(state);
  state.iso3d={...state.iso3d,rustOptions:{...rustOptions(state.iso3d),...patch},rustReview:null,rustError:null,rustReviewRunning:false,rustReviewToken:null};rerender();
 };
 for(const [key,type] of [['engine','select'],['source','select'],['formula','select'],['auto','checkbox'],['scheduleMode','select'],['fractionTolerance','number'],['maxProbeCalls','number']])
  host.querySelector('[data-rust-'+key+']')?.addEventListener('change',e=>setOptions({[key]:type==='checkbox'?e.target.checked:type==='number'?e.target.valueAsNumber:e.target.value}));
 for(const el of host.querySelectorAll('[data-rust-file]'))el.addEventListener('change',async e=>{
  const file=e.target.files?.[0],key=el.dataset.rustFile;
  if(!file)return;
  const snap=refs(state.iso3d);
  try{
   const value=key==='cii'?await file.arrayBuffer():JSON.parse(await file.text());
   if(!matches(snap,refs(state.iso3d)))return;
   invalidateIsoResults(state);
   state.iso3d={...state.iso3d,rustFiles:{...state.iso3d.rustFiles,[key]:value},rustFileNames:{...state.iso3d.rustFileNames,[key]:file.name},rustReview:null,rustError:null};
  }catch(err){if(matches(snap,refs(state.iso3d)))state.iso3d={...state.iso3d,rustError:err.message,rustReview:null};}
  rerender();
 });
 host.querySelector('[data-rust-review]')?.addEventListener('click',async ()=>{
   const iso=state.iso3d,snap=refs(iso),options=rustOptions(iso),token={};
   invalidateIsoResults(state);state.iso3d={...state.iso3d,rustReview:null,rustError:null,rustReviewRunning:true,rustReviewToken:token};rerender();
   try{
    const {prepareIsoRustReview}=await import('./isoRustRun.js');
    const review=await prepareIsoRustReview(iso.doc,isoMaterialSolverConfig(iso),options,{files:iso.rustFiles,sourcePayload:getCiiPayload(iso.doc)});
    if(state.iso3d.rustReviewToken===token){
     const current=matches(snap,refs(state.iso3d));
     state.iso3d={...state.iso3d,rustReview:current?{key:review.key,summary:review.summary,refs:snap,reviewed:false}:null,
       rustError:current?null:'Model or solve inputs changed during review; review again.',rustReviewRunning:false,rustReviewToken:null};
    }
   }catch(e){if(state.iso3d.rustReviewToken===token)state.iso3d={...state.iso3d,rustError:e.message,rustReviewRunning:false,rustReviewToken:null};}
   rerender();
 });
 host.querySelector('[data-rust-confirm]')?.addEventListener('change',e=>{
   if(rustReviewCurrent(state.iso3d)){
    if(!e.target.checked)invalidateIsoResults(state);
    state.iso3d={...state.iso3d,rustReview:{...state.iso3d.rustReview,reviewed:e.target.checked}};
   }rerender();
 });
 host.querySelector('[data-rust-download]')?.addEventListener('click',()=>{
  const j=state.iso3d.job;if(j.status==='DONE'&&j.raw?.rustReference)downloadText('iso-rust-cold-reference-receipt.json',JSON.stringify(j.raw.rustReference.receipt,null,2),'application/json');
 });
 host.querySelector('[data-rust-event-download]')?.addEventListener('click',()=>{
  const ref=state.iso3d.job?.raw?.rustReference;
  if(state.iso3d.job?.status==='DONE'&&ref?.scheduleReceipt)downloadText('iso-rust-event-schedule.json',JSON.stringify({...ref.scheduleReceipt,acceptedNativeReceiptSha256:ref.receipt.receiptSha256},null,2),'application/json');
 });
 host.querySelector('[data-rust-signed]')?.addEventListener('click',()=>{
  const j=state.iso3d.job;if(j.status==='DONE'&&j.raw?.rustReference)downloadText('iso-rust-signed-reference.json',JSON.stringify(j.raw.rustReference.signed,null,2),'application/json');
 });
 host.querySelector('[data-rust-original]')?.addEventListener('click',()=>downloadText(state.iso3d.rustOriginalName??'original.uxml',state.iso3d.rustOriginalBytes,'application/xml'));
}
