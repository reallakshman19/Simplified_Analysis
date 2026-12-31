import { isoArcPoint } from '../../../src/iso3d/isoArcGeometry.js';
import { projectIsoPoint } from '../../../src/iso3d/isoCamera.js';
import { resolveEffectiveDispScale } from '../../../src/iso3d/isoDeflectedShape.js';

const escape = value => String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

export function isoPeakResult(iso,mode) {
  const result = iso.job?.status==='DONE' && iso.job.result?.ok ? iso.job.result : null;
  if (!result || !['stress','disp'].includes(mode)) return null;
  const showStress = iso.overlay.colorMode==='stress' && iso.overlay.heatmap;
  const showDisp = ['stress','disp'].includes(iso.overlay.colorMode) && iso.overlay.displaced;
  if (mode==='stress' ? !showStress : !showDisp) return null;
  const id = mode==='stress' ? result.governingSegmentId : result.maxDispNodeId;
  const value = mode==='stress' ? result.maxStressMPa : result.maxDispMm;
  if (!id || !Number.isFinite(value)) return null;
  const label = mode==='stress' ? `Peak stress ${value.toFixed(1)} MPa` : `Peak displacement ${value.toFixed(2)} mm`;
  return { id, mode, label, result };
}

export function resolveIsoPeakMarker(iso,peak,{view,segProj,renderNodes}) {
  if (!peak) return null;
  if (peak.mode==='stress') {
    const span = segProj.find(seg=>seg.id===peak.id);
    if (!span) return null;
    return {
      point:span.line?.[Math.floor(span.line.length/2)] ?? {x:(span.a.x+span.b.x)/2,y:(span.a.y+span.b.y)/2},
      outline:span.line ?? [span.a,span.b],
    };
  }
  const u = peak.result.nodeDisplacements?.[peak.id];
  if (!Array.isArray(u) || u.length<3 || !u.slice(0,3).every(Number.isFinite)) return null;
  const node = renderNodes.find(item=>item.id===peak.id);
  let world = node && [node.x,node.y,node.z];
  if (!world) {
    for (const [id,stations] of Object.entries(peak.result.arcStations ?? {})) {
      const station = stations.find(item=>item.nodeId===peak.id);
      if (!station) continue;
      const seg = iso.doc.segments.find(item=>item.id===id);
      const start = renderNodes.find(item=>item.id===seg?.startNodeId);
      world = start && isoArcPoint(seg,start,station.t);
      break;
    }
  }
  if (!world) return null;
  const {effScale} = resolveEffectiveDispScale(iso.overlay,peak.result.maxDispMm,iso.camera.zoom,view);
  return {point:projectIsoPoint(world.map((value,i)=>value+u[i]*effScale),iso.camera,view)};
}

export function renderIsoPeakMarker(iso,projection) {
  const focus = iso.peakFocus;
  const peak = focus && isoPeakResult(iso,focus.mode);
  if (!peak || peak.result!==focus.result || peak.id!==focus.id) return '';
  const marker = resolveIsoPeakMarker(iso,peak,projection);
  if (!marker) return '';
  const {point:{x,y},outline} = marker;
  const color = peak.mode==='stress' ? '#ffad5a' : '#67e8f9';
  const path = outline ? outline.map((p,i)=>`${i?'L':'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ') : '';
  return `<g data-iso-peak-marker="${peak.mode}" data-iso-peak-id="${escape(peak.id)}" role="img" aria-label="${escape(peak.label+' · '+peak.id)}" pointer-events="none">
    <title>${escape(peak.label+' · '+peak.id)}</title>
    ${outline?`<path d="${path}" fill="none" stroke="${color}" stroke-width="15" opacity="0.45"/>`:''}
    <g transform="translate(${x.toFixed(2)} ${y.toFixed(2)})">
      <circle r="11" fill="none" stroke="var(--canvas-bg)" stroke-width="6"/>
      <circle r="11" fill="none" stroke="${color}" stroke-width="2.5"/>
      <path d="M-16 0h8m16 0h8M0-16v8m0 16v8" fill="none" stroke="${color}" stroke-width="2.5"/>
      <circle r="2.5" fill="${color}"/>
    </g>
  </g>`;
}
