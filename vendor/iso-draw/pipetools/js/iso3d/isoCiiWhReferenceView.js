import {previewCiiWhPeerReference,runCiiWhPeerReference} from '../../../src/iso3d/cii14/ciiWhPeerReference.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
const current=iso=>iso.ciiWhReference?.doc===iso.doc?iso.ciiWhReference:{doc:iso.doc,report:'',confirmed:false};
export function renderCiiWhReference(iso){
 if(!iso.doc.cii14SourceReview)return '';
 const s=current(iso),p=s.preview,q=s.result,auto=s.autoReceipt;
 return `<details class="iso-warn-box" data-cii-wh-reference ${s.ref||s.error?'open':''}>
 <summary>Reviewed W+H peer benchmark (not production)</summary>
 <p>Use the exact mechanical-reference JSON exported by 3D Calc and the original constant-effort hanger report. This does not assign operating cases or release source HOLD.</p>
 <label>Peer reference JSON <input type="file" accept=".json,application/json" data-cii-wh-file></label>
 <p>${s.ref?'Reference loaded: '+esc(s.ref.inputSha256??'invalid'):'No reference loaded'}</p>
 <label>Original hanger report <textarea data-cii-wh-report rows="5">${esc(s.report)}</textarea></label>
 <label><input type="checkbox" data-cii-wh-confirm ${s.confirmed?'checked':''}> Review ideal, zero-friction, cold W+H reference only; no code or operating qualification.</label>
 <button type="button" class="iso-mini-btn" data-cii-wh-preview ${s.busy?'disabled':''}>Preview exact input</button>
 ${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
 ${p?.ok?`<p data-cii-wh-summary>${p.summary.nodes} nodes · ${p.summary.members} members · ${p.summary.massKg.toFixed(6)} kg · ${p.summary.anchors} anchors · ${p.summary.faces} faces · original source verified</p>
 <p>Input SHA: ${esc(p.summary.inputSha256)}</p><button type="button" class="iso-apply-btn" data-cii-wh-run ${s.busy?'disabled':''}>Run same-input reference</button><button type="button" class="iso-mini-btn" data-cii-wh-auto-run ${s.busy||s.autoBusy?'disabled':''}>Run Auto W+H (original zero friction)</button>`:''}
 ${q?`<p role="status" data-cii-wh-result>${esc(q.status)} ${q.message?esc(q.message):`· ${q.matchedLeaves.toLocaleString('en-US')} physical fields · ${q.massKg.toFixed(6)} kg · Z reaction ${q.netReactionZ.toFixed(6)} N`}</p>`:''}
 ${q?.status==='REFERENCE_MATCH_EXACT'?'<button type="button" class="iso-mini-btn" data-cii-wh-export>Download reference receipt JSON</button>':''}
 ${s.autoBusy?'<button type="button" data-cii-wh-auto-cancel>Cancel Auto reference</button>':''}
 ${auto?`<section data-cii-wh-auto-result><p>${esc(auto.status)} · ${auto.checks.filter(x=>x.passed).length}/${auto.checks.length} Auto increments · original positive friction ${auto.nativePositiveFriction} · result SHA ${esc(auto.resultSha256)}</p><button type="button" data-cii-wh-auto-export>Download Auto W+H receipt</button></section>`: ''}
 <p>Production solve remains BLOCKED.</p></details>`;
}
export function bindCiiWhReference(host,state,rerender,download){
 const root=host.querySelector('[data-cii-wh-reference]');if(!root)return;
 const old=state.iso3d.ciiWhReference;if(old&&old.doc!==state.iso3d.doc)old.autoWorker?.terminate();const s=current(state.iso3d);state.iso3d.ciiWhReference=s;
 const alive=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiWhReference===s;
 const clear=()=>{s.autoWorker?.terminate();s.autoWorker=null;s.autoBusy=false;s.autoReceipt=null;s.preview=null;s.result=null;s.error=null;};
 const apply=()=>{if(alive())rerender();};
 root.querySelector('[data-cii-wh-file]').onchange=async e=>{
  clear();s.ref=null;const f=e.target.files[0];
  if(!f)return apply();
  if(f.size>10_000_000){s.error='Reference exceeds bounded 10 MB limit.';return apply();}
  s.busy=true;try {const ref=JSON.parse(await f.text());if(alive())s.ref=ref;}catch{ s.error='Invalid reference JSON.';}finally{s.busy=false;apply();}
 };
 for(const [sel,key] of [['[data-cii-wh-report]','report'],['[data-cii-wh-confirm]','confirmed']]){
  root.querySelector(sel).onchange=e=>{s[key]=key==='confirmed'?e.target.checked:e.target.value;clear();apply();};
 }
 root.querySelector('[data-cii-wh-preview]').onclick=async()=>{
  clear();s.busy=true;try{const p=await previewCiiWhPeerReference(s.doc,s.ref,s.report,s.confirmed);if(alive()){s.preview=p.ok?p:null;s.error=p.ok?null:p.message;}}finally{s.busy=false;apply();}
 };
 const run=root.querySelector('[data-cii-wh-run]');if(run)run.onclick=async()=>{
  s.busy=true;try{const r=await runCiiWhPeerReference(s.doc,s.preview);if(alive())s.result=r;}finally{s.busy=false;apply();}
 };
 const autoRun=root.querySelector('[data-cii-wh-auto-run]');if(autoRun)autoRun.onclick=async()=>{if(!alive()||!s.preview?.ok||s.autoBusy)return;s.autoBusy=true;s.autoReceipt=null;const p=await previewCiiWhPeerReference(s.doc,s.preview.reference,s.preview.reportText,true);if(!alive()||!p.ok){s.autoBusy=false;s.error=p.message??'Stale reference.';apply();return;}const w=new Worker(new URL('./isoCiiWhAutoWorker.js',import.meta.url),{type:'module'});s.autoWorker=w;w.onmessage=e=>{if(!alive()||s.autoWorker!==w)return;s.autoBusy=false;s.autoReceipt=e.data.ok?e.data.receipt:null;s.error=e.data.ok?null:e.data.message;w.terminate();s.autoWorker=null;apply();};w.onerror=e=>{if(alive()&&s.autoWorker===w){s.autoBusy=false;s.error=e.message;s.autoWorker=null;apply();}w.terminate();};const ref=p.reference;w.postMessage({input:ref.input,inputSha256:ref.inputSha256,sourceSha256:ref.sourceSha256,massKg:ref.massKg});apply();};
 const cancel=root.querySelector('[data-cii-wh-auto-cancel]');if(cancel)cancel.onclick=()=>{s.autoWorker?.terminate();s.autoWorker=null;s.autoBusy=false;s.autoReceipt=null;apply();};
 const ae=root.querySelector('[data-cii-wh-auto-export]');if(ae)ae.onclick=()=>download('cii14-wh-auto-receipt.json',JSON.stringify(s.autoReceipt,null,2),'application/json');
 const exp=root.querySelector('[data-cii-wh-export]');if(exp)exp.onclick=()=>download('cii14-wh-peer-receipt.json',JSON.stringify(s.result,null,2),'application/json');
}
