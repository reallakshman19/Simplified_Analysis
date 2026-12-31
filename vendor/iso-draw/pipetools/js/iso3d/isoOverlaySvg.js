/** Pure SVG-in-SVG engineering results overlay & 6-DOF Hermite curve layer for #iso3d-svg. */
import { projectIsoPoint } from '../../../src/iso3d/isoCamera.js';
import { resolveEffectiveDispScale } from '../../../src/iso3d/isoDeflectedShape.js';
import { isoSupportLoadKinds, isoSignedSupportVector } from './isoSupportLoadView.js';
import { renderDeflectedLayer } from './isoDeflectedOverlaySvg.js';
const escapeId = text => String(text).replace(/[&<>"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]));

export function isoDeflectionScaleLabel(overlay, maxDispMm, zoom, view) {
  const { baseScale, phase } = resolveEffectiveDispScale(overlay,maxDispMm,zoom,view);
  return `Deformed view ×${Number(baseScale.toFixed(1))}${phase===1?'':` · ${Math.round(phase*100)}%`}`;
}
export function renderIsoOverlayDefs() {
  return `<defs>
    <marker id="iso-drift-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#06b6d4"/>
    </marker>
    <marker id="iso-react-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
      <path d="M 0 1 L 9 5 L 0 9 z" fill="#10b981"/>
    </marker>
    <marker id="iso-anchor-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
      <path d="M 0 1 L 9 5 L 0 9 z" fill="#f59e0b"/>
    </marker>
  </defs>`;
}
function renderReactionLayer(nodeMap, nodeProj, cam, view, reactions, kind) {
  const entries = Object.entries(reactions ?? {}).map(([nid, r]) => ({
    nid, r:isoSignedSupportVector(r,kind.sign), n: nodeMap.get(nid), p: nodeProj.get(nid), mag: Math.hypot(r[0] ?? 0, r[1] ?? 0, r[2] ?? 0),
  })).filter((e) => e.n && e.p && e.mag >= 5);
  if (!entries.length) return '';
  const maxMag = Math.max(...entries.map((e) => e.mag), 1);

  return `<g class="iso-reaction-vectors">${entries.map(({ nid, n, p, r, mag }) => {
    const tipWorld = [n.x + (r[0] / mag) * 800, n.y + (r[1] / mag) * 800, n.z + (r[2] / mag) * 800];
    const tp = projectIsoPoint(tipWorld, cam, view);
    const dx = tp.x - p.x, dy = tp.y - p.y, len2d = Math.hypot(dx, dy) || 1;
    const ux = dx / len2d, uy = dy / len2d, arm = 18 + (mag / maxMag) * 16;
    const sx = p.x + ux * arm, sy = p.y + uy * arm;
    const isAnchor = String(n.restraint ?? '').toUpperCase().includes('ANCHOR') || String(n.restraint ?? '').toUpperCase().includes('PIN');
    const col = isAnchor ? '#f59e0b' : '#10b981';
    const force = mag >= 1000 ? `${(mag / 1000).toFixed(1)} kN` : `${Math.round(mag)} N`;
    return `<g data-iso-hit="nodeResult" data-iso-hit-id="${escapeId(nid)}" data-iso-result-mode="${kind.key==='load'?'supportLoad':'reaction'}">
      <title>${force} · ${kind.label}</title>
      <line x1="${p.x}" y1="${p.y}" x2="${sx}" y2="${sy}" stroke="${col}" stroke-width="2.2" ${kind.sign===1?'stroke-dasharray="3 2"':''} marker-end="url(${isAnchor ? '#iso-anchor-arrow' : '#iso-react-arrow'})"/>
      <line x1="${p.x}" y1="${p.y}" x2="${sx}" y2="${sy}" stroke="transparent" stroke-width="18" pointer-events="stroke"/>
      </g>`;
  }).join('')}</g>`;
}
/** Draw engineering vectors in the model space. Legends and result readouts live beside the canvas. */
export function renderIsoResultsOverlaySvgs(doc, nodeProj, cam, view, overlay, solveRes, renderNodes = doc.nodes) {
  if (!solveRes?.ok) return '';
  const nodeMap = new Map(renderNodes.map(n => [n.id,n]));
  const { effScale } = resolveEffectiveDispScale(overlay, solveRes.maxDispMm ?? 0, cam.zoom, view);
  const deflection = overlay.displaced ? renderDeflectedLayer(doc, nodeMap, nodeProj, cam, view, solveRes, effScale) : '';
  const reactions = overlay.reactions ? isoSupportLoadKinds(overlay).map(kind=>renderReactionLayer(nodeMap, nodeProj, cam, view, solveRes.nodeReactions,kind)).join('') : '';
  return `<svg class="iso-svg-world-overlay" viewBox="0 0 ${view.width} ${view.height}" width="${view.width}" height="${view.height}" pointer-events="none">${deflection}${reactions}</svg>`;
}
