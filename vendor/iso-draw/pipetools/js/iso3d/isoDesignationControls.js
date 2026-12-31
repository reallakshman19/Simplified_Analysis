import { canEditIsoRating, isoDesignationTargets, isoLineNo, isoNodeName, isoPieceRating, planIsoDesignations, planIsoNodeName } from '../../../src/iso3d/isoDesignations.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { selectedIsoNode } from './isoSelection.js';
import { isoSavedAttr } from './isoSavedFields.js';

const esc=value=>String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const draftValues=(iso,id)=>{
  const draft=iso.designationDraft;
  return draft?.id===id && draft.nodes===iso.doc.nodes && draft.segments===iso.doc.segments ? draft.values : {};
};

export function renderIsoLineProperties(iso,seg) {
  const disabled=iso.editMode?'':'disabled', pipe=seg.type==='PIPE';
  const draft=draftValues(iso,seg.id);
  const downstream=isoDesignationTargets(iso.doc,[seg.id],true).filter(piece=>piece.id!==seg.id);
  const title=downstream.length ? 'Downstream: '+downstream.map(piece=>piece.id).join(', ') : 'No downstream pieces on this line';
  return `<form class="iso-line-properties" data-iso-line-properties="${esc(seg.id)}" aria-label="Pipe and line properties">
    <div class="iso-form-grid"><label>Rating (Class)<input name="rating" data-iso-line-rating value="${esc(draft.rating ?? isoPieceRating(seg))}" placeholder="${pipe && iso.defaultPipeClass ? 'Default CL '+esc(iso.defaultPipeClass) : 'Unspecified'}" ${canEditIsoRating(seg)?disabled:'readonly'}${isoSavedAttr(isoPieceRating(seg))}></label>
    <label>Line No<input name="lineNo" data-iso-line-no maxlength="100" value="${esc(draft.lineNo ?? isoLineNo(seg))}" ${disabled}${isoSavedAttr(isoLineNo(seg))}></label></div>
    <div class="iso-head-actions"><button class="iso-mini-btn" type="submit" ${disabled}>Set line properties</button>
    <button class="iso-apply-btn" type="submit" data-iso-line-cascade title="${esc(title)}" ${disabled}>Set &amp; Cascade</button></div>
  </form>`;
}

export function renderIsoNodeProperties(iso) {
  const node=selectedIsoNode(iso.doc);
  if (!node) return '';
  const disabled=iso.editMode?'':'disabled';
  return `<div class="iso-sheet"><div class="iso-drawer-head"><strong>Node ${esc(node.id)}</strong>
    <button type="button" class="iso-mini-btn" data-iso-close-drawer aria-label="Close node properties">✕</button></div>
    <form data-iso-node-properties="${esc(node.id)}"><div class="iso-form-grid"><label>Node Name<input type="text" name="nodeName" data-iso-node-name maxlength="100" value="${esc(draftValues(iso,node.id).nodeName ?? isoNodeName(node))}" ${disabled}${isoSavedAttr(isoNodeName(node))}></label></div>
    <button class="iso-apply-btn" type="submit" ${disabled}>Set name</button></form></div>`;
}

export function bindIsoDesignationControls(host,state,seg,commit,rerender) {
  const bind=(selector,apply)=>{
    const form=host.querySelector(selector);
    if (!form) return;
    const id=form.dataset.isoLineProperties ?? form.dataset.isoNodeProperties;
    form.addEventListener('input',({target})=>{
      const iso=state.iso3d;
      if (!iso.editMode || !target.name) return;
      state.iso3d={...iso,designationDraft:{id,nodes:iso.doc.nodes,segments:iso.doc.segments,
        values:{...draftValues(iso,id),[target.name]:target.value}}};
    });
    form.addEventListener('submit',event=>{
      event.preventDefault();
      const iso=state.iso3d;
      if (!assertIsoEditMode(iso,'edit properties').ok) return;
      const result=apply(iso,form,event.submitter);
      if (!result.ok) {
        state.iso3d={...iso,errorBanner:result.error};
        rerender();
      } else if (!result.unchanged) commit(result.doc,'Updated '+result.targets.map(item=>item.id).join(', '));
    });
  };
  bind('[data-iso-line-properties]',(iso,form,submitter)=>{
    const values={lineNo:form.querySelector('[data-iso-line-no]').value};
    if (canEditIsoRating(seg)) values.rating=form.querySelector('[data-iso-line-rating]').value;
    return planIsoDesignations(iso.doc,{ids:[seg.id],values,cascade:Boolean(submitter?.hasAttribute('data-iso-line-cascade'))});
  });
  bind('[data-iso-node-properties]',(iso,form)=>planIsoNodeName(iso.doc,iso.doc.selectedNodeId,form.querySelector('[data-iso-node-name]').value));
}
