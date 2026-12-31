/** Edit, Resize, 5-Leg Expansion Reroute, Node Move & Topology Diagnostics drawer for 3D Iso Draw. */
import { isoSavedAttr } from './isoSavedFields.js';

import { isRigidIsoSegment, previewOffsetReroute, commitOffsetReroute } from '../../../src/iso3d/isoGeometryActions.js';
import { planIsoNodeMove } from '../../../src/iso3d/isoGestureEdits.js';
import { drawingPointFromModel, modelPointFromDrawing } from '../../../src/iso3d/isoDrawingAxes.js';
import { validateIsoTopology, classifyTeeMainBranch } from '../../../src/iso3d/isoTopology.js';
import { bindIsoTopologyAudit,renderIsoTopologyAudit } from './isoTopologyAudit.js';
import { toggleBranchFittingKind } from '../../../src/iso3d/isoAutoFitting.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { hasDesktopHud } from './isoDesktopHud.js';
import { applyIsoCanvasAction } from './isoCanvasGestureActions.js';
import { selectedIsoSegment } from './isoSelection.js';
import { beginIsoPlacement } from './isoPlacementControls.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function segLengthMm(doc, seg) {
  if (!seg) return 0;
  const a = doc.nodes.find((n) => n.id === seg.startNodeId);
  const b = doc.nodes.find((n) => n.id === seg.endNodeId);
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) : 0;
}

export function renderIsoEditDrawerHtml(iso) {
  const doc = iso.doc;
  const seg = selectedIsoSegment(doc);
  const node = doc.nodes.find((n) => n.id === (doc.selectedNodeId ?? doc.activeNodeId)) ?? doc.nodes[0];
  const [drawX,drawY,drawZ] = node ? drawingPointFromModel([node.x,node.y,node.z],iso.drawingUpAxis) : [];
  const topo = validateIsoTopology(doc);
  const pipeLen = Math.round(segLengthMm(doc, seg) * 10) / 10;
  const canEditPipe = Boolean(seg && !isRigidIsoSegment(seg) && !seg.meta?.arc);
  const deg = node ? doc.segments.filter((s) => s.startNodeId === node.id || s.endNodeId === node.id).length : 0;
  const teeCls = deg === 3 ? classifyTeeMainBranch(doc, node.id) : null;
  const prev = seg && iso.reroutePreview?.segmentId === seg.id ? iso.reroutePreview : null;
  const defOff = prev?.offsetMm ?? 800;
  const defLead = prev?.leadMm ?? Math.max(100, Math.round(pipeLen * 0.2));
  const defTail = prev?.tailMm ?? Math.max(100, Math.round(pipeLen * 0.2));
  const editOn = iso.editMode === true;
  const desktop = hasDesktopHud();
  const dis = editOn ? '' : 'disabled';

  return `<div class="iso-sheet" data-iso-edit-drawer>
    <div class="iso-drawer-head">
      <div><strong>Geometry &amp; Topology</strong>
        <span class="iso-pill ${topo.ok && topo.summary.groupCount <= 1 ? 'is-ok' : 'is-err'}">${topo.summary.groupCount} run${topo.summary.groupCount === 1 ? '' : 's'} · ${topo.issues.length} note${topo.issues.length === 1 ? '' : 's'}</span>
      </div>
      <button type="button" class="iso-mini-btn" data-iso-close-drawer>✕</button>
    </div>
    ${!editOn ? `<div class="iso-warn-box"><span>🔒 View Mode: edit actions locked.</span> <button type="button" class="iso-mini-btn" data-iso-toggle-edit-mode>Enable Edit</button></div>` : ''}

    ${canEditPipe ? `<div class="iso-edit-sec">
      <div class="iso-edit-title">${esc(seg.id)} · ${pipeLen} mm</div>
      <button type="button" class="iso-mini-btn" data-iso-open-length ${dis}>Edit length in HUD</button>
    </div>

    ${desktop ? `<button type="button" class="iso-mini-btn" data-iso-open-jog ${dis}>Edit 5-leg jog in HUD</button>` : `
    <div class="iso-edit-sec">
      <div class="iso-edit-title">5-Leg Expansion Jog / Reroute</div>
      <div class="iso-form-grid">
        <label>Axis<select data-iso-jog-axis>${['Z', 'X', 'Y'].map((a) => `<option value="${a}" ${(prev?.axis ?? 'Z') === a ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <label>Offset (mm)<input type="number" step="50" data-iso-jog-off value="${defOff}"></label>
        <label>Lead (mm)<input type="number" step="50" min="1" data-iso-jog-lead value="${defLead}"></label>
        <label>Tail (mm)<input type="number" step="50" min="1" data-iso-jog-tail value="${defTail}"></label>
      </div>
      <div class="iso-head-actions">
        <button type="button" class="iso-mini-btn" data-iso-preview-jog ${dis}>Preview Jog</button>
        <button type="button" class="iso-apply-btn" data-iso-commit-jog ${dis}>Apply 5-Leg Jog</button>
      </div>
      ${prev?.ok ? `<div class="iso-pill is-ok">Preview: ${prev.originalLengthMm} → ${prev.newLengthMm} mm (4 elbows)</div>` : ''}
    </div>`}` : `<div class="iso-drawer-empty">Select a flexible PIPE span to resize or add a 5-leg expansion loop.</div>`}

    ${node ? `<div class="iso-edit-sec">
      <div class="iso-edit-title">Node ${esc(node.id)} · deg ${deg}${teeCls?.ok ? ' (Tee main+branch)' : ''}</div>
      ${desktop ? '' : `<div class="iso-form-grid">
        <label>X (mm)<input type="number" inputmode="decimal" step="any" data-iso-node-x value="${drawX}"${isoSavedAttr(drawX)}></label>
        <label>Y (mm)<input type="number" inputmode="decimal" step="any" data-iso-node-y value="${drawY}"${isoSavedAttr(drawY)}></label>
        <label>Z (mm)<input type="number" inputmode="decimal" step="any" data-iso-node-z value="${drawZ}"${isoSavedAttr(drawZ)}></label>
      </div>`}
      <div class="iso-head-actions">
        ${desktop ? `<button type="button" class="iso-mini-btn" data-iso-open-node ${dis}>Move node in HUD</button>`
          : `<button type="button" class="iso-mini-btn" data-iso-move-node ${dis}>Move Rigid</button>`}
        ${deg >= 1 && deg <= 3 ? `<button type="button" class="iso-mini-btn" data-iso-carve-fitting="${deg === 1 ? 'CAP' : deg === 2 ? 'ELBOW' : 'TEE'}" ${dis}>${deg === 1 ? 'Fit cap' : deg === 2 ? 'Fit elbow' : 'Fit tee'}</button>` : ''}
        ${deg === 1 ? `<button type="button" class="iso-mini-btn" data-iso-carve-fitting="FLANGE" ${dis}>Fit blind flange</button>` : ''}
        ${deg === 3 ? `<button type="button" class="iso-mini-btn" data-iso-carve-fitting="OLET" ${dis}>Fit olet</button>` : ''}
        ${deg === 3 ? `<button type="button" class="iso-mini-btn" data-iso-toggle-branch="${esc(node.id)}" ${dis}>Tee⇄Weldolet</button>` : ''}
      </div>
    </div>` : ''}

    ${doc.importWarnings?.length ? `<section class="iso-edit-sec">
      <strong>Sketch warnings</strong><ul>${doc.importWarnings.map(message=>`<li>${esc(message)}</li>`).join('')}</ul>
    </section>` : ''}
    ${renderIsoTopologyAudit(iso,topo)}
  </div>`;
}

export function bindIsoEditDrawer(host, state, onMutateDoc, rerender) {
  const root = host.querySelector('[data-iso-edit-drawer]');
  if (!root) return;
  const reqEdit = (label) => {
    const g = assertIsoEditMode(state.iso3d, label);
    if (!g.ok) { state.iso3d = { ...state.iso3d, errorBanner: g.error }; rerender(); return false; }
    return true;
  };
  const doc = state.iso3d.doc;
  const seg = selectedIsoSegment(doc);
  const node = doc.nodes.find((n) => n.id === (doc.selectedNodeId ?? doc.activeNodeId)) ?? doc.nodes[0];

  root.querySelector('[data-iso-open-length]')?.addEventListener('click', () => {
    const iso = state.iso3d, selected = selectedIsoSegment(iso.doc);
    if (!selected || !reqEdit('resize pipe')) return;
    state.iso3d = applyIsoCanvasAction(iso, {kind:'segment',seg:selected}, 'length');
    rerender();
  });

  for (const [kind,hit] of [['node',{kind:'node',node}],['jog',{kind:'segment',seg}]]) {
    root.querySelector(`[data-iso-open-${kind}]`)?.addEventListener('click', () => {
      if (!reqEdit(kind)) return;
      state.iso3d=applyIsoCanvasAction(state.iso3d,hit,kind);
      rerender();
    });
  }
  const buildPreview = () => previewOffsetReroute(state.iso3d.doc, {
    segmentId: seg?.id,
    axis: root.querySelector('[data-iso-jog-axis]')?.value,
    offsetMm: root.querySelector('[data-iso-jog-off]')?.value,
    leadMm: root.querySelector('[data-iso-jog-lead]')?.value,
    tailMm: root.querySelector('[data-iso-jog-tail]')?.value,
  });

  root.querySelector('[data-iso-preview-jog]')?.addEventListener('click', () => {
    if (!reqEdit('preview jog')) return;
    const prev = buildPreview();
    if (!prev.ok) { state.iso3d = { ...state.iso3d, reroutePreview: null, errorBanner: prev.error }; rerender(); return; }
    state.iso3d = { ...state.iso3d, reroutePreview: prev, errorBanner: null, infoBanner: `Jog preview ready (${prev.newLengthMm} mm)` };
    rerender();
  });

  root.querySelector('[data-iso-commit-jog]')?.addEventListener('click', () => {
    if (!reqEdit('apply 5-leg jog')) return;
    const prev = state.iso3d.reroutePreview?.segmentId === seg?.id ? state.iso3d.reroutePreview : buildPreview();
    const res = commitOffsetReroute(state.iso3d.doc, prev);
    if (!res.ok) { state.iso3d = { ...state.iso3d, errorBanner: res.error }; rerender(); return; }
    state.iso3d.reroutePreview = null;
    onMutateDoc(res.doc, `Applied 5-leg expansion jog (${res.createdSegmentIds.join(', ')})`);
  });

  root.querySelector('[data-iso-move-node]')?.addEventListener('click', () => {
    if (!reqEdit('move node')) return;
    const xyz = ['x','y','z'].map(axis=>root.querySelector(`[data-iso-node-${axis}]`)?.valueAsNumber);
    const res = planIsoNodeMove(state.iso3d.doc, node?.id, modelPointFromDrawing(xyz,state.iso3d.drawingUpAxis));
    if (!res.ok) { state.iso3d = { ...state.iso3d, errorBanner: res.error }; rerender(); return; }
    onMutateDoc(res.doc, `Moved ${node.id} rigidly (${res.movedCount} node(s))`);
  });

  bindIsoTopologyAudit(root,state,onMutateDoc,rerender);
  root.querySelector('[data-iso-toggle-branch]')?.addEventListener('click', () => {
    if (!reqEdit('toggle Tee/Weldolet')) return;
    const res = toggleBranchFittingKind(state.iso3d.doc, node?.id, state.iso3d.catalog?.pipeRows ?? []);
    if (!res.ok) { state.iso3d = { ...state.iso3d, errorBanner: res.reason }; rerender(); return; }
    onMutateDoc(res.doc, `${node.id}: switched branch fitting to ${res.branchKind}`);
  });

  root.querySelectorAll('[data-iso-carve-fitting]').forEach(button => button.addEventListener('click', () => {
    beginIsoPlacement(state, { kind:'node', type:button.dataset.isoCarveFitting, nodeId:node.id }, rerender);
  }));
}
