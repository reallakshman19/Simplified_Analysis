import {previewCii14ReducerReview,applyCii14ReducerReview} from '../../../src/iso3d/cii14/ciiReducerReview.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
const current=iso=>iso.ciiReducerPreview?.doc===iso.doc?iso.ciiReducerPreview:{doc:iso.doc,confirmed:false};
export function renderCiiReducerReview(iso){
 if(!iso.doc.cii14SourceReview||!iso.doc.sourceMap.graph.components.some(c=>c.rawAttributes?.['CII-ELEMENT-TYPE']==='REDUCER'))return '';
 const s=current(iso),saved=iso.doc.cii14SourceReview.reducerReview,r=saved??s.preview?.receipt;
 return `<details class="iso-warn-box" data-cii-reducer-review ${s.open||s.confirmed||saved?'open':''}><summary>Review original native reducer inlet and outlet annuli</summary><p>Original v14 directed outlet and inlet sections, including reversal of normalized enlarging reducers. No inferred shape, SIF or solve release.</p>
 ${saved?'':`<label><input type="checkbox" data-cii-reducer-confirm ${s.confirmed?'checked':''}> Confirm original directed reducer section review only</label><button type="button" class="iso-mini-btn" data-cii-reducer-preview ${iso.editMode&&s.confirmed?'':'disabled'}>Preview native reducer annuli</button>`}
 ${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
 ${r?`<section data-cii-reducer-receipt><p>${r.rows.length} original directed reducers · ${r.rows.filter(x=>x.reverse).length} restored native port orientations.</p>${r.rows.map(x=>`<p>E${x.element} ${x.from} → ${x.to} · ${x.inletOdMm} × ${x.inletWallMm} → ${x.outletOdMm} × ${x.outletWallMm} mm · alpha ${x.alphaRawDegrees}° source raw ${x.reverse?'· reverse normalized working member':''}.</p>`).join('')}
 ${saved?'':`<button type="button" class="iso-apply-btn" data-cii-reducer-apply>Apply reviewed reducer annuli</button><button type="button" class="iso-mini-btn" data-cii-reducer-cancel>Cancel</button>`}<p>${saved?'Saved directed sections.':'Preview only.'} Production remains HOLD.</p></section>`:''}</details>`;
}
export function bindCiiReducerReview(root,state,commit,rerender){
 const panel=root.querySelector('[data-cii-reducer-review]');if(!panel)return;const s=current(state.iso3d);state.iso3d.ciiReducerPreview=s;panel.ontoggle=()=>{if(panel.isConnected)s.open=panel.open;};
 const live=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiReducerPreview===s;
 const bind=(k,fn)=>{const el=panel.querySelector('[data-cii-reducer-'+k+']');if(el)el.onclick=fn;};
 const c=panel.querySelector('[data-cii-reducer-confirm]');if(c)c.onchange=()=>{s.confirmed=c.checked;s.preview=null;rerender();};
 bind('preview',async()=>{if(!state.iso3d.editMode)return;const p=await previewCii14ReducerReview(s.doc,s.confirmed);if(!live())return;s.preview=p.ok?p:null;s.error=p.ok?null:p.reason;rerender();});
 bind('apply',()=>{if(!live()||!state.iso3d.editMode)return;const d=applyCii14ReducerReview(s.doc,s.preview);if(d)commit(d,'Applied original directed reducer annuli');});
 bind('cancel',()=>{s.preview=null;rerender();});
}
