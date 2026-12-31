/** Route entry, length controls and drawing preferences for the bottom HUD. */

import { fitCameraToPoints } from '../../../src/iso3d/isoCamera.js';
import { computeNtsNodePositions } from '../../../src/iso3d/isoNtsLayout.js';
import { extricateRouteFromNode } from '../../../src/iso3d/isoRouteModel.js';
import { beginIsoRouteComponent } from './isoPlacementControls.js';
import { parseTypedXYZ, extricateRouteToPoint } from '../../../src/iso3d/isoDraftingCoords.js';
import { getIsoCanvasViewport, renderIsoCanvasSvg } from './isoCanvasRenderer.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { finalizeRouteWithAutoFittings } from './state.js';
import { drawingDirection, drawingPlane, drawingPlaneOffsetSign, modelPointFromDrawing } from '../../../src/iso3d/isoDrawingAxes.js';
import { bindIsoRouteFittingChoices, renderIsoRouteFittingChoices } from './isoRouteFittingChoices.js';
import { ISO_AUTO_ELBOW_ICON, renderIsoBottomSelection } from './isoBottomActions.js';

export const AXIS_PILLS = ['AUTO', '+X', '-X', '+Y', '-Y', '+Z', '-Z'];
export const PLANE_PILLS = ['3D', 'XY', 'XZ', 'YZ'];
import { UNIT_MM, toRangeUnit, fromRangeUnit, isoBottomTarget, rangeBoundsMm, updateRangeInput, previewRangeInput, resolveIsoRouteAxis } from './isoRangeEditHelper.js';
export { UNIT_MM } from './isoRangeEditHelper.js';
const DETENT_MM = [400, 1000, 1500, 2000, 2500, 3000];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export { renderIsoStepperBarHtml } from './isoStepperBar.js';

export function renderIsoRouteDirection(iso) {
  const auto=resolveIsoRouteAxis({...iso,lockedAxis:'AUTO'},isoBottomTarget(iso).node?.id);
  const automatic='Auto ('+drawingDirection(auto,iso.drawingUpAxis)+')';
  return `<select data-iso-route-direction aria-label="Draw direction">${AXIS_PILLS.map(axis=>`<option value="${axis}" ${iso.lockedAxis===axis?'selected':''}>${axis==='AUTO'?automatic:drawingDirection(axis,iso.drawingUpAxis)}</option>`).join('')}</select>`;
}

export function renderIsoRangeBarHtml(iso) {
  if (!iso.editMode) return '';
  const target = isoBottomTarget(iso), selection = renderIsoBottomSelection(iso,target);
  if (selection !== null) return selection;
  const mm = fromRangeUnit(iso);
  const valid = Number.isFinite(mm) && mm > 1;
  const origin = `<strong class="iso-route-origin" data-iso-route-origin>From ${esc(target.node?.id ?? iso.doc.activeNodeId)}</strong>`;
  const isXyz = iso.inputMode === 'XYZ';
  const autoOn = iso.autoFittings !== false;
  const ratio = iso.elbowRatioD ?? 1.5;
  const auto = `<button type="button" class="iso-ax-btn iso-auto-elbow ${autoOn?'active':''}" data-iso-toggle-autofit aria-label="Automatic elbows and branch fittings" aria-pressed="${autoOn}" title="Auto-add ${ratio}D elbows at eligible turns and fittings at branches">${ISO_AUTO_ELBOW_ICON}<span>${autoOn?`Auto ${ratio}D`:'Miter'}</span></button>`;
  return `<div class="iso-range-inputs iso-hud-route-inputs">${origin}
    ${isXyz ? `<input type="text" class="iso-xyz-field" data-iso-xyz-input value="${esc(iso.xyzInput)}" placeholder="X, Y, Z (mm)" aria-label="Target XYZ mm"><button type="button" class="iso-apply-btn" data-iso-add-xyz>Route XYZ</button>` : `
      ${renderIsoRouteDirection(iso)}<div class="iso-hud-measure"><input type="number" step="any" min="1" inputmode="decimal" enterkeyhint="done" data-iso-range-len value="${esc(iso.rangeLengthInput)}" aria-label="Segment length"><select data-iso-range-unit aria-label="Length unit">${Object.keys(UNIT_MM).map(u=>`<option value="${u}" ${iso.rangeUnit===u?'selected':''}>${u}</option>`).join('')}</select></div>
      <button type="button" class="iso-apply-btn" data-iso-add-leg ${valid?'':'disabled'}>+ Add ${esc(target.tool)}</button>`}
    ${auto}</div>`;
}

function renderLengthAdjustments(iso) {
  const mm = fromRangeUnit(iso), bounds = rangeBoundsMm(mm), curMm = Number.isFinite(mm) ? mm : bounds.min;
  return `<div class="iso-slider-row">
    <input type="range" min="${bounds.min}" max="${bounds.max}" step="any" data-iso-len-slider value="${curMm}" aria-label="Leg length slider (mm)">
    <button type="button" class="iso-mini-btn" data-iso-step="-100">−100</button><button type="button" class="iso-mini-btn" data-iso-step="100">+100</button></div>
    <div class="iso-axis-pills" role="group" aria-label="Preset lengths">${DETENT_MM.map(mm=>`<button type="button" class="iso-ax-btn ${Math.round(curMm)===mm?'active':''}" data-iso-detent="${mm}">${mm/1000}m</button>`).join('')}</div>`;
}

export function renderIsoRouteSettings(iso) {
  const up = iso.drawingUpAxis, plane=iso.draftPlane ?? '3D', isXyz=iso.inputMode==='XYZ';
  return `<div class="iso-plane-row">
    <div class="iso-axis-pills" role="group" aria-label="Entry mode">
      <button type="button" class="iso-ax-btn ${!isXyz?'active':''}" data-iso-input-mode="AXIS" aria-pressed="${!isXyz}">Axis entry</button>
      <button type="button" class="iso-ax-btn ${isXyz?'active':''}" data-iso-input-mode="XYZ" aria-pressed="${isXyz}">XYZ entry</button>
      <button type="button" class="iso-ax-btn" data-iso-toggle-tool aria-pressed="${Boolean(iso.extendNodeId)}">${iso.extendNodeId?'Hide drag handle':'Show drag handle'}</button>
      ${iso.autoFittings!==false?`<button type="button" class="iso-mini-btn" data-iso-toggle-ratio>Radius ${iso.elbowRatioD ?? 1.5}D</button>`:''}</div>
    <div class="iso-axis-pills" role="group" aria-label="Working plane">
      ${PLANE_PILLS.map(pl=>`<button type="button" class="iso-ax-btn ${plane===pl?'active':''}" data-iso-plane="${pl}" aria-pressed="${plane===pl}">${drawingPlane(pl,up)}</button>`).join('')}
      ${plane!=='3D'?`<input type="number" step="50" inputmode="decimal" data-iso-plane-elev value="${esc((iso.draftElevationMm??0)*drawingPlaneOffsetSign(plane,up))}" aria-label="Plane offset mm">`:''}</div>
    </div>${isXyz?'':renderLengthAdjustments(iso)}${renderIsoRouteFittingChoices(iso)}`;
}

export function bindIsoThumbRange(host, state, onMutate, rerender) {
  bindIsoRouteFittingChoices(host,state,rerender);
  const viewSize = () => getIsoCanvasViewport(host.querySelector('#iso3d-canvas-host'));
  const bindChoice = (attr,key) => host.querySelectorAll(`[data-${attr}]`).forEach(button=>button.addEventListener('click',()=>{
    const next={ ...state.iso3d,[key]:button.getAttribute(`data-${attr}`) };
    state.iso3d={ ...next,dragPreview:previewRangeInput(next) };
    rerender();
  }));
  bindChoice('iso-input-mode','inputMode');
  bindChoice('iso-plane','draftPlane');
  host.querySelector('[data-iso-route-direction]')?.addEventListener('change',event=>{
    const next={ ...state.iso3d,lockedAxis:event.currentTarget.value };
    state.iso3d={ ...next,dragPreview:previewRangeInput(next) };
    rerender();
  });
  host.querySelector('[data-iso-plane-elev]')?.addEventListener('input',event=>{
    const raw=event.currentTarget.value.trim(), iso=state.iso3d;
    if (raw && Number.isFinite(Number(raw))) state.iso3d={ ...iso,draftElevationMm:Number(raw)*drawingPlaneOffsetSign(iso.draftPlane,iso.drawingUpAxis) };
  });
  host.querySelector('[data-iso-xyz-input]')?.addEventListener('input',event=>{state.iso3d={ ...state.iso3d,xyzInput:event.currentTarget.value };});
  host.querySelector('[data-iso-toggle-tool]')?.addEventListener('click', () => {
    const iso = state.iso3d;
    if (!iso.editMode) return;
    const id = iso.doc.selectedNodeId ?? iso.doc.activeNodeId;
    const hide=iso.extendNodeId===id;
    state.iso3d = { ...iso,gestureDraft:null,extendNodeId:hide?null:id,bubbleHandleHidden:hide,
      infoBanner:hide?'Route handles hidden':`Drag the yellow Pipe handle to extend from ${id}` };
    rerender();
  });
  host.querySelector('[data-iso-toggle-autofit]')?.addEventListener('click', () => {
    const next = state.iso3d.autoFittings === false;
    state.iso3d = { ...state.iso3d, autoFittings: next, infoBanner: next ? `Auto-Fittings ON (${state.iso3d.elbowRatioD ?? 1.5}D Elbows + Tee/Weldolet)` : 'Auto-Fittings OFF (straight miter corners)' };
    rerender();
  });
  host.querySelector('[data-iso-toggle-ratio]')?.addEventListener('click', () => {
    const next = (state.iso3d.elbowRatioD ?? 1.5) === 1.5 ? 1.0 : 1.5;
    state.iso3d = { ...state.iso3d, elbowRatioD: next, infoBanner: `Default auto-elbow radius set to ${next}D` };
    rerender();
  });

  const fitDocCam = (next) => fitCameraToPoints((state.iso3d.overlay.nts ? computeNtsNodePositions(next) : next.nodes).map((n) => [n.x, n.y, n.z]), state.iso3d.camera, viewSize());
  const setInput=(str, source)=>{
    state.iso3d=updateRangeInput(state.iso3d,str);
    const num=host.querySelector('[data-iso-range-len]'), slider=host.querySelector('[data-iso-len-slider]');
    const mm=fromRangeUnit(state.iso3d);
    if(num && source!=='number')num.value=str;
    if(slider && source!=='slider' && Number.isFinite(mm)){const b=rangeBoundsMm(mm);slider.min=b.min;slider.max=b.max;slider.value=mm;}
    const apply=host.querySelector('[data-iso-add-leg]');
    if (apply) apply.disabled=!(mm>1 && Number.isFinite(mm));
    const ch=host.querySelector('#iso3d-canvas-host');if(ch)ch._isoProj=renderIsoCanvasSvg(ch,state.iso3d);
  };
  host.querySelector('[data-iso-len-slider]')?.addEventListener('input',e=>setInput(toRangeUnit(Number(e.target.value),state.iso3d.rangeUnit),'slider'));
  host.querySelector('[data-iso-range-len]')?.addEventListener('input',e=>setInput(e.target.value,'number'));
  host.querySelector('[data-iso-range-unit]')?.addEventListener('change',e=>{
    const iso=state.iso3d,mm=fromRangeUnit(iso);state.iso3d=updateRangeInput({...iso,rangeUnit:e.target.value},Number.isFinite(mm)?toRangeUnit(mm,e.target.value):iso.rangeLengthInput);rerender();
  });
  host.querySelectorAll('[data-iso-step]').forEach(b=>b.addEventListener('click',()=>{const iso=state.iso3d;setInput(toRangeUnit(Math.max(2,(fromRangeUnit(iso)||0)+Number(b.dataset.isoStep)),iso.rangeUnit));rerender();}));
  host.querySelectorAll('[data-iso-detent]').forEach(b=>b.addEventListener('click',()=>{setInput(toRangeUnit(Number(b.dataset.isoDetent),state.iso3d.rangeUnit));rerender();}));
  const commitRoute = (build) => {
    const g = assertIsoEditMode(state.iso3d, 'add geometry');
    if (!g.ok) { state.iso3d = { ...state.iso3d, errorBanner: g.error }; rerender(); return; }
    try {
      const { doc: next, msg } = build();
      state.iso3d.camera = fitDocCam(next);
      state.iso3d.stepperMode = 'seg';
      onMutate(next, msg, { addedComponent:true, keepRouting:true });
    } catch (err) { state.iso3d = { ...state.iso3d, errorBanner: err.message }; rerender(); }
  };

  host.querySelector('[data-iso-add-leg]')?.addEventListener('click', () => {
    const rawStr = host.querySelector('[data-iso-range-len]')?.value?.trim() ?? state.iso3d.rangeLengthInput;
    const lenMm = (rawStr ? Number(rawStr) : NaN) * (UNIT_MM[state.iso3d.rangeUnit] ?? 1);
    const iso = state.iso3d, { node,tool } = isoBottomTarget(iso), originId = node?.id ?? iso.doc.activeNodeId;
    const axis = resolveIsoRouteAxis(iso,originId);
    if (beginIsoRouteComponent(state, { nodeId:originId, axis, length:lenMm, type:tool }, rerender)) return;
    commitRoute(() => finalizeRouteWithAutoFittings({ ...iso,drawType:tool },extricateRouteFromNode(iso.doc,{ fromNodeId:originId,axis,lengthMm:lenMm,type:tool }),originId,`Added ${drawingDirection(axis,iso.drawingUpAxis)} ${Math.round(lenMm)} mm ${tool}`));
  });
  host.querySelector('[data-iso-add-xyz]')?.addEventListener('click', () => {
    const drawingPoint = parseTypedXYZ(host.querySelector('[data-iso-xyz-input]')?.value ?? state.iso3d.xyzInput);
    if (!drawingPoint) { state.iso3d = { ...state.iso3d, errorBanner: 'Enter X, Y, Z coordinates (mm), e.g. 3000, 0, 2000.' }; rerender(); return; }
    const pt = modelPointFromDrawing(drawingPoint, state.iso3d.drawingUpAxis);
    const iso = state.iso3d, { node:origin,tool } = isoBottomTarget(iso), originId = origin?.id ?? iso.doc.activeNodeId;
    if (tool !== 'PIPE' && origin) {
      const delta = pt.map((v, i) => v - [origin.x, origin.y, origin.z][i]);
      const length = Math.hypot(...delta);
      if (length > 0.001) beginIsoRouteComponent(state, { nodeId:originId, direction:delta.map(v => v / length), length,type:tool }, rerender);
      return;
    }
    commitRoute(() => finalizeRouteWithAutoFittings({ ...iso,drawType:tool },extricateRouteToPoint(iso.doc,pt,{ fromNodeId:originId,type:tool,plane:iso.draftPlane,elevationMm:iso.draftElevationMm ?? 0 }),originId,`Routed ${tool} to [${drawingPoint.join(', ')}]`));
  });
  host.querySelectorAll('[data-iso-range-len], [data-iso-xyz-input]').forEach(input=>input.addEventListener('keydown',event=>{
    if (event.key!=='Enter') return;
    event.preventDefault();
    host.querySelector('[data-iso-add-leg], [data-iso-add-xyz]')?.click();
  }));
}
