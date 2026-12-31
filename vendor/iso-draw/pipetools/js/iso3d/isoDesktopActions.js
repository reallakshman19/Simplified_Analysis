/** Desktop mouse/keyboard equivalents, hover telemetry & shared SVG canvas hit-testing. */

import { hitAtCanvasEvent } from './isoCanvasHit.js';
export { hitTestIsoCanvas } from './isoCanvasHit.js';
import { undoIsoDoc, redoIsoDoc } from '../../../src/iso3d/isoRouteModel.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { isoInlineHardwareLabel, resolveSegmentOverlayInfo } from '../../../src/iso3d/isoOverlayModes.js';
import { isoSupportPresentation } from '../../../src/iso3d/isoSupportPresentation.js';

function formatHoverReadout(iso, hit) {
  const res = iso.job?.status === 'DONE' && iso.job.result?.ok ? iso.job.result : null;
  if (hit.seg) {
    const s = hit.seg;
    const mode = iso.overlay?.colorMode ?? 'stress';
    if (['FLANGE','VALVE'].includes(s.type) && mode==='stress') {
      const a=iso.doc.nodes.find(n=>n.id===s.startNodeId), b=iso.doc.nodes.find(n=>n.id===s.endNodeId);
      const length=a&&b ? Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z) : null;
      return `${s.id} · ${s.type} · ${isoInlineHardwareLabel(s,length)}`;
    }
    if (mode !== 'stress') {
      const ov = resolveSegmentOverlayInfo(s, iso.doc, res, mode, null, iso.solverConfig);
      return [s.id,s.type,ov.readout].filter(Boolean).join(' · ');
    }
    const st = res?.elementStresses?.[s.id];
    if (Number.isFinite(st?.stressMPa)) return `${s.id} · ${st.stressMPa.toFixed(1)} MPa${st.ratio != null ? ` · ${st.peakRatioMemberId?'peak ':''}ratio ${st.ratio.toFixed(3)}` : ''}`;
    return s.diameter > 0 && s.thickness > 0 ? `${s.id} · ${s.type} ${s.diameter.toFixed(0)}×${s.thickness.toFixed(1)} mm` : `${s.id} · ${s.type} · Size unset`;
  }
  if (hit.node) {
    const n = hit.node;
    const support = isoSupportPresentation(n,iso.drawingUpAxis);
    if (iso.toolMode === 'DRAW' && iso.editMode) return `${n.id} · Extend route from here`;
    const d = res?.nodeDisplacements?.[n.id];
    const sup = support.kind !== 'FREE' ? ` · ${support.label}` : '';
    if (d) return `${n.id}${sup} · δ ${Math.hypot(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0).toFixed(2)} mm`;
    return sup ? `${n.id}${sup}` : `${n.id} · ${iso.editMode ? 'Drag to move · Double-click for support' : 'Select · Double-click to inspect'}`;
  }
  return null;
}

/** Attach hover telemetry, right-click Node/Segment shortcuts & mouse-wheel zoom on canvasHost. */
export function bindIsoDesktopActions(canvasHost, getCtx, handlers) {
  const setTip = (text, clientX, clientY) => {
    const tip = canvasHost.querySelector('[data-iso-hover-tip]');
    if (!tip) return;
    if (!text) { tip.hidden = true; return; }
    const rect = canvasHost.getBoundingClientRect();
    if (tip.textContent !== text) tip.textContent = text;
    tip.hidden = false;
    const x = clientX - rect.left, y = clientY - rect.top;
    const width = tip.offsetWidth, height = tip.offsetHeight;
    const left = x + width + 20 <= rect.width ? x + 12 : x - width - 12;
    const top = y - height - 10 >= 38 ? y - height - 10 : y + 12;
    tip.style.left = `${Math.max(8, Math.min(rect.width - width - 8, left))}px`;
    tip.style.top = `${Math.max(38, Math.min(rect.height - height - 8, top))}px`;
  };

  let hoverRaf = 0;
  let lastEv = null;
  canvasHost.addEventListener('mousemove', (e) => {
    if (e.buttons !== 0 || e.sourceCapabilities?.firesTouchEvents || e.target?.closest?.('.iso-canvas-hud')) { setTip(null); lastEv = null; return; }
    lastEv = { clientX: e.clientX, clientY: e.clientY };
    if (hoverRaf) return;
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
    hoverRaf = raf(() => {
      hoverRaf = 0;
      if (!lastEv) return;
      const h = hitAtCanvasEvent(canvasHost, getCtx, lastEv);
      if (!h) { setTip(null); return; }
      setTip(formatHoverReadout(h.ctx.iso, h.hit), lastEv.clientX, lastEv.clientY);
    });
  });
  canvasHost.addEventListener('mouseleave', () => { lastEv = null; setTip(null); });

  canvasHost.addEventListener('contextmenu', (e) => {
    if (e.target?.closest?.('.iso-canvas-hud')) return;
    if(canvasHost._isoRightDrag){e.preventDefault();canvasHost._isoRightDrag=false;return;}
    const hit = hitAtCanvasEvent(canvasHost, getCtx, e)?.hit;
    if (!hit) return;
    e.preventDefault();
    if (e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents) return;
    handlers.onContext(hit);
  });

  canvasHost.addEventListener('wheel', (e) => {
    if (e.target?.closest?.('.iso-hud-select, .iso-split-hud')) return;
    e.preventDefault();
    const { iso } = getCtx();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const zoom = Math.max(0.01, Math.min(2.5, iso.camera.zoom * factor));
    const ratio=zoom/iso.camera.zoom, rect=canvasHost.getBoundingClientRect();
    const x=e.clientX-rect.left-rect.width/2, y=e.clientY-rect.top-rect.height/2;
    handlers.onOrbitCamera({zoom,panX:x-(x-(iso.camera.panX||0))*ratio,panY:y-(y-(iso.camera.panY||0))*ratio});
  }, { passive: false });
}

/** Desktop keyboard shortcuts scoped safely when focus is inside canvasHost. */
export function bindIsoKeyboardShortcuts(canvasHost, getIso, onMutate, clearSelectionOrDrawer, onToggleEditMode, onDelete) {
  canvasHost.addEventListener('keydown', (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName) || e.target?.isContentEditable || e.defaultPrevented || e.isComposing || e.altKey) return;
    const iso = getIso();
    if (!iso) return;
    const mod = e.ctrlKey || e.metaKey;
    const reqEdit = (act) => { const g = assertIsoEditMode(iso, act); return g.ok || (onMutate(iso.doc, null), false); };
    if (!mod && !e.shiftKey && e.key.toLowerCase() === 'e' && onToggleEditMode) {
      e.preventDefault();
      onToggleEditMode();
    } else if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      if (reqEdit('undo')) onMutate(undoIsoDoc(iso.doc), null);
    } else if ((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z')) {
      e.preventDefault();
      if (reqEdit('redo')) onMutate(redoIsoDoc(iso.doc), null);
    } else if (!mod && !e.shiftKey && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      if (!e.repeat && iso.editMode) onDelete?.();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      clearSelectionOrDrawer();
    }
  });
}
