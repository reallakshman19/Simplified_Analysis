import {previewCii14ConsumedCarriers,applyCii14ConsumedCarriers} from '../../../src/iso3d/cii14/ciiConsumedCarrierReview.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
const current=iso=>iso.ciiCarrierReview?.doc===iso.doc?iso.ciiCarrierReview:{doc:iso.doc,confirmed:false,open:false};
export function renderCiiConsumedCarrier(iso){
 const review=iso.doc.cii14SourceReview;if(!review?.exactBendGroup||!review.materialReview)return '';const s=current(iso),saved=review.consumedCarrierReview,r=saved??s.preview?.receipt;
 return `<details class="iso-warn-box" data-cii-carrier-review ${s.open||s.confirmed||saved?'open':''}><summary>Review fully consumed native bend carriers</summary><p>W-only source ownership reconciliation. A straight source carrier fully taken out by the preceding arc has no additional physical length or mass. Compare identical cold properties and retain original source rows. Deferred loads and code differences remain HOLD.</p>
 ${saved?'':`<label><input type="checkbox" data-cii-carrier-confirm ${s.confirmed?'checked':''}> Confirm cold gravity-only carrier coverage review</label><button type="button" data-cii-carrier-preview ${iso.editMode&&s.confirmed?'':'disabled'}>Preview consumed native carriers</button>`}
 ${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
 ${r?`<section data-cii-carrier-receipt><p>${r.totals.accounted}/${r.totals.original} source elements accounted · ${r.totals.direct} directly represented · ${r.totals.consumed} fully consumed carriers, no added mass.</p>${r.rows.map(x=>`<p>E${x.element} · consumed by E${x.bendElement} · exact takeout ${x.exactTakeoutMm.toFixed(6)} mm · R ${x.exactRadiusMm} mm · deferred original force lines ${esc(x.deferredForceLines.join(', ')||'none')} · ${x.sourceCodeDifference?'code difference HOLD':'cold properties matched'}</p>`).join('')}${saved?'<p>Saved cold W-only carrier evidence. Production remains HOLD.</p>':'<button type="button" class="iso-apply-btn" data-cii-carrier-apply>Accept consumed carrier evidence</button><button type="button" data-cii-carrier-cancel>Cancel</button>'}</section>`:''}</details>`;
}
export function bindCiiConsumedCarrier(root,state,commit,rerender){
 const panel=root.querySelector('[data-cii-carrier-review]');if(!panel)return;const s=current(state.iso3d);state.iso3d.ciiCarrierReview=s;panel.ontoggle=()=>{if(panel.isConnected)s.open=panel.open;};
 const live=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiCarrierReview===s&&state.iso3d.editMode;
 const bind=(k,fn)=>{const e=panel.querySelector('[data-cii-carrier-'+k+']');if(e)e.onclick=fn;};
 const c=panel.querySelector('[data-cii-carrier-confirm]');if(c)c.onchange=()=>{s.confirmed=c.checked;s.preview=null;rerender();};
 bind('preview',async()=>{if(!live())return;const p=await previewCii14ConsumedCarriers(s.doc,s.confirmed);if(!live())return;s.preview=p.ok?p:null;s.error=p.ok?null:p.reason;rerender();});
 bind('apply',()=>{if(!live())return;const d=applyCii14ConsumedCarriers(s.doc,s.preview);if(d)commit(d,'Reviewed fully consumed native carrier coverage');});
 bind('cancel',()=>{s.preview=null;rerender();});
}
