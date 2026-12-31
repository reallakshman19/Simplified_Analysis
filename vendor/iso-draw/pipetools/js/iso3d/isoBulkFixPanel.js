import { planIsoBulkProcess } from '../../../src/iso3d/isoBulkProcess.js';
import { planIsoBulkRestraints } from '../../../src/iso3d/isoBulkRestraints.js';
import { planIsoBulkSections } from '../../../src/iso3d/isoBulkSections.js';
import { computeNtsNodePositions } from '../../../src/iso3d/isoNtsLayout.js';
import { evaluateIsoReadiness } from '../../../src/iso3d/isoSolverReadiness.js';
import { isoBulkTabs, isoBulkProcessFormKey, readIsoBulkRestChoices, renderIsoBulkFields, renderIsoBulkPreview } from './isoBulkFixViews.js';
import { isoBulkPopupToggle, updateIsoBulkPopup } from './isoBulkPopup.js';
import { openIsoDrawer } from './isoPresentation.js';
import { focusIsoBulkFitting,loadIsoBulkCatalog,planIsoBulkTopologyForm } from './isoBulkTopologyPlan.js';
import { isoFittingRows } from '../../../src/iso3d/isoFittingRows.js';
import { changeIsoFittingReview } from '../../../src/iso3d/isoFittingReviewPlan.js';
import {openShoePopup} from './isoShoePopup.js';
import {shoeProposals} from '../../../src/iso3d/isoShoeReview.js';
const available = iso => iso.editMode && iso.job?.status!=='RUNNING';
const references = doc => ({nodes:doc.nodes,segments:doc.segments,source:doc.sourceMap});
const draftFor = iso => {
  const draft=iso.bulkFixDraft;
  return draft?.source===iso.doc.sourceMap && draft?.nodes===iso.doc.nodes && draft?.segments===iso.doc.segments ? draft : null;
};
const usablePreview = (iso,preview) => preview?.doc===iso.doc && preview?.mode===iso.solverMode && preview?.config===iso.solverConfig;

export function syncIsoBulkPopup(state) {
  const iso=state.iso3d,draft=iso.bulkFixDraft;
  if (draft?.floating && draft.source===iso.doc.sourceMap && !draftFor(iso)) {
    state.iso3d={...iso,bulkFixDraft:{...draft,...references(iso.doc),preview:null}};
  }
}

export function renderIsoBulkFixPanel(iso, floating=false) {
  const draft=draftFor(iso);
  if (!draft || Boolean(draft.floating)!==floating) return floating?'':'<button type="button" class="iso-mini-btn" data-iso-bulk-open>'+
    (draft?.floating?'Focus bulk editor':'Preview bulk fixes')+'</button>';
  const preview=usablePreview(iso,draft.preview)?draft.preview:null;
  const canApply=available(iso) && preview?.plan.doc;
  return `<section class="iso-bulk-panel" aria-label="Bulk fixes">
    <header>${floating?`<button type="button" class="iso-mini-btn iso-bulk-move" data-iso-bulk-move title="Drag or use arrow keys to move">Bulk fixes</button>`:'<strong>Bulk fixes</strong>'}
      <div class="iso-bulk-actions">${isoBulkPopupToggle(floating)}<button class="iso-mini-btn" type="button" data-iso-bulk-close>Close</button></div></header>
    <div class="iso-bulk-tabs" aria-label="Bulk fix categories">${Object.entries(isoBulkTabs).map(([key,label])=>
      `<button type="button" class="iso-mini-btn" data-iso-bulk-tab="${key}" aria-pressed="${draft.tab===key}">${label}</button>`).join('')}</div>
    ${available(iso)?'':'<p role="status">'+(iso.editMode?'Finish the current check to apply fixes.':'Enable Edit mode to apply fixes.')+'</p>'}
    ${draft.tab==='restraints'&&shoeProposals(iso.doc).length?'<button type="button" class="iso-mini-btn" data-review-shoes>Review SHOE restraints</button>':''}
    <form data-iso-bulk-form>
      <div class="iso-bulk-fields">
        ${renderIsoBulkFields(iso,draft)}
        <div data-iso-bulk-review>${renderIsoBulkPreview(preview,draft.tab)}</div>
      </div>
      <div class="iso-bulk-actions">
        <button class="iso-mini-btn" type="submit">Preview changes</button>
        <button class="iso-apply-btn" type="button" data-iso-bulk-apply ${canApply?'':'disabled'}>
          Apply${canApply?' '+preview.plan.rows.length+(preview.plan.rows.length===1?' change':' changes'):''}</button>
      </div>
    </form>
  </section>`;
}

export function renderIsoBulkPopup(host,iso) {
  updateIsoBulkPopup(host.querySelector('[data-iso-bulk-popup]'),renderIsoBulkFixPanel(iso,true));
}

function planFixes(doc,draft,data) {
  if (draft.tab==='restraints') return planIsoBulkRestraints(doc,readIsoBulkRestChoices(doc,data));
  if (draft.tab==='process') return planIsoBulkProcess(doc,{key:data.groupKey,caseId:data.caseId,values:data});
  if (draft.tab==='sections') {
    const springIds=Object.keys(data).filter(key=>key.startsWith('spring:') && data[key]).map(key=>key.slice(7));
    return planIsoBulkSections(doc,{...data,springIds},draft.catalogs?.sections??{});
  }
  return planIsoBulkTopologyForm(doc,data,draft.catalogs?.topology);
}

function formData(form) {
  return Object.fromEntries([...form.elements].filter(input=>input.name).map(input=>[
    input.name,input.type==='checkbox'?input.checked:input.value,
  ]));
}

export function openIsoBulkFix(state,tab,row=null,operation=null) {
    const iso=state.iso3d,current=draftFor(iso);
    tab=tab||current?.tab||'restraints';
    const draft=current??{...references(iso.doc),forms:{},processValues:{},dirty:{}};
    if (draft.tab!==tab) draft.preview=null;
    draft.tab=tab;
    if (row) focusIsoBulkFitting(draft,row,operation);
    else if (tab==='topology' && draft.forms.topology?.focusId) delete draft.forms.topology;
    if (row?.action==='corner' && operation==='elbows') {
      const plan=planFixes(iso.doc,draft,draft.forms.topology);
      const remaining=evaluateIsoReadiness(plan.doc??iso.doc,iso.solverMode,iso.solverConfig).blockers.length;
      draft.preview={doc:iso.doc,mode:iso.solverMode,config:iso.solverConfig,plan,remaining};
    }
    state.iso3d={...(draft.floating?iso:openIsoDrawer(iso,'solver')),bulkFixDraft:draft};
}

export function bindIsoBulkFixPanel(host,state,rerender,commit) {
  host.querySelectorAll('[data-iso-bulk-open]').forEach(button=>button.onclick=()=>{
    openIsoBulkFix(state,button.dataset.isoBulkOpen);
    rerender();
    host.querySelector('[data-iso-bulk-pin]')?.focus({preventScroll:true});
  });
  const draft=draftFor(state.iso3d), form=host.querySelector('[data-iso-bulk-form]');
  if (!draft || !form) return;
  const shoes=host.querySelector('[data-review-shoes]');
  if(shoes){
    shoes.disabled=!available(state.iso3d);
    shoes.onclick=()=>{
      const doc=state.iso3d.doc;
      openShoePopup(doc,(next,rows)=>{
        if(doc!==state.iso3d.doc||!available(state.iso3d))throw Error('Model changed. Reopen restraint review.');
        commit(next,'Mapped '+rows.length+' source restraints. Run Check.');
      });
    };
  }
  const processKey=isoBulkProcessFormKey(form.elements.groupKey?.value,form.elements.caseId?.value);
  const dirtyKey=draft.tab==='process'?processKey:draft.tab;
  const apply=form.querySelector('[data-iso-bulk-apply]');
  loadIsoBulkCatalog(state,draft,rerender);
  host.querySelector('[data-iso-bulk-close]').onclick=()=>{
    state.iso3d={...state.iso3d,bulkFixDraft:null};
    rerender();
    host.querySelector('[data-iso-bulk-open]')?.focus({preventScroll:true});
  };
  host.querySelector('[data-iso-bulk-pin]').onclick=()=>{
    const iso=state.iso3d;
    draft.floating=!draft.floating;
    state.iso3d=draft.floating?iso:openIsoDrawer(iso,'solver');
    rerender();
    host.querySelector('[data-iso-bulk-pin]')?.focus({preventScroll:true});
  };
  form.querySelectorAll('[data-iso-bulk-focus]').forEach(button=>button.onclick=()=>{
    const iso=state.iso3d, nodes=iso.overlay.nts?computeNtsNodePositions(iso.doc):iso.doc.nodes;
    const node=nodes.find(n=>n.id===button.dataset.isoBulkFocus);
    if (!node) return;
    state.iso3d={...iso,camera:{...iso.camera,target:[node.x,node.y,node.z],panX:0,panY:0}};
    rerender();
  });
  const resetFocus=form.querySelector('[data-iso-bulk-clear-focus]');
  for (const button of form.querySelectorAll('[data-iso-bulk-skip-elbow]')) button.onclick=()=>{
    const iso=state.iso3d;
    if (!available(iso)) return;
    const row=isoFittingRows(iso.doc).find(item=>item.id===button.dataset.isoBulkSkipElbow);
    const result=changeIsoFittingReview(iso.doc,row,true);
    if (!result.doc) return;
    const data=record();
    for (const key of ['source','corner','part','owner']) delete data[key+':'+row.id];
    state.iso3d={...iso,bulkFixDraft:{...draft,...references(result.doc),preview:null}};
    commit(result.doc,result.message);
  };
  if (resetFocus) resetFocus.onclick=()=>{
    delete draft.forms.topology.focusId;
    draft.preview=null;
    rerender();
  };
  host.querySelectorAll('[data-iso-bulk-tab]').forEach(button=>button.onclick=()=>{
    draft.tab=button.dataset.isoBulkTab;
    draft.preview=null;
    rerender();
  });
  function record() {
    const data=formData(form);
    if (draft.tab==='process') draft.processValues[processKey]=data;
    else draft.forms[draft.tab]=data;
    return data;
  }
  form.oninput=event=>{
    record();
    if (!['groupKey','caseId'].includes(event.target.name)) draft.dirty[dirtyKey]=true;
    draft.preview=null;
    apply.disabled=true;
    apply.textContent='Apply';
    form.querySelector('[data-iso-bulk-review]').replaceChildren();
  };
  form.onchange=event=>{
    if (draft.tab==='topology' && event.target.matches('[data-iso-topology-refresh]')) {
      record();
      rerender();
      return;
    }
    if (!['groupKey','caseId'].includes(event.target.name)) return;
    record();
    draft[event.target.name]=event.target.value;
    draft.preview=null;
    rerender();
    host.querySelector('[data-iso-bulk-form]')?.elements[event.target.name]?.focus({preventScroll:true});
  };
  form.onsubmit=event=>{
    event.preventDefault();
    const iso=state.iso3d, data=record();
    const plan=planFixes(iso.doc,draft,data);
    const remaining=evaluateIsoReadiness(plan.doc??iso.doc,iso.solverMode,iso.solverConfig).blockers.length;
    draft.preview={doc:iso.doc,mode:iso.solverMode,config:iso.solverConfig,plan,remaining};
    rerender();
  };
  apply.onclick=()=>{
    const iso=state.iso3d, preview=draft.preview;
    if (!available(iso) || !usablePreview(iso,preview) || !preview.plan.doc) return;
    delete draft.dirty[dirtyKey];
    state.iso3d={...iso,bulkFixDraft:{...draft,preview:null,nodes:preview.plan.doc.nodes,segments:preview.plan.doc.segments}};
    commit(preview.plan.doc,'Applied '+preview.plan.rows.length+' bulk fixes');
  };
}
