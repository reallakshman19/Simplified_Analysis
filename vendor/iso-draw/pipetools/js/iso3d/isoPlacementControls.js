import { isoNodeFittingContext } from '../../../src/iso3d/isoNodeFittingPlan.js';
import { isoElbowOwnerOptions } from '../../../src/iso3d/isoBulkTopology.js';
import { drawingDirection } from '../../../src/iso3d/isoDrawingAxes.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { createCameraBasis, fitCameraToPoints, projectIsoPoint } from '../../../src/iso3d/isoCamera.js';
import { computeNtsNodePositions } from '../../../src/iso3d/isoNtsLayout.js';
import { ISO_INLINE_COMPONENTS, isoStraightSpan } from '../../../src/iso3d/isoRouteEdits.js';
import { isoValveFace } from '../../../src/iso3d/isoValveFlangePlacement.js';
import { isoCatalogInlineLength } from '../../../src/iso3d/isoCatalogDimensions.js';
import { getRowSubtype } from '../pipespecFilters.js';
import { currentIsoPlacement, rememberIsoCatalogChoice } from './isoCatalogContext.js';
import { ensureIsoCatalogForSegment } from './isoCatalogLoader.js';
import { getIsoCanvasViewport, renderIsoCanvasSvg } from './isoCanvasRenderer.js';
import { evaluateIsoPlacement, teePlacementDefaults } from './isoPlacementPlan.js';
import { resolveIsoRouteAxis } from './isoRangeEditHelper.js';
import { openIsoDrawer } from './isoPresentation.js';
import { applyIsoCanvasAction, gestureDraftIsCurrent, selectIsoCanvasTarget } from './isoCanvasGestureActions.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const mm = n => Number(n.toFixed(3));
export function cameraForPlacedComponent(iso, doc, segmentId, canvas) {
  const seg = doc.segments.find(segment => segment.id === segmentId);
  if (!seg) return iso.camera;
  const nodes = iso.overlay.nts ? computeNtsNodePositions(doc) : doc.nodes;
  const xyz = node => [node.x, node.y, node.z];
  const view = getIsoCanvasViewport(canvas), camera = { ...iso.camera, basis:createCameraBasis(iso.camera) };
  const visible = nodes.filter(node => node.id === seg.startNodeId || node.id === seg.endNodeId).every(node => {
    const { x, y } = projectIsoPoint(xyz(node), camera, view);
    return x >= 18 && x <= view.width - 18 && y >= 38 && y <= view.height - 38;
  });
  return visible ? iso.camera : fitCameraToPoints(nodes.map(xyz), iso.camera, view);
}

function setDraft(state, draft, rerender) {
  state.iso3d = { ...state.iso3d, placementDraft: { ...draft, result: evaluateIsoPlacement(state.iso3d, draft) } };
  rerender();
}

export function beginIsoPlacement(state, target, rerender) {
  const iso = state.iso3d, doc = iso.doc;
  const access = assertIsoEditMode(iso, 'preview component placement');
  if (!access.ok) {
    state.iso3d = { ...iso, errorBanner: access.error };
    return rerender();
  }
  const draft = {
    snap: 'centre', fixedEnd: 'start', length: '', ...teePlacementDefaults(doc,target), ...target, nodes: doc.nodes, segments: doc.segments,
    selectedSegmentId: doc.selectedSegmentId, selectedNodeId: doc.selectedNodeId,
  };
  const next = { ...iso, gestureDraft:null, gestureContext:null, gestureReadout:null,
    dragPreview:null, errorBanner:null, hudMoreKey:null };
  state.iso3d = draft.type==='RIGID' ? { ...next,activeDrawer:null } : draft.compact ? next : openIsoDrawer(next,'spec');
  setDraft(state, draft, draft.compact && state.dbIndex ? ()=>void ensureIsoCatalogForSegment(state,draft.type,rerender) : rerender);
}

export function updateIsoPlacementDraft(state, patch, rerender) {
  const draft = currentIsoPlacement(state.iso3d);
  if (draft) setDraft(state, { ...draft, ...patch, recover:true }, rerender);
}

export function beginIsoComponentTool(state, seg, rerender, snap = 'centre') {
  const iso = state.iso3d, type = iso.drawType;
  if (ISO_INLINE_COMPONENTS.includes(type)) return beginIsoPlacement(state, { kind:'inline', type, segmentId:seg.id, snap }, rerender);
  const nodeId = iso.doc.selectedNodeId ?? seg?.endNodeId ?? iso.doc.activeNodeId;
  return beginIsoPlacement(state, { kind:'node', type, nodeId }, rerender);
}

export function beginIsoRouteComponent(state, options, rerender) {
  const type = options.type ?? state.iso3d.drawType;
  if (type === 'PIPE') return false;
  const face = type==='FLANGE' && isoValveFace(state.iso3d.doc,options.nodeId);
  const target = face ? {...options,type,kind:'valveFlange'} : {...options,type,kind:ISO_INLINE_COMPONENTS.includes(type)?'extend':'node'};
  beginIsoPlacement(state,target,rerender);
  return true;
}

export function dispatchIsoCanvasCommand(state, hit, action, view, rerender) {
  const iso = state.iso3d;
  if (action==='clear' && (gestureDraftIsCurrent(iso) || currentIsoPlacement(iso))) return;
  if (action !== 'place') {
    state.iso3d = applyIsoCanvasAction(iso,hit,action,view);
    return rerender();
  }
  if (!iso.editMode || !iso.drawToolArmed || iso.drawType==='PIPE' || !hit.node && !hit.seg) return;
  state.iso3d = selectIsoCanvasTarget(iso,hit);
  if (hit.seg) return beginIsoComponentTool(state,hit.seg,rerender);
  const axis = resolveIsoRouteAxis(iso,hit.node.id);
  return beginIsoRouteComponent(state,{ nodeId:hit.node.id,axis,type:iso.drawType },rerender);
}

export function pickIsoPlacementRow(state, seg, row, rerender) {
  const iso = state.iso3d, draft = currentIsoPlacement(iso);
  if (draft) {
    setDraft(state, { ...draft, row,recover:true }, rerender);
    return true;
  }
  const span = ISO_INLINE_COMPONENTS.includes(seg.type) ? isoStraightSpan(iso.doc, seg.id) : null;
  const length = span && isoCatalogInlineLength(row);
  if (!span || length && Math.abs(span.lengthMm - length) <= 0.0005) return false;
  const snap = seg.meta?.faceToFaceMm > 0 || length > span.lengthMm ? 'replace' : 'centre';
  beginIsoPlacement(state, { kind:'inline', type:seg.type, segmentId:seg.id, snap, row }, rerender);
  return true;
}

function placementMessage(result) {
  if (!result?.ok) return esc(result?.error);
  if (result.detail) return esc(result.detail);
  if (result.branchPipeId) return `Trim ${mm(result.runCutMm)} mm from each run pipe · ${mm(result.branchRemainderMm)} mm branch pipe beyond the tee.`;
  if (result.trimNodeId) return `Trim ${mm(result.lengthMm)} mm from ${esc(result.trimmedPipeId)} at ${esc(result.trimNodeId)} · ${mm(result.beforeMm+result.afterMm)} mm pipe remains.`;
  if (result.fittedNodeId) return `Attach at ${esc(result.fittedNodeId)} and preserve both header spans.`;
  if (!result.lengthMm) return 'Review the take-out at each marked port.';
  if (result.valveId) return `${mm(result.lengthMm)} mm flange at ${esc(result.valveId)}${result.pipeId ? ` · fitted into ${esc(result.pipeId)}` : ''}.`;
  if (result.shiftedNodes) return `${mm(result.lengthMm)} mm fitting · ${result.shiftedNodes} downstream node(s) move with the unfixed end.`;
  if (result.beforeMm != null) return `${mm(result.beforeMm)} mm pipe + ${mm(result.lengthMm)} mm fitting + ${mm(result.afterMm)} mm pipe.`;
  return `${mm(result.lengthMm)} mm fitting.`;
}
export function renderIsoPlacement(iso) {
  const draft = currentIsoPlacement(iso);
  if (!draft) return '';
  const span = draft.kind === 'inline' ? isoStraightSpan(iso.doc, draft.segmentId) : null;
  const choices = span && !draft.trimNodeId ? [['start', `Start · ${span.a.id}`], ['centre', 'Centre'], ['end', `End · ${span.b.id}`], ['replace', 'Resize & replace']]
    .filter(([id])=>!draft.cornerNodeId || id==='centre' || id===(span.a.id===draft.cornerNodeId?'end':'start')) : [];
  const branchNode=draft.branchAxis && iso.doc.nodes.find(n=>n.id===draft.nodeId);
  const branchAxes=branchNode ? isoNodeFittingContext(iso.doc,branchNode).branchAxes : [];
  const elbowOwners=draft.type==='ELBOW'&&draft.kind==='node'?isoElbowOwnerOptions(iso.doc,draft.nodeId):[];
  const reducerFromBubble=draft.type==='REDUCER' && draft.bubble;
  const custom=draft.type==='RIGID';
  const valveFace = draft.kind==='valveFlange', showLength = draft.kind!=='node' && !reducerFromBubble && !draft.row && (!valveFace || draft.manual);
  return `<section class="iso-placement" data-iso-placement aria-label="Component placement preview">
    <div class="iso-drawer-head"><strong>Place ${custom?'custom rigid':esc(draft.type)} · ${esc(draft.segmentId ?? draft.nodeId)}${span ? ` (${mm(span.lengthMm)} mm span)` : ''}</strong>
      <button type="button" class="iso-mini-btn" data-iso-placement-cancel>Cancel</button></div>
    ${custom ? '<div class="iso-placement-custom-fields"><label>Name <input type="text" maxlength="80" data-iso-custom-field="customName" value="'+esc(draft.customName)+'"></label>'+
      '<label>Dry mass (kg) <input type="number" min="0" step="any" inputmode="decimal" data-iso-custom-field="customMass" value="'+esc(draft.customMass)+'"></label></div>' : ''}
    ${branchAxes.length ? `<div class="iso-placement-custom-fields">
      <label>Branch direction <select data-iso-branch-axis>${branchAxes.map(axis=>`<option value="${axis}" ${axis===draft.branchAxis?'selected':''}>${drawingDirection(axis,iso.drawingUpAxis)}</option>`).join('')}</select></label>
      <label>Branch reach from joint (mm) <input type="number" inputmode="decimal" min="1" step="any" data-iso-branch-reach value="${esc(draft.branchLength)}"></label></div>` : ''}
    ${draft.trimNodeId ? `<small>Cut back ${esc(draft.segmentId)} from ${esc(draft.trimNodeId)}</small>` : ''}
    ${elbowOwners.length?`<label>Elbow Line No <select data-iso-elbow-owner><option value="">Choose Line No</option>${elbowOwners.map(({id,line})=>`<option value="${esc(id)}" ${id===draft.elbowOwner?'selected':''}>${esc(id)} · ${esc(line)}</option>`).join('')}</select></label>`:''}
    ${!custom && (draft.row ? `<span>${esc(getRowSubtype(draft.row) ?? draft.type)} · ${esc(draft.row.nps ?? draft.row.largeNps)}${draft.row.classRating ? ` · CL ${esc(draft.row.classRating)}` : ''}${draft.row.facing ? ` · ${esc(draft.row.facing)}` : ''}${draft.row.weightKg > 0 ? ` · ${mm(draft.row.weightKg)} kg` : ''}</span>${draft.kind !== 'node' && !reducerFromBubble ? '<button type="button" class="iso-mini-btn" data-iso-placement-manual>Use manual length</button>' : ''}` : '<button type="button" class="iso-mini-btn" data-iso-placement-spec>Choose from PipeSpec</button>')}
    ${valveFace && !draft.row && !draft.manual ? '<button type="button" class="iso-mini-btn" data-iso-placement-manual>Enter measured length</button>' : ''}
    ${showLength ? `<label>Fitting length (mm) <input type="number" inputmode="decimal" step="any" min="0.001" data-iso-placement-length value="${esc(draft.length)}"></label>` : ''}
    ${choices.length ? `<div class="iso-placement-choices" role="group" aria-label="Snap position">${choices.map(([id,label]) => `<button type="button" class="iso-mini-btn" data-iso-placement-snap="${id}" aria-pressed="${draft.snap === id}">${esc(label)}</button>`).join('')}</div>` : ''}
    ${span && draft.snap === 'replace' ? `<label>Fixed end <select data-iso-placement-fixed><option value="start">${esc(span.a.id)}</option><option value="end" ${draft.fixedEnd === 'end' ? 'selected' : ''}>${esc(span.b.id)}</option></select></label>` : ''}
    <span class="iso-placement-preview" data-iso-placement-message role="status">${placementMessage(draft.result)}</span>
    <button type="button" class="iso-apply-btn" data-iso-placement-apply ${draft.result?.ok ? '' : 'disabled'}>Apply placement</button>
  </section>`;
}

export function bindIsoPlacement(host, state, onMutate, rerender) {
  const panel = host.querySelector('[data-iso-placement]');
  if (!panel) return;
  const update = patch => updateIsoPlacementDraft(state,patch,rerender);
  panel.querySelectorAll('[data-iso-placement-snap]').forEach(button => button.onclick = () => update({ snap: button.dataset.isoPlacementSnap }));
  panel.querySelector('[data-iso-placement-spec]')?.addEventListener('click', () => {
    state.iso3d = openIsoDrawer(state.iso3d,'spec');
    rerender();
  });
  panel.querySelector('[data-iso-branch-axis]')?.addEventListener('change',event=>update({branchAxis:event.target.value}));
  panel.querySelector('[data-iso-elbow-owner]')?.addEventListener('change',event=>update({elbowOwner:event.target.value}));
  panel.querySelector('[data-iso-placement-fixed]')?.addEventListener('change', event => update({ fixedEnd: event.target.value }));
  panel.querySelector('[data-iso-placement-manual]')?.addEventListener('click', () => {
    const draft = currentIsoPlacement(state.iso3d);
    if (draft) update({ row:null, manual:true, length:draft.row ? isoCatalogInlineLength(draft.row) ?? draft.length : draft.length });
  });
  panel.addEventListener('input',event=>{
    const key=event.target.dataset.isoCustomField ?? (event.target.matches('[data-iso-placement-length]')?'length':
      event.target.matches('[data-iso-branch-reach]')?'branchLength':null);
    if (!key) return;
    const iso = state.iso3d, draft = currentIsoPlacement(iso);
    if (!draft) return;
    const next = { ...draft, [key]:event.target.value }, result = evaluateIsoPlacement(iso, next);
    state.iso3d = { ...iso, placementDraft: { ...next, result } };
    panel.querySelector('[data-iso-placement-message]').innerHTML = placementMessage(result);
    panel.querySelector('[data-iso-placement-apply]').disabled = !result.ok;
    const canvas = host.querySelector('#iso3d-canvas-host');
    canvas._isoProj = renderIsoCanvasSvg(canvas, state.iso3d);
  });
  panel.querySelector('[data-iso-placement-cancel]').onclick = () => {
    state.iso3d = { ...state.iso3d, placementDraft: null };
    rerender();
  };
  panel.querySelector('[data-iso-placement-apply]').onclick = () => commitIsoPlacement(host.querySelector('#iso3d-canvas-host'),state,onMutate,rerender);
}
export function commitIsoPlacement(canvas,state,onMutate,rerender) {
  const draft = currentIsoPlacement(state.iso3d);
  if (!draft) return rerender();
  const result = evaluateIsoPlacement(state.iso3d, draft);
  if (!result.ok) return setDraft(state, draft, rerender);
  const branch = result.doc.nodes.find(node => node.id === result.fittedNodeId)?.meta?.branchFitting?.branchSegmentId;
  const addedId = result.componentSegmentId ?? result.fittedSegmentId ?? result.fittedSegmentIds?.[0] ?? branch;
  const doc = addedId ? { ...result.doc, selectedSegmentId: addedId, selectedNodeId:null } : result.doc;
  const camera = cameraForPlacedComponent(state.iso3d, doc, addedId, canvas);
  const iso = { ...state.iso3d, camera, placementDraft: null, stepperMode: 'seg' };
  const subtype=draft.row && getRowSubtype(draft.row);
  state.iso3d = draft.row ? rememberIsoCatalogChoice(iso, draft.type, { subtype, placedSubtype:subtype, classRating:draft.row.classRating, pressureRating:draft.row.pressureRating }) : iso;
  const keepRouting=Boolean(draft.bubble && !result.pipeId && !result.doc.segments.find(seg=>seg.id===addedId)?.meta?.terminalKind &&
    ['extend','valveFlange'].includes(draft.kind));
  onMutate(doc, `Placed ${draft.type} at ${addedId ?? draft.nodeId}${result.lengthMm ? ` · ${mm(result.lengthMm)} mm` : ''}`, { addedComponent:true,keepRouting });
}
