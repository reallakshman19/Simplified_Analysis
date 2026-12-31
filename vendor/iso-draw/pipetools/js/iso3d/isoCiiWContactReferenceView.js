import {previewCiiWContactPeerReference} from '../../../src/iso3d/cii14/ciiWContactPeerReference.js';
import {loadVerifiedCiiMaterialPack} from './isoCiiMaterialReviewView.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
const current=iso=>iso.ciiWContactPeer?.doc===iso.doc?iso.ciiWContactPeer:{doc:iso.doc,confirmed:false};
export function renderCiiWContactPeer(iso){
 const r=iso.doc.cii14SourceReview;if(!r?.contactLawReview||!r?.materialReview||!r?.reducerReview)return '';
 const s=current(iso),p=s.preview,q=s.receipt,expected=s.reference?.resultReceipt;
 return `<details class="iso-warn-box" data-cii-W-contact-peer ${s.open||s.reference?'open':''}><summary>Whole-source gravity / positive friction peer reference</summary><p>Verified exact source-bound input exported from 3D Calc. Independent same pinned kernel, isolated worker. Gravity only; no operating pressure/temperature, code or production release.</p>
 <label>Peer reference JSON <input type="file" accept=".json,application/json" data-cii-W-peer-file></label><p>${s.reference?'Reference loaded: '+esc(s.reference.inputSha256??'invalid'):'No reference loaded'}</p>
 <label><input type="checkbox" data-cii-W-peer-confirm ${s.confirmed?'checked':''}> Confirm reviewed gravity/contact peer reference only</label><button type="button" class="iso-mini-btn" data-cii-W-peer-preview ${s.reference&&s.confirmed&&!s.busy?'':'disabled'}>Preview exact peer W contact input</button>
 ${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
 ${p?.ok?`<section data-cii-W-peer-preview-receipt><p>${p.summary.nodes} nodes · ${p.summary.members} members · ${p.summary.contacts} contact faces · ${p.summary.positiveFriction} positive-friction contacts · ${p.summary.rigidReversals} numerical rigid parent reversal.</p><p>Solver ${esc(s.reference.solverVariant??'baseline pinned')} · Input SHA ${esc(p.inputSha256)}</p><button type="button" class="iso-apply-btn" data-cii-W-peer-run ${s.busy?'disabled':''}>Run exact peer W contact reference</button></section>`:''}
 ${s.busy?'<button type="button" class="iso-mini-btn" data-cii-W-peer-cancel>Cancel isolated reference</button>':''}
 ${q?`<section data-cii-W-peer-result><p>${esc(q.status)} · last accepted ${esc(q.lastConvergedStep??'none')} · solver ${esc(q.solverStatus)}</p><p>${q.attempts.length} actual attempts · result SHA ${esc(q.resultSha256)}</p>${q.structuralGuard?`<p>${q.structuralGuard.filter(x=>x.passed).length}/${q.structuralGuard.length} accepted frame structural, dimensioned global wrench and Coulomb checks.</p>`: ''}${expected?`<p>${q.resultSha256===expected.resultSha256&&q.inputSha256===expected.inputSha256?'EXACT PEER RESULT MATCH':'PEER RESULT DIFFERS'} · includes rejected diagnostic status, not proof of convergence.</p>`:''}${q.attempts.map(x=>`<p>${esc(x.id)}: ${x.converged?'accepted':'rejected'} · ${x.iterations} iterations</p>`).join('')}<button type="button" class="iso-mini-btn" data-cii-W-peer-export>Download peer result receipt</button></section>`:''}
 <p>Production source HOLD remains.</p></details>`;
}
export function bindCiiWContactPeer(root,state,rerender,download){
 const panel=root.querySelector('[data-cii-W-contact-peer]');if(!panel)return;const old=state.iso3d.ciiWContactPeer;if(old&&old.doc!==state.iso3d.doc)old.worker?.terminate();
 const s=current(state.iso3d);state.iso3d.ciiWContactPeer=s;panel.ontoggle=()=>{if(panel.isConnected)s.open=panel.open;};
 const live=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiWContactPeer===s;
 const clear=()=>{s.worker?.terminate();s.worker=null;s.busy=false;s.preview=null;s.receipt=null;s.error=null;};
 const file=panel.querySelector('[data-cii-W-peer-file]');file.onchange=async e=>{clear();s.reference=null;const f=e.target.files[0];if(!f)return;if(f.size>10_000_000){s.error='Reference file exceeds bounded limit.';rerender();return;}try{const ref=JSON.parse(await f.text());if(live())s.reference=ref;}catch{s.error='Invalid reference JSON.';}if(live())rerender();};
 const confirm=panel.querySelector('[data-cii-W-peer-confirm]');confirm.onchange=e=>{clear();s.confirmed=e.target.checked;rerender();};
 const bind=(key,fn)=>{const el=panel.querySelector('[data-cii-W-peer-'+key+']');if(el)el.onclick=fn;};
 bind('preview',async()=>{clear();s.busy=true;const p=await previewCiiWContactPeerReference(s.doc,s.reference,s.confirmed,loadVerifiedCiiMaterialPack);if(!live())return;s.busy=false;s.preview=p.ok?p:null;s.error=p.ok?null:p.message;rerender();});
 bind('run',()=>{if(!live()||!s.preview?.ok)return;s.busy=true;s.receipt=null;const w=new Worker(new URL('./isoCiiWContactReferenceWorker.js',import.meta.url),{type:'module'});s.worker=w;w.onmessage=e=>{if(!live()||s.worker!==w)return;const p=e.data;s.receipt=p.ok?p.receipt:null;s.error=p.ok?null:p.message;s.busy=false;w.terminate();s.worker=null;rerender();};w.onerror=e=>{if(live()){s.error=e.message;s.busy=false;s.worker=null;rerender();}w.terminate();};w.postMessage(s.preview.reference);rerender();});
 bind('cancel',()=>{s.worker?.terminate();s.worker=null;s.busy=false;s.error='Isolated reference cancelled.';rerender();});
 bind('export',()=>download('cii14-W-contact-peer-source-receipt.json',JSON.stringify(s.receipt,null,2),'application/json'));
}
