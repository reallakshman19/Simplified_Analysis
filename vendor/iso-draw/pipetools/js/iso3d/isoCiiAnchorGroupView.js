import {previewCii14AnchorGroup,applyCii14AnchorGroup} from '../../../src/iso3d/cii14/ciiAnchorGroupReview.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
const current=iso=>iso.ciiAnchorPreview?.doc===iso.doc?iso.ciiAnchorPreview:{doc:iso.doc,confirmed:false,open:false};
export function renderCiiAnchorGroup(iso){
 if(!iso.doc.cii14SourceReview)return '';const s=current(iso),saved=iso.doc.cii14SourceReview.anchorGroupReview,r=saved??s.preview?.receipt;
 return `<details class="iso-warn-box" data-cii-anchor-group ${s.open||s.confirmed||saved?'open':''}><summary>Review native absolute and CNode anchor laws</summary><p>Exact original ideal marker comparison only. Four or more separate stations may remain coincident; do not merge or ground a relative anchor. Six kinematic DOFs; no automatic solver transfer.</p>
 ${saved?'':`<label><input type="checkbox" data-cii-anchor-confirm ${s.confirmed?'checked':''}> Confirm ideal native rigid marker and exact displayed CNode coincidence for reference comparison</label><button type="button" data-cii-anchor-preview ${iso.editMode&&s.confirmed?'':'disabled'}>Preview native anchor laws</button>`}
 ${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
 ${r?`<section data-cii-anchor-receipt><p>${r.totals.absolute} absolute anchors · ${r.totals.relative} relative anchors · separate source identities retained.</p>${r.rows.map(x=>`<p>Native line ${x.line} · station ${x.node} ${x.cnode?' → CNode '+x.cnode:' → ground'} · ${esc(x.dofs.join('/'))} · original K ${x.rawStiffness} ${esc(x.stiffnessUnit)} · ${esc(x.authority)}</p>`).join('')}${saved?'<p>Saved native anchor evidence. Production remains HOLD.</p>':'<button type="button" class="iso-apply-btn" data-cii-anchor-apply>Accept native anchor evidence</button><button type="button" data-cii-anchor-cancel>Cancel</button>'}</section>`:''}</details>`;
}
export function bindCiiAnchorGroup(root,state,commit,rerender){
 const panel=root.querySelector('[data-cii-anchor-group]');if(!panel)return;const s=current(state.iso3d);state.iso3d.ciiAnchorPreview=s;panel.ontoggle=()=>{if(panel.isConnected)s.open=panel.open;};
 const live=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiAnchorPreview===s&&state.iso3d.editMode;
 const bind=(k,fn)=>{const e=panel.querySelector('[data-cii-anchor-'+k+']');if(e)e.onclick=fn;};
 const c=panel.querySelector('[data-cii-anchor-confirm]');if(c)c.onchange=()=>{s.confirmed=c.checked;s.preview=null;rerender();};
 bind('preview',async()=>{if(!live())return;const p=await previewCii14AnchorGroup(s.doc,s.confirmed);if(!live())return;s.preview=p.ok?p:null;s.error=p.ok?null:p.reason;rerender();});
 bind('apply',()=>{if(!live())return;const d=applyCii14AnchorGroup(s.doc,s.preview);if(d)commit(d,'Reviewed native anchor group evidence');});
 bind('cancel',()=>{s.preview=null;rerender();});
}
