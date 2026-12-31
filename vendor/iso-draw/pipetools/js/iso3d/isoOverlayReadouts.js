import { buildIsoOverlayLegend, normalizeIsoOverlayMode } from '../../../src/iso3d/isoOverlayModes.js';
import { clearIsoCanvasAction } from './isoCanvasGestureActions.js';
import { isoPeakResult, resolveIsoPeakMarker } from './isoPeakMarker.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function renderIsoOverlayReadouts(iso) {
  if (!iso.doc.segments.length) return '';
  const mode = normalizeIsoOverlayMode(iso.overlay.colorMode);
  const res = iso.job?.status==='DONE' && iso.job.result?.ok ? iso.job.result : null;
  const engineeringMap = ['stress','disp'].includes(mode);
  if (mode==='stress' && !iso.overlay.heatmap && !iso.overlay.displaced) return '';
  const legend = buildIsoOverlayLegend(iso.doc,res,mode,'',iso.solverConfig);
  const swatches = res || !engineeringMap
    ? legend.items.map(({label,color})=>`<span><i style="--iso-key-color:${esc(color)}" aria-hidden="true"></i>${esc(label)}</span>`).join('')
    : '<span>Run Check for results</span>';
  const button = peak => peak ? `<button type="button" class="iso-mini-btn" data-iso-peak="${peak.mode}" data-iso-peak-id="${esc(peak.id)}" aria-pressed="${iso.peakFocus?.mode===peak.mode && iso.peakFocus.result===peak.result}">${peak.label} · ${esc(peak.id)}</button>` : '';
  const missing = ['temp','temp2','material'].includes(mode)&&legend.missing ? `<span>${legend.missing} unset</span>` : '';
  const stress = engineeringMap ? button(isoPeakResult(iso,'stress')) : '';
  const disp = engineeringMap ? button(isoPeakResult(iso,'disp')) : '';
  return `<div class="iso-map-readouts">
    <div class="iso-map-key" data-iso-legend="${esc(mode)}" aria-label="${esc(legend.title)} legend">${res?.caseId && engineeringMap?`<strong data-iso-overlay-case>${esc(res.caseId)}</strong>`:''}<strong>${esc(legend.title)}</strong>${swatches}${missing}</div>
    ${stress || disp ? `<div class="iso-map-peaks">${stress}${disp}</div>` : ''}
    ${disp ? '<small data-iso-deflection-scale></small>' : ''}
  </div>`;
}

export function bindIsoOverlayReadouts(host, state, rerender, canvas) {
  host.querySelectorAll('[data-iso-peak]').forEach(button=>{
    button.onclick = () => {
      const iso = state.iso3d, peak = isoPeakResult(iso,button.dataset.isoPeak);
      if (!peak || !canvas._isoProj) return;
      const { point } = resolveIsoPeakMarker(iso,peak,canvas._isoProj) ?? {};
      const {view} = canvas._isoProj;
      const cam = iso.camera;
      const camera = point ? {...cam,panX:(cam.panX??0)+view.width/2-point.x,panY:(cam.panY??0)+view.height/2-point.y} : cam;
      canvas._isoCancelPointer?.();
      state.iso3d = {...clearIsoCanvasAction(iso), camera, peakFocus:peak, gestureReadout:{
        id:peak.id, mode:peak.mode, readout:point?peak.label:`${peak.label} · Location unavailable`,
        action:'solver', label:'Results',
      }};
      rerender();
      host.querySelector(`[data-iso-peak="${peak.mode}"]`)?.focus({preventScroll:true});
    };
  });
}
