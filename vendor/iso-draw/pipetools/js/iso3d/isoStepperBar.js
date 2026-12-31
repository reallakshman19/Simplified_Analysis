/** Sticky 1-row Element / Node Stepper Bar for 3D Iso Draw (Seg/Node nav, Tee⇄Weldolet, quick drawers). */

import { toggleBranchFittingKind } from '../../../src/iso3d/isoAutoFitting.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { ensureIsoCatalogForSegment } from './isoCatalogLoader.js';
import { hasIsoDesktopPanel, ISO_COMPONENT_TYPES, openIsoDrawer, visibleIsoDrawer } from './isoPresentation.js';
import { applyIsoCanvasAction, selectIsoCanvasTarget } from './isoCanvasGestureActions.js';
import { chooseIsoDrawTool } from './isoBottomActions.js';
import { selectedIsoSegment } from './isoSelection.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function stepPosition(iso) {
  const { doc } = iso;
  const isNode = doc.selectedNodeId ? true : doc.selectedSegmentId ? false : iso.stepperMode === 'node';
  const items = isNode ? doc.nodes : doc.segments;
  const id = isNode ? (doc.selectedNodeId ?? doc.activeNodeId) : (doc.selectedSegmentId ?? items.at(-1)?.id);
  return { isNode, items, index: Math.max(0, items.findIndex(item => item.id === id)) };
}

function endNodeForStep(iso, position) {
  const item = position.items[position.index];
  if (!item || position.index !== position.items.length - 1) return null;
  if (position.isNode) return item.id;
  const terminal = id => iso.doc.segments.filter(seg => seg.startNodeId === id || seg.endNodeId === id).length === 1;
  return !terminal(item.endNodeId) && terminal(item.startNodeId) ? item.startNodeId : item.endNodeId;
}

/** Render compact 1-row Segment / Node Stepper Bar with Branch, Tee⇄WOL, Spec, Proc & +Sup buttons. */
export function renderIsoStepperBarHtml(iso) {
  const segs = iso.doc.segments, nodes = iso.doc.nodes;
  if (!segs.length) return '';
  const position = stepPosition(iso);
  const mode = position.isNode ? 'node' : 'seg';
  const endNode = endNodeForStep(iso, position);
  const canAdd = Boolean(endNode && iso.editMode);
  const pickerOpen = canAdd && iso.endpointPicker === endNode;
  const drawer = visibleIsoDrawer(iso);
  const curNode = nodes.find((n) => n.id === (iso.doc.selectedNodeId ?? iso.doc.activeNodeId)) ?? nodes[0];
  const deg = curNode ? segs.filter((s) => s.startNodeId === curNode.id || s.endNodeId === curNode.id).length : 0;
  const curSeg = position.isNode ? null : position.items[position.index];
  const od = curSeg?.diameter ? `${Math.round(curSeg.diameter)}` : '?';
  const sch = curSeg?.meta?.schedule ? ` Sch${curSeg.meta.schedule}` : '';
  const segLabel = curSeg ? `${curSeg.id} · ${curSeg.type} ${od}${sch}` : 'No Seg';
  const supTag = curNode?.restraint && curNode.restraint !== 'FREE' ? ` · ${curNode.restraint}` : '';
  const jTag = curNode?.meta?.fittingKind === 'OLET' ? ' WOL' : deg >= 3 ? ' TEE' : '';
  const nodeLabel = curNode ? `${curNode.id}${jTag}${supTag}` : 'N1';

  return `<div class="iso-stepper-bar" data-iso-stepper-bar>
    <div class="iso-stepper-nav">
      <button type="button" class="iso-mini-btn" data-iso-step-mode title="Switch Segment / Node stepper">${mode === 'node' ? 'Node' : 'Seg'}</button>
      <button type="button" class="iso-mini-btn" data-iso-step-dir="-1" aria-label="Previous item" ${position.index === 0 ? 'disabled' : ''}>◀</button>
      <span class="iso-stepper-pill">${esc(mode === 'node' ? nodeLabel : segLabel)}</span>
      ${canAdd ? `<button type="button" class="iso-mini-btn iso-end-toggle" data-iso-end-open aria-expanded="${pickerOpen}" ${pickerOpen?'aria-controls="iso-end-tools"':''}>Add at ${esc(endNode)}</button>`
        : `<button type="button" class="iso-mini-btn" data-iso-step-dir="1" aria-label="Next item" ${endNode ? 'disabled' : ''}>▶</button>`}
    </div>
    <div class="iso-stepper-actions">
      ${mode === 'node' && curNode ? `<button type="button" class="iso-mini-btn ${iso.doc.activeNodeId === curNode.id ? 'is-on' : ''}" data-iso-branch-node="${esc(curNode.id)}">${iso.doc.activeNodeId === curNode.id ? 'Active*' : 'Branch Here'}</button>${deg === 3 ? `<button type="button" class="iso-mini-btn" data-iso-toggle-branch="${esc(curNode.id)}" ${iso.editMode === true ? '' : 'disabled'} title="Switch between Welding Tee and Weldolet">Tee⇄WOL</button>` : ''}`
        : curSeg ? `<button type="button" class="iso-mini-btn" data-iso-branch-node="${esc(curSeg.endNodeId)}" title="Continue or branch from ${esc(curSeg.endNodeId)}">↳ ${esc(curSeg.endNodeId)}</button>
        <button type="button" class="iso-mini-btn ${drawer === 'spec' ? 'is-on' : ''}" data-iso-quick-open="spec">Spec</button>
        <button type="button" class="iso-mini-btn ${drawer === 'process' ? 'is-on' : ''}" data-iso-quick-open="process">Process</button>` : ''}
      <button type="button" class="iso-mini-btn ${drawer === 'support' ? 'is-on' : ''}" data-iso-quick-open="support">Support</button>
    </div>
  </div>${pickerOpen ? `<div class="iso-end-tools" id="iso-end-tools" role="group" aria-label="Add at ${esc(endNode)}">
    <strong>Continue from ${esc(endNode)}</strong>
    ${[...ISO_COMPONENT_TYPES, ['SUPPORT', 'Support']].map(([type, label]) => `<button type="button" class="iso-mini-btn" data-iso-end-type="${type}">${label}</button>`).join('')}
  </div>` : ''}`;
}

export function bindIsoStepperBar(host, state, onMutateDoc, rerender) {
  const browse = (iso,hit) => ({ ...selectIsoCanvasTarget({...iso,toolMode:'PICK',drawToolArmed:false},hit),
    hudMoreKey:`${iso.editMode?'selection':'view'}:${hit.node?.id ?? hit.seg.id}` });
  host.querySelector('[data-iso-step-mode]')?.addEventListener('click', () => {
    const iso = state.iso3d, { doc } = iso, { isNode } = stepPosition(iso);
    const id = doc.selectedNodeId ?? doc.activeNodeId;
    const seg = isNode ? doc.segments.find(s=>s.endNodeId===id) ?? doc.segments.find(s=>s.startNodeId===id) ?? doc.segments.at(-1) : null;
    const node = isNode ? null : doc.nodes.find(n=>n.id===doc.activeNodeId);
    if (seg || node) state.iso3d = browse(iso,seg ? {kind:'segment',seg} : {kind:'node',node});
    rerender();
  });
  host.querySelectorAll('[data-iso-step-dir]').forEach((b) => b.addEventListener('click', () => {
    const dir = Number(b.dataset.isoStepDir), iso = state.iso3d;
    const { isNode, items, index } = stepPosition(iso);
    const next = items[index + dir];
    if (!next) return;
    if (isNode) {
      state.iso3d = browse(iso,{kind:'node',node:next});
    } else {
      state.iso3d = browse(iso,{kind:'segment',seg:next});
      if (visibleIsoDrawer(iso) === 'spec') void ensureIsoCatalogForSegment(state, next.type, rerender);
    }
    rerender();
  }));
  host.querySelector('[data-iso-end-open]')?.addEventListener('click', () => {
    const iso = state.iso3d, nodeId = endNodeForStep(iso, stepPosition(iso));
    if (!iso.editMode || !nodeId) return;
    state.iso3d = { ...iso, endpointPicker: iso.endpointPicker === nodeId ? null : nodeId };
    rerender();
  });
  host.querySelectorAll('[data-iso-end-type]').forEach(button => button.addEventListener('click', () => {
    const iso = state.iso3d, nodeId = endNodeForStep(iso, stepPosition(iso));
    if (!iso.editMode || !nodeId || iso.endpointPicker !== nodeId) return;
    const type = button.dataset.isoEndType;
    const next = { ...iso, endpointPicker: null, supportProposal: null,
      doc: { ...iso.doc, activeNodeId: nodeId, selectedNodeId: nodeId, selectedSegmentId: null } };
    state.iso3d = type === 'SUPPORT' ? applyIsoCanvasAction(iso,{kind:'node',node:iso.doc.nodes.find(n=>n.id===nodeId)},'addSupport') :
      chooseIsoDrawTool({...next,inputMode:'AXIS'},type,nodeId);
    if (type === 'SUPPORT') void ensureIsoCatalogForSegment(state, 'SUPPORT', rerender);
    rerender();
  }));
  host.querySelectorAll('[data-iso-branch-node]').forEach((b) => b.addEventListener('click', () => {
    const iso=state.iso3d;
    const nid = b.dataset.isoBranchNode;
    const node = iso.doc.nodes.find(n=>n.id===nid);
    if (!node) return;
    state.iso3d = iso.editMode ? applyIsoCanvasAction(iso,{kind:'node',node},'extend') : selectIsoCanvasTarget(iso,{kind:'node',node});
    rerender();
  }));
  host.querySelectorAll('[data-iso-toggle-branch]').forEach((b) => b.addEventListener('click', () => {
    const g = assertIsoEditMode(state.iso3d, 'toggle Tee/Weldolet');
    if (!g.ok) { state.iso3d = { ...state.iso3d, errorBanner: g.error }; rerender(); return; }
    const nid = b.dataset.isoToggleBranch;
    const res = toggleBranchFittingKind(state.iso3d.doc, nid, state.iso3d.catalog?.pipeRows ?? []);
    if (!res.ok) { state.iso3d = { ...state.iso3d, errorBanner: res.reason }; rerender(); return; }
    onMutateDoc(res.doc, `${nid}: switched junction to ${res.branchKind}`);
  }));
  host.querySelectorAll('[data-iso-quick-open]').forEach((b) => b.addEventListener('click', () => {
    const target = b.dataset.isoQuickOpen;
    const curSeg = selectedIsoSegment(state.iso3d.doc);
    const iso = state.iso3d;
    state.iso3d = openIsoDrawer(hasIsoDesktopPanel() ? iso : { ...iso, hudMoreKey:null }, target);
    if (target === 'spec') void ensureIsoCatalogForSegment(state, curSeg?.type ?? state.iso3d.drawType, rerender);
    rerender();
  }));
}
