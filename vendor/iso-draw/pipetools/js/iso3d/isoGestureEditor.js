import { commitIsoRouteCommand, renderIsoRouteCommand } from './isoRouteCommandHud.js';
import { isoSavedAttr } from './isoSavedFields.js';
import { drawingPointFromModel } from '../../../src/iso3d/isoDrawingAxes.js';
import { isoGestureGeometryPlan } from './isoGestureGeometryPlan.js';
import { isEccentricIsoReducer } from '../../../src/iso3d/isoGestureEdits.js';
import { classifyTeeMainBranch } from '../../../src/iso3d/isoTopology.js';
import { isoCatalogInlineLength } from '../../../src/iso3d/isoCatalogDimensions.js';
import { applyIsoCanvasAction, gestureDraftIsCurrent } from './isoCanvasGestureActions.js';
import { bindIsoSupportGesture, renderIsoSupportGesture } from './isoGestureSupport.js';
import { rememberIsoCatalogChoice } from './isoCatalogContext.js';
import { getRowSubtype } from '../pipespecFilters.js';
import { beginIsoPlacement } from './isoPlacementControls.js';
import { bindIsoLengthInputs, isoResizeDescription, readIsoLengthDraft, renderIsoPipeLength } from './isoLengthEditor.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const round = value => Math.round(value*1000)/1000;
const supportKinds = ['editSupport','addSupport','removeSupport'];
const titles = { node:'Move node', jog:'5-leg jog', length:'Edit length', hardware:'Installed dimensions', catalog:'Change component', elbow:'Elbow geometry', branch:'Branch geometry',
  editSupport:'Edit restraint', addSupport:'Add restraint', removeSupport:'Remove restraint', remove:'Delete from route' };

export function openIsoCatalogGesture(state, seg, row, rerender) {
  const iso = state.iso3d;
  if (!iso.editMode || !seg || !['VALVE','FLANGE','REDUCER'].includes(seg.type) || seg.meta?.terminalKind) return false;
  const next = applyIsoCanvasAction(iso,{ kind:'segment',seg },'catalog');
  const length = isoCatalogInlineLength(row);
  next.gestureDraft = { ...next.gestureDraft, row, catalogLength:length, length:length > 0 ? String(length) : next.gestureDraft.length };
  state.iso3d = next;
  rerender();
  return true;
}

function geometrySummary(d, plan) {
  if (d.kind==='length') return isoResizeDescription(d,plan);
  if (!plan?.ok) return plan?.error ?? 'Select a valid target.';
  if (d.kind==='node') return plan.unchanged ? 'No changes' : `${plan.movedCount} node(s) move`;
  if (d.kind==='jog') return `${round(plan.originalLengthMm)} → ${round(plan.newLengthMm)} mm · 4 bends`;
  if (d.kind==='elbow') return `${round(plan.old)} → ${round(plan.radius)} mm radius · ${plan.shiftedNodes ?? 0} tangent ports move`;
  if (d.kind==='branch') return `${plan.shiftedNodes} branch node(s) move · run stays fixed`;
  if (d.kind==='remove') {
    if (d.target==='node') return `Remove isolated node ${d.id}.`;
    if (d.replace) return `Keep ports ${plan.span.seg.startNodeId} and ${plan.span.seg.endNodeId} and use straight pipe.`;
    const open = plan.doc.segments.filter(s=>plan.openEnds.includes(s.startNodeId)||plan.openEnds.includes(s.endNodeId)).map(s=>s.id);
    return `Remove ${plan.removed.join(', ')} · ${open.length ? `Open ports ${plan.openEnds.join(', ')} on ${open.join(', ')}` : 'No adjacent elements'}`;
  }
  return `${round(plan.span.lengthMm)} → ${round(Number(d.length))} mm · ${plan.shiftedNodes ?? 0} node(s) move${d.flatSide?` · Flat ${d.flatSide}`:''}${plan.unchanged?' · No changes':''}`;
}

export function renderIsoGestureEditor(iso, moreButton) {
  const d=iso.gestureDraft;
  const plan = isoGestureGeometryPlan(iso), span = plan?.span;
  const support = supportKinds.includes(d.kind), catalog = d.kind==='catalog';
  const node=d.kind==='node'?iso.doc.nodes.find(n=>n.id===d.id):null;
  const xyz=node?drawingPointFromModel([node.x,node.y,node.z],iso.drawingUpAxis):[];
  const stored={x:xyz[0],y:xyz[1],z:xyz[2],radius:span?.seg.meta?.bendRadiusMm,length:span?.lengthMm,
    mass:span?.seg.meta?.massKg??span?.seg.meta?.weightKg};
  const numeric = (label, key, value) => `<label>${label}<input type="number" inputmode="decimal" enterkeyhint="done" step="any" data-iso-gesture-field="${key}" value="${esc(value)}"${isoSavedAttr(stored[key])}></label>`;
  const fixed = span && `<label>Keep end fixed<select data-iso-gesture-field="fixedEnd"><option value="start">${esc(span.seg.startNodeId)}</option><option value="end" ${d.fixedEnd==='end'?'selected':''}>${esc(span.seg.endNodeId)}</option></select></label>`;
  const summary = `<output data-iso-gesture-summary aria-live="polite">${esc(geometrySummary(d,plan))}</output>`;
  const apply = `<button type="submit" class="iso-apply-btn" data-iso-gesture-apply ${!plan?.ok || plan.unchanged?'disabled':''}>${d.kind==='remove'?'Apply route change':'Apply'}</button>`;
  const controls = `<div class="iso-hud-actions"><button type="button" class="iso-mini-btn" data-iso-gesture-close>Cancel</button>${moreButton}</div>`;
  return `<form class="iso-sheet iso-gesture-editor" novalidate data-iso-gesture-editor="${d.kind}" ${support ? `data-iso-support-sheet="${esc(d.id)}"` : ''}>
    <div class="iso-drawer-head"><strong>${d.inspection?'Fitting properties':titles[d.kind]} · ${esc(d.id)}</strong>${controls}</div>
    ${support ? renderIsoSupportGesture(iso,d,esc) : `<div class="iso-form-grid">
      ${renderIsoRouteCommand(iso,d,numeric)}
      ${d.kind==='elbow' ? numeric('Bend radius (mm)','radius',d.radius) : ''}
      ${d.kind==='branch' ? renderBranchFields(iso,d) : ''}
      ${d.kind==='length' ? renderIsoPipeLength(d,span?.lengthMm,esc) : ''}
      ${d.kind==='hardware' ? numeric('Length (mm)','length',d.length) : ''}
      ${d.kind==='hardware' ? numeric('Weight (kg)','mass',d.mass) : ''}
      ${d.kind==='hardware' && isEccentricIsoReducer(span?.seg) ? `<label>Reducer symbol flat side<select data-iso-gesture-field="flatSide"><option value="bottom">Bottom</option><option value="top" ${(d.flatSide??span.seg.meta.eccentricFlatSide)==='top'?'selected':''}>Top</option></select></label>` : ''}
      ${['length','hardware','catalog'].includes(d.kind) ? fixed || '' : ''}</div>
      ${d.kind==='hardware' && span ? `<small>Catalogue basis · ${span.seg.meta?.catalogFaceToFaceMm ?? (span.seg.meta?.installedLengthSource==='manual' ? 'unset' : span.seg.meta?.faceToFaceMm ?? 'unset')} mm · ${span.seg.meta?.catalogMassKg ?? (span.seg.meta?.massSource==='manual' ? 'unset' : span.seg.meta?.massKg ?? 'unset')} kg. Saved changes become manual overrides.</small>` : ''}
      ${d.kind==='elbow' && span ? `<small>Sweep ${round(span.seg.meta.arc.sweepRad*180/Math.PI)}° · follows connected pipe directions.</small>` : ''}
      ${catalog ? `<small>${esc(getRowSubtype(d.row))} · ${esc(d.row.nps)} · ${d.catalogLength > 0 ? `${d.catalogLength} mm catalogue length` : 'Length stays at the installed dimension'}</small>` : ''}
      ${d.kind==='remove' && ['VALVE','FLANGE','REDUCER'].includes(span?.seg.type) && !span.seg.meta?.terminalKind ? `<label class="iso-gap-link"><input type="checkbox" data-iso-gesture-field="replace" ${d.replace?'checked':''}>Replace with pipe</label>` : ''}
      <div class="iso-hud-editor-footer">${summary}${apply}</div>`}
    ${d.kind==='length' ? `<label class="iso-gap-link" data-iso-length-relocation ${plan?.canRelocate || d.relocateSupports?'':'hidden'}>
      <input type="checkbox" data-iso-gesture-field="relocateSupports" ${d.relocateSupports?'checked':''}>
      Move attached restraints with the pipe</label>
      <details data-iso-hud-extra data-iso-moving-nodes ${plan?.movingIds?.length?'':'hidden'}><summary>Nodes that move</summary><small>${esc(plan?.movingIds?.join(', '))}</small></details>` : ''}
    <output data-iso-gesture-error aria-live="polite"></output>
  </form>`;
}

function renderBranchFields(iso,d) {
  const route = classifyTeeMainBranch(iso.doc,d.id);
  if (!route.ok) return '';
  const s = route.branch, node = iso.doc.nodes.find(n=>n.id===d.id);
  const branchLabel = s.meta?.nps ?? (s.diameter > 0 ? `${round(s.diameter)} mm OD` : 'Size unset');
  const shape = node.meta?.fittingKind==='OLET'||node.meta?.branchFitting?.kind==='WELDOLET' ? 'OLET' : 'TEE';
  const canFit = route.main.every(s=>s.type==='PIPE') && s.type==='PIPE';
  return `<small>${shape} · branch ${esc(s.id)} · ${esc(branchLabel)} · ${esc(route.branchDir.map(round).join(', '))}</small>
    ${canFit ? `<button type="button" class="iso-mini-btn" data-iso-gesture-catalog-branch="${shape}">Choose ${shape.toLowerCase()} from PipeSpec</button>` : ''}
    <label>Rotate branch about run<select data-iso-gesture-field="rotation">${[['0','Current'],['90','90°'],['-90','−90°'],['180','180°']].map(([value,label])=>`<option value="${value}" ${d.rotation===value?'selected':''}>${label}</option>`).join('')}</select></label>`;
}

export function bindIsoGestureEditor(slot, state, commit, rerender, redraw) {
  const form = slot.querySelector('[data-iso-gesture-editor]');
  if (!form) return;
  form.querySelector('[data-iso-gesture-catalog-branch]')?.addEventListener('click',event=>{
    const draft = state.iso3d.gestureDraft;
    state.iso3d = { ...state.iso3d,gestureDraft:null };
    beginIsoPlacement(state,{ kind:'node', nodeId:draft.id, type:event.currentTarget.dataset.isoGestureCatalogBranch },rerender);
  });
  if (supportKinds.includes(form.dataset.isoGestureEditor)) return bindIsoSupportGesture(form,state,commit,rerender,redraw);
  const movingNodes = form.querySelector('[data-iso-moving-nodes]');
  const update = d => {
    if (!gestureDraftIsCurrent(state.iso3d)) return;
    state.iso3d = { ...state.iso3d,gestureDraft:{...d,recover:true}, ...(d.kind==='length' ? {resizeFixedEnd:d.fixedEnd} : {}) };
    const plan = isoGestureGeometryPlan(state.iso3d);
    form.querySelector('[data-iso-gesture-summary]').textContent = geometrySummary(d,plan);
    form.querySelector('[data-iso-gesture-apply]').disabled = !plan?.ok || plan.unchanged;
    form.querySelector('[data-iso-gesture-apply]').textContent = d.kind==='remove' ? d.replace?'Replace with pipe':'Apply route change' : 'Apply';
    const moved = movingNodes;
    if (moved) {
      moved.hidden = !plan?.movingIds?.length;
      moved.querySelector('small').textContent = plan?.movingIds?.join(', ') ?? '';
    }
    const relocation = form.querySelector('[data-iso-length-relocation]');
    if (relocation) {
      relocation.hidden = !plan?.canRelocate && !d.relocateSupports;
      relocation.querySelector('input').checked = Boolean(d.relocateSupports);
    }
    redraw();
  };
  const fieldChange = ({ target }) => {
    const d = state.iso3d.gestureDraft, key = target.dataset.isoGestureField;
    if (!d || !key) return;
    update(d.kind==='length' && key==='length' ? readIsoLengthDraft(d,target.value)
      : { ...d, [key]:target.type==='checkbox' ? target.checked : target.value,
        ...(key==='fixedEnd' && d.fixedEnd!==target.value ? {relocateSupports:false} : {}) });
  };
  if (form.dataset.isoGestureEditor==='length') {
    bindIsoLengthInputs(form,()=>state.iso3d.gestureDraft,update,isoGestureGeometryPlan(state.iso3d)?.span?.lengthMm);
  }
  form.addEventListener('input',fieldChange);
  form.addEventListener('change',fieldChange);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const iso = state.iso3d, d = iso.gestureDraft, result = isoGestureGeometryPlan(iso);
    if (!result?.ok || result.unchanged) return;
    const committed=commitIsoRouteCommand(iso,d,result);
    if (!committed.ok) { form.querySelector('[data-iso-gesture-error]').textContent=committed.error; return; }
    if (d.row) state.iso3d = rememberIsoCatalogChoice(iso,result.span.seg.type,{ subtype:getRowSubtype(d.row), placedSubtype:getRowSubtype(d.row), classRating:d.row.classRating, pressureRating:d.row.pressureRating });
    commit(committed.doc, d.kind==='length' ? `Resized ${d.id} to ${result.newLen} mm`
      : `${titles[d.kind]} · ${d.id}`);
  });
}
