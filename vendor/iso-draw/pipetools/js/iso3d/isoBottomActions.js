import { isRigidIsoSegment } from '../../../src/iso3d/isoGeometryActions.js';
import { isoStraightSpan } from '../../../src/iso3d/isoRouteEdits.js';
import { isoValveFace } from '../../../src/iso3d/isoValveFlangePlacement.js';
import { clearIsoCanvasAction, isoCanvasSelection, isoGestureCommands, selectIsoCanvasTarget } from './isoCanvasGestureActions.js';
import { previewRangeInput } from './isoRangeEditHelper.js';
import { currentIsoPlacement } from './isoCatalogContext.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dimension = value => Number.isFinite(value) && value > 0 ? String(Math.round(value*1000)/1000) : '';
const isFitting = seg => seg && (isRigidIsoSegment(seg) || seg.meta?.arc);

export function chooseIsoDrawTool(iso,tool,nodeId) {
  const { seg:segment } = isoCanvasSelection(iso);
  const useOutlet = tool==='PIPE' || tool==='FLANGE' && segment?.type==='VALVE';
  const id = nodeId ?? ((useOutlet || isFitting(segment)) && segment &&
    (!useOutlet && [segment.startNodeId,segment.endNodeId].includes(iso.doc.activeNodeId) ? iso.doc.activeNodeId : segment.endNodeId));
  const node = id && iso.doc.nodes.find(n=>n.id===id);
  const next = node ? selectIsoCanvasTarget(iso,{kind:'node',node}) : clearIsoCanvasAction(iso);
  const route = tool === 'PIPE';
  const armed = { ...next, toolMode:route ? 'DRAW' : 'FITTING', drawType:tool, drawToolArmed:true, errorBanner:null, infoBanner:null,
    extendNodeId:route ? node?.id ?? iso.doc.activeNodeId : null };
  return route ? { ...armed, dragPreview:previewRangeInput(armed) } : armed;
}

// Inline hardware owns a component editor. The pipe console owns the active route station.
export function renderIsoBottomSelection(iso,{segment,tool,node}) {
  if (currentIsoPlacement(iso)) return '';
  const face = !segment && tool==='FLANGE' && isoValveFace(iso.doc,node?.id);
  if (face) return `<div class="iso-range-inputs" data-iso-bottom-context="valve-flange"><strong>Valve ${esc(face.valve.id)} · ${esc(node.id)}</strong>
    <button type="button" class="iso-apply-btn" data-iso-add-leg>Add flange at ${esc(node.id)}</button></div>`;
  if (!segment && tool!=='PIPE' && node) return `<div class="iso-range-inputs" data-iso-bottom-context="placement"><strong>From ${esc(node.id)}</strong>
    <button type="button" class="iso-apply-btn" data-iso-bottom-place>Place ${esc(tool)}</button></div>`;
  if (!segment) return null;
  if (!isFitting(segment)) {
    if (tool==='PIPE') return null;
    return `<div class="iso-range-inputs" data-iso-bottom-context="placement"><strong>${esc(segment.id)} · Pipe</strong>
      <button type="button" class="iso-apply-btn" data-iso-bottom-place>Place ${esc(tool)}</button></div>`;
  }
  const hit = {kind:'segment',seg:segment,t:.5};
  const title = isoGestureCommands(iso,hit).find(([key])=>key==='spec')?.[1];
  return `<div class="iso-range-inputs">
    ${renderIsoComponentIdentity(iso,segment)}
    <button type="button" class="iso-apply-btn" data-iso-canvas-command="spec">${title}</button></div>`;
}

export function renderIsoComponentIdentity(iso, segment) {
  const hardware = ['VALVE','FLANGE','REDUCER','RIGID'].includes(segment.type);
  const length = hardware && dimension(isoStraightSpan(iso.doc,segment.id)?.lengthMm);
  const mass = hardware && dimension(segment.meta?.massKg ?? segment.meta?.weightKg);
  return `<div class="iso-hud-identity" data-iso-bottom-context="component"><strong>${esc(segment.id)} · ${esc(segment.meta?.customRigidName || segment.type)}</strong>
    ${length ? `<small>${length} mm · ${mass || segment.meta?.massKg===0?`${mass || 0} kg`:'Weight unset'}</small>` : ''}</div>`;
}

export const ISO_AUTO_ELBOW_ICON = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 18h7a8 8 0 0 0 8-8V3M3 13h7a3 3 0 0 0 3-3V3M3 13v5m10-15h5"/></svg>';
