import { getIsoCanvasViewport, renderIsoCanvasSvg } from './isoCanvasRenderer.js';
import { applyIsoCanvasAction } from './isoCanvasGestureActions.js';
const SCALE_MODES = ['auto', 5, 25, 50];
export let flexAnimId = null;
export function bindSolverOverlays(host,state,rerender){
  host.querySelectorAll('[data-iso-overlay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.isoOverlay;
      state.iso3d = { ...state.iso3d, overlay: { ...state.iso3d.overlay, [k]: !state.iso3d.overlay[k] } };
      rerender();
    });
  });
  host.querySelector('[data-iso-cycle-scale]')?.addEventListener('click', () => {
    const cur = state.iso3d.overlay.dispScaleMode ?? 'auto';
    const next = SCALE_MODES[(SCALE_MODES.indexOf(cur) + 1) % SCALE_MODES.length];
    state.iso3d = { ...state.iso3d, overlay: { ...state.iso3d.overlay, dispScaleMode: next } };
    rerender();
  });
  const paintPhase = (phase) => {
    state.iso3d = { ...state.iso3d, overlay: { ...state.iso3d.overlay, dispPhase: phase } };
    const pct = host.querySelector('[data-iso-flex-pct]');
    const sl = host.querySelector('[data-iso-flex-slider]');
    if (pct) pct.textContent = `${Math.round(phase * 100)}%`;
    if (sl) sl.value = String(Math.round(phase * 100));
    const ch = document.getElementById('iso3d-canvas-host');
    if (ch) ch._isoProj = renderIsoCanvasSvg(ch, state.iso3d);
  };
  host.querySelector('[data-iso-flex-slider]')?.addEventListener('input', (e) => {
    if (flexAnimId) { cancelAnimationFrame(flexAnimId); flexAnimId = null; }
    paintPhase(Number(e.target.value) / 100);
  });
  host.querySelector('[data-iso-animate-flex]')?.addEventListener('click', () => {
    if (flexAnimId) { cancelAnimationFrame(flexAnimId); flexAnimId = null; rerender(); return; }
    let t = 0;
    const step = () => {
      if (!document.querySelector('[data-iso-flex-slider]')) { flexAnimId = null; return; }
      t += 0.05;
      paintPhase(0.5 - 0.5 * Math.cos(t));
      flexAnimId = requestAnimationFrame(step);
    };
    flexAnimId = requestAnimationFrame(step);
  });
  host.querySelectorAll('[data-iso-pick-seg]').forEach(row => {
    const inspect = () => {
      const iso=state.iso3d, seg=iso.doc.segments.find(s=>s.id===row.dataset.isoPickSeg);
      if (!seg || iso.job?.status!=='DONE' || !iso.job.result?.ok) return;
      const canvas=host.querySelector('#iso3d-canvas-host');
      canvas?._isoCancelPointer?.();
      state.iso3d=applyIsoCanvasAction(iso,{kind:'result',seg,mode:'stress'},'result',getIsoCanvasViewport(canvas));
      rerender();
      [...host.querySelectorAll('[data-iso-pick-seg]')].find(item=>item.dataset.isoPickSeg===seg.id)?.focus({preventScroll:true});
    };
    row.addEventListener('click',inspect);
    row.addEventListener('keydown',event=>{
      if (!['Enter',' '].includes(event.key)) return;
      event.preventDefault();
      inspect();
    });
  });
}
