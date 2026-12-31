/** Compact canvas controls and inspector actions for 3D Iso Draw. */
import { ISO_VIEW_PRESETS, fitCameraToPoints } from '../../../src/iso3d/isoCamera.js';
import { resolveSelectionColor } from '../../../src/iso3d/isoEditGuard.js';
import { ISO_COLOR_MODES, normalizeIsoOverlayMode } from '../../../src/iso3d/isoOverlayModes.js';
import { getIsoCanvasViewport } from './isoCanvasRenderer.js';
import { ensureIsoCatalogForSegment } from './isoCatalogLoader.js';
import { scheduleIsoCanvasRedraw } from './isoCanvasHandlers.js';
import { closeIsoDrawer, hasIsoDesktopPanel, openIsoDrawer } from './isoPresentation.js';
import { drawingPlane } from '../../../src/iso3d/isoDrawingAxes.js';
import { toggleIsoEditing } from './isoCommandBar.js';
import { ISO_LABEL_CHOICES, isoLabelFields } from './isoLabelOptions.js';
export { bindIso3dStrip, renderIso3dStripHtml } from './isoCommandBar.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function renderIsoCanvasHudHtml(iso,tableOpen=false) {
  const mode = normalizeIsoOverlayMode(iso.overlay.colorMode);
  const labels = isoLabelFields(iso.overlay);
  const selCol = resolveSelectionColor(iso);
  const viewPreset = Object.entries(ISO_VIEW_PRESETS).find(([,p])=>p.yawDeg===iso.camera.yawDeg && p.pitchDeg===iso.camera.pitchDeg)?.[0];
  return `<div class="iso-view-controls" role="toolbar" aria-label="Drawing view">
    <div class="iso-zoom-controls" role="group" aria-label="Camera">
      <button type="button" class="iso-hud-btn" data-iso-zoom="out" aria-label="Zoom out">−</button>
      <button type="button" class="iso-hud-btn" data-iso-zoom="in" aria-label="Zoom in">+</button>
      <button type="button" class="iso-hud-btn" data-iso-action="fit">Fit</button>
      <select class="iso-hud-select iso-view-angle" data-iso-view aria-label="3D view angle" title="Camera angle">
        <option value="">Custom angle</option>
        ${Object.entries(ISO_VIEW_PRESETS).map(([key, p]) => `<option value="${key}" ${viewPreset===key?'selected':''}>${esc(p.label.replace(/(XY|XZ|YZ)$/, plane => drawingPlane(plane, iso.drawingUpAxis)))}</option>`).join('')}
      </select>
    </div>
    <div class="iso-display-controls" role="group" aria-label="Display">
      <select class="iso-hud-select" data-iso-color-mode aria-label="Color heatmap overlay">${ISO_COLOR_MODES.map(([k, lbl]) =>
        `<option value="${k}" ${mode === k ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}</select>
      <button type="button" class="iso-hud-btn ${iso.overlay.nts ? 'is-on' : ''}" data-iso-overlay-btn="nts" title="Not to scale" aria-label="Not to scale" aria-pressed="${Boolean(iso.overlay.nts)}">NTS</button>
      <details class="iso-label-menu" data-iso-label-menu>
        <summary class="iso-hud-btn ${labels.length?'is-on':''}">Labels</summary>
        <div class="iso-label-options" role="group" aria-label="Canvas labels">${ISO_LABEL_CHOICES.map(([id,label])=>
          `<label><input type="checkbox" data-iso-label-field="${id}" ${labels.includes(id)?'checked':''}>${esc(label)}</label>`).join('')}</div>
      </details>
      <input type="color" class="iso-selection-swatch" data-iso-sel-color value="${esc(selCol)}" aria-label="Selection highlight color" title="Selection highlight color">
    </div>
    <button type="button" class="iso-hud-btn" data-iso-table-toggle aria-controls="iso-model-table" aria-pressed="${tableOpen}">Table</button>
    <small class="iso-view-count">${esc(iso.doc.activeNodeId)} · ${iso.doc.segments.length} seg</small>
  </div>`;
}

export function renderIsoCanvasHud(slot,iso,tableOpen) {
  const previous=slot.querySelector('[data-iso-label-menu]');
  const open=Boolean(previous?.open);
  const focus=slot.ownerDocument.activeElement;
  const field=previous?.contains(focus)?focus.dataset.isoLabelField:null;
  slot.innerHTML=renderIsoCanvasHudHtml(iso,tableOpen);
  if(!open)return;
  const menu=slot.querySelector('[data-iso-label-menu]');
  menu.open=true;
  if(field)[...menu.querySelectorAll('[data-iso-label-field]')]
    .find(input=>input.dataset.isoLabelField===field)?.focus({preventScroll:true});
}

export function bindIsoStageControls(host, state, rerender, persistView) {
  const redrawCanvas = () => {
    const ch = host.querySelector('#iso3d-canvas-host');
    if (ch) scheduleIsoCanvasRedraw(ch, () => state.iso3d);
  };
  const viewSize = () => getIsoCanvasViewport(host.querySelector('#iso3d-canvas-host'));
  host.querySelector('[data-iso-action="fit"]')?.addEventListener('click', () => {
    const pts = (host.querySelector('#iso3d-canvas-host')?._isoRenderNodes ?? state.iso3d.doc.nodes).map((n) => [n.x, n.y, n.z]);
    state.iso3d = { ...state.iso3d, camera: fitCameraToPoints(pts, state.iso3d.camera, viewSize()) };
    redrawCanvas();
  });
  host.querySelectorAll('[data-iso-zoom]').forEach((b) => b.addEventListener('click', () => {
    const f = b.dataset.isoZoom === 'in' ? 1.2 : 0.82;
    state.iso3d = { ...state.iso3d, camera: { ...state.iso3d.camera, zoom: Math.max(0.01, Math.min(2.5, state.iso3d.camera.zoom * f)) } };
    redrawCanvas();
  }));
  host.querySelectorAll('[data-iso-overlay-btn]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.isoOverlayBtn;
    state.iso3d = { ...state.iso3d, overlay: { ...state.iso3d.overlay, [k]: !state.iso3d.overlay[k] } };
    rerender();
  }));
  host.querySelector('[data-iso-color-mode]')?.addEventListener('change', (e) => {
    state.iso3d = { ...state.iso3d, overlay: { ...state.iso3d.overlay, colorMode: normalizeIsoOverlayMode(e.target.value), heatmap: true } };
    rerender();
  });
  const labelMenu=host.querySelector('[data-iso-label-menu]');
  labelMenu?.querySelector('summary').addEventListener('click',event=>{
    event.preventDefault();
    labelMenu.open=!labelMenu.open;
  });
  labelMenu?.addEventListener('change',event=>{
    if(!event.target.dataset.isoLabelField)return;
    const labelFields=[...labelMenu.querySelectorAll('[data-iso-label-field]:checked')].map(input=>input.dataset.isoLabelField);
    state.iso3d={...state.iso3d,overlay:{...state.iso3d.overlay,labelFields}};
    labelMenu.querySelector('summary').classList.toggle('is-on',labelFields.length>0);
    redrawCanvas();
    persistView?.();
  });
  const workbench=host.querySelector('[data-iso3d-workbench]');
  if(workbench)workbench.onpointerdown=event=>{
    if(labelMenu?.open&&!labelMenu.contains(event.target))labelMenu.open=false;
  };
  labelMenu?.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||!labelMenu.open)return;
    event.stopPropagation();
    labelMenu.open=false;
    labelMenu.querySelector('summary').focus({preventScroll:true});
  });
  host.querySelector('[data-iso-sel-color]')?.addEventListener('input', (e) => {
    state.iso3d = { ...state.iso3d, selectionColor: e.target.value };
    redrawCanvas();
  });
  host.querySelector('[data-iso-view]')?.addEventListener('change', event => {
    const preset = ISO_VIEW_PRESETS[event.currentTarget.value];
    if (!preset) return;
    const pts = (host.querySelector('#iso3d-canvas-host')?._isoRenderNodes ?? state.iso3d.doc.nodes).map((n) => [n.x, n.y, n.z]);
    state.iso3d = { ...state.iso3d, camera: fitCameraToPoints(pts, { ...state.iso3d.camera, yawDeg: preset.yawDeg, pitchDeg: preset.pitchDeg }, viewSize()) };
    redrawCanvas();
  });
  host.querySelectorAll('[data-iso-open]').forEach((b) => { b.onclick = () => {
    const target = b.dataset.isoOpen;
    const iso=state.iso3d;
    const nextDrawer = !hasIsoDesktopPanel() && iso.activeDrawer === target ? null : target;
    state.iso3d = { ...(nextDrawer ? openIsoDrawer(iso, nextDrawer) : closeIsoDrawer(iso)), hudMoreKey:null,
      ...(iso.processPick && nextDrawer!=='process' ? {processPick:null,infoBanner:null} : {}) };
    if (nextDrawer === 'support') void ensureIsoCatalogForSegment(state, 'SUPPORT', rerender);
    rerender();
  }; });
  host.querySelectorAll('[data-iso-toggle-edit-mode]').forEach((b) => { b.onclick = () => {
    state.iso3d = toggleIsoEditing(state.iso3d);
    rerender();
  }; });
  host.querySelector('[data-iso-close-drawer]')?.addEventListener('click', () => {
    const iso=state.iso3d;
    state.iso3d = {...closeIsoDrawer(iso),...(iso.processPick ? {processPick:null,infoBanner:null} : {})};
    rerender();
  });
  host.querySelector('[data-iso-side-toggle]')?.addEventListener('click', () => {
    const iso=state.iso3d;
    state.iso3d = { ...iso, sidePanelHidden: host.querySelector('[data-iso3d-workbench]').dataset.isoDetails==='true' || !iso.sidePanelHidden, hudMoreKey:null,
      ...(iso.processPick ? {processPick:null,infoBanner:null} : {}) };
    rerender();
    host.querySelector('[data-iso-side-toggle]')?.focus({ preventScroll: true });
  });
}
