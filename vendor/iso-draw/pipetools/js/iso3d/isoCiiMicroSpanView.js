import {previewCii14MicroSpan,applyCii14MicroSpan} from '../../../src/iso3d/cii14/ciiMicroSpanReview.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
const stateFor=iso=>iso.ciiMicroSpanPreview?.doc===iso.doc?iso.ciiMicroSpanPreview:{doc:iso.doc,selected:[],preview:null,error:null,open:false};
export function renderCiiMicroSpan(iso){
 const doc=iso.doc,group=doc.cii14SourceReview?.exactBendGroup;if(!group?.shortSpans.length)return '';
 const s=stateFor(iso),pending=group.shortSpans.filter(x=>doc.segments.some(m=>m.id===x.memberId)),saved=doc.cii14SourceReview.microSpanReviews??[];
 return `<details class="iso-warn-box" data-cii-micro-span ${s.open||s.selected.length?'open':''}><summary>Review source-rounded shared bend tangents</summary>
 <p>Only an unnamed, unprotected tangent may be joined to an existing original station. Both exact radii and fixed far stations remain. No automatic repair or analysis release.</p>
 ${pending.map(x=>`<label><input type="checkbox" data-cii-micro-row="${esc(x.memberId)}" ${s.selected.includes(x.memberId)?'checked':''}> ${esc(x.sourceComponentId)} · ${x.lengthMm.toFixed(9)} mm</label>`).join('')}
 ${pending.length?`<button type="button" data-cii-micro-preview ${iso.editMode&&s.selected.length?'':'disabled'}>Preview selected shared tangent repairs</button>`:''}
 ${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
 ${s.preview?`<section data-cii-micro-result>${s.preview.receipts.map(r=>row(r)).join('')}<button type="button" data-cii-micro-apply class="iso-apply-btn">Apply reviewed shared tangents</button><button type="button" data-cii-micro-cancel>Cancel</button></section>`:''}
 ${saved.map(r=>`<div data-cii-micro-saved>${row(r)}</div>`).join('')}</details>`;
}
function row(r){return `<p>Station ${esc(r.station)} · native E${r.sourceElement} retained as circular bend · remove source-rounded ${r.oldLengthMm.toFixed(9)} mm span · exact R ${r.radiusMm} mm · fixed far point ${esc(r.farPoint.join(' / '))} · tangent mismatch ${r.tangentMismatchRad.toExponential(3)} rad · HOLD.</p>`;}
export function bindCiiMicroSpan(root,state,commit,rerender){
 const el=root.querySelector('[data-cii-micro-span]');if(!el)return;
 const s=stateFor(state.iso3d);state.iso3d.ciiMicroSpanPreview=s;el.ontoggle=()=>{if(el.isConnected)s.open=el.open;};
 const live=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiMicroSpanPreview===s&&state.iso3d.editMode;
 for(const b of el.querySelectorAll('[data-cii-micro-row]'))b.onchange=()=>{s.selected=b.checked?[...s.selected,b.dataset.ciiMicroRow]:s.selected.filter(x=>x!==b.dataset.ciiMicroRow);s.preview=null;s.error=null;rerender();};
 const bind=(key,fn)=>{const b=el.querySelector('[data-cii-micro-'+key+']');if(b)b.onclick=fn;};
 bind('preview',()=>{if(!live())return;const p=previewCii14MicroSpan(s.doc,s.selected,true);s.preview=p.ok?p:null;s.error=p.ok?null:p.reason;rerender();});
 bind('apply',()=>{if(!live())return;const d=applyCii14MicroSpan(s.doc,s.preview);if(d)commit(d,'Reviewed source-rounded shared bend tangents');});
 bind('cancel',()=>{s.preview=null;s.error=null;rerender();});
}
