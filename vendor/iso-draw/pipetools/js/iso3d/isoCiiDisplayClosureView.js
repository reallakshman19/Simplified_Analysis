import {previewCii14DisplayClosure,applyCii14DisplayClosure} from '../../../src/iso3d/cii14/ciiDisplayClosureReview.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
import {selectIsoCanvasTarget} from './isoCanvasGestureActions.js';
const current=iso=>iso.ciiClosurePreview?.doc===iso.doc?iso.ciiClosurePreview:{doc:iso.doc,confirmed:false};
const fmt=v=>v.map(x=>Number(x.toFixed(6))).join(' / ');
export function renderCiiDisplayClosure(iso){
 if(!iso.doc.cii14SourceReview)return '';
 const s=current(iso),saved=iso.doc.cii14SourceReview.displayClosureReview,r=saved??s.preview?.receipt;
 return `<details class="iso-warn-box" data-cii-display-closure ${s.confirmed||saved||s.error?'open':''}><summary>Reconcile displayed loop dimensions against original native deltas</summary><p>A closed display does not establish correct dimensions. Show each original signed discrepancy, with fitting and rigid owners protected.</p>
 ${saved?'':`<label><input type="checkbox" data-cii-closure-confirm ${s.confirmed?'checked':''} ${iso.editMode?'':'disabled'}> Review displayed geometry evidence only</label><button type="button" class="iso-mini-btn" data-cii-closure-preview ${iso.editMode&&s.confirmed?'':'disabled'}>Preview displayed loop reconciliation</button>`}
 ${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
 ${r?`<section data-cii-closure-receipt><p>${r.elementCount} native elements · ${r.stationCount} exact stations · ${r.cycles.length} loops · ${r.discrepancies.length} dimension discrepancies above 0.002 mm.</p>
 ${r.cycles.map(c=>`<p>Cycle via E${c.chordElement}: native ${c.sourceMagnitudeMm.toFixed(6)} mm → displayed ${c.displayMagnitudeMm.toFixed(6)} mm; differing elements ${c.discrepancyElements.join(', ')||'rounding only'}.</p>`).join('')}
 ${r.discrepancies.map(x=>`<div><p>E${x.element} · ${x.from} → ${x.to} · ${esc(x.classification)} · ${x.magnitudeMm.toFixed(6)} mm.</p><p>Native Δ ${fmt(x.sourceDeltaMm)} → displayed Δ ${fmt(x.displayDeltaMm)} mm; signed change ${fmt(x.correctionMm)}.</p><button type="button" class="iso-mini-btn" data-cii-closure-focus="${x.element}">Focus E${x.element} in canvas</button></div>`).join('')}
 ${saved?'<p>Saved review only. Original production HOLD unchanged.</p>':'<button type="button" class="iso-apply-btn" data-cii-closure-apply>Accept display evidence only</button><button type="button" class="iso-mini-btn" data-cii-closure-cancel>Cancel</button><p>Preview only. Original production HOLD unchanged.</p>'}</section>`:''}</details>`;
}
export function bindCiiDisplayClosure(root,state,commit,rerender){
 const panel=root.querySelector('[data-cii-display-closure]');if(!panel)return;const s=current(state.iso3d);state.iso3d.ciiClosurePreview=s;
 const live=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiClosurePreview===s;
 const bind=(k,fn)=>{const el=panel.querySelector('[data-cii-closure-'+k+']');if(el)el.onclick=fn;};
 const c=panel.querySelector('[data-cii-closure-confirm]');if(c)c.onchange=e=>{s.confirmed=e.target.checked;s.preview=null;rerender();};
 bind('preview',async()=>{if(!state.iso3d.editMode)return;const p=await previewCii14DisplayClosure(s.doc,s.confirmed);if(!live())return;s.preview=p.ok?p:null;s.error=p.ok?null:p.reason;rerender();});
 bind('apply',()=>{if(!live()||!state.iso3d.editMode)return;const d=applyCii14DisplayClosure(s.doc,s.preview);if(d)commit(d,'Reviewed native displayed loop evidence');});
 bind('cancel',()=>{s.preview=null;rerender();});
 for(const b of panel.querySelectorAll('[data-cii-closure-focus]'))b.onclick=()=>{
  const iso=state.iso3d,element=Number(b.dataset.ciiClosureFocus),owners=iso.doc.sourceMap.graph.components.filter(x=>Number(x.rawAttributes?.['CII-ELEMENT'])===element).map(x=>x.id);
  const seg=iso.doc.segments.find(x=>owners.includes(x.meta?.sourceComponentId));if(!seg)return;
  const next=selectIsoCanvasTarget(iso,{kind:'segment',seg});state.iso3d={...next,ciiClosurePreview:{...s,doc:next.doc,preview:s.preview&&{...s.preview,doc:next.doc}}};rerender();
 };
}
