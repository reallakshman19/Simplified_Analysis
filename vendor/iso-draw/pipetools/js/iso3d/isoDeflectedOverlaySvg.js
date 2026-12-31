import { isoArcDisplacedPoints } from '../../../src/iso3d/isoArcGeometry.js';
import { projectIsoPoint } from '../../../src/iso3d/isoCamera.js';
import { sampleHermiteSegmentPoints } from '../../../src/iso3d/isoDeflectedShape.js';
import { isoInlineMarkSvg } from './isoInlineMarks.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function renderDeflectedLayer(doc, nodeMap, nodeProj, cam, view, solveRes, effScale) {
  const disp = solveRes.nodeDisplacements ?? {};
  const rots = solveRes.nodeRotations ?? {};
  const curves = doc.segments.map((s) => {
    const n1 = nodeMap.get(s.startNodeId), n2 = nodeMap.get(s.endNodeId);
    if (!n1 || !n2) return '';
    const rigid = s.type === 'VALVE' || s.type === 'FLANGE' || s.meta?.rigid === true;
    const pts3d = s.meta?.arc ? isoArcDisplacedPoints(s,n1,solveRes,effScale) : sampleHermiteSegmentPoints(
      [n1.x, n1.y, n1.z],
      [n2.x, n2.y, n2.z],
      disp[n1.id] ?? [0, 0, 0],
      disp[n2.id] ?? [0, 0, 0],
      rigid ? [0, 0, 0] : (rots[n1.id] ?? [0, 0, 0]),
      rigid ? [0, 0, 0] : (rots[n2.id] ?? [0, 0, 0]),
      effScale,
      rigid ? 1 : 8,
    );
    if(!pts3d?.length)return '';
    if (s.type==='VALVE' || s.type==='FLANGE' && s.meta?.terminalKind!=='CAP') {
      const a = projectIsoPoint(pts3d[0],cam,view), b = projectIsoPoint(pts3d.at(-1),cam,view);
      return `<g data-iso-hit="result" data-iso-hit-id="${esc(s.id)}" data-iso-result-mode="disp" pointer-events="all">${isoInlineMarkSvg(s,a,b,4,'#06b6d4',undefined,'#06b6d4')}</g>`;
    }
    const dStr = pts3d.map((pt, i) => {
      const p = projectIsoPoint(pt, cam, view);
      return `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    }).join(' ');
    return `<path d="${dStr}" fill="none" stroke="transparent" stroke-width="12" pointer-events="stroke" data-iso-hit="result" data-iso-hit-id="${esc(s.id)}" data-iso-result-mode="disp"/>
      <path d="${dStr}" fill="none" stroke="var(--canvas-bg)" stroke-opacity="0.58" stroke-width="4.5" stroke-linecap="round"/>
      <path class="iso-hermite-curve" d="${dStr}" fill="none" stroke="#06b6d4" stroke-width="2.4" stroke-dasharray="6 3" stroke-linecap="round"/>`;
  }).join('');
  const drifts = doc.nodes.map((n) => {
    const u = disp[n.id];
    const p0 = nodeProj.get(n.id);
    if (!u || !p0) return '';
    const p1 = projectIsoPoint([n.x + u[0] * effScale, n.y + u[1] * effScale, n.z + u[2] * effScale], cam, view);
    if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 3) return '';
    return `<line x1="${p0.x.toFixed(1)}" y1="${p0.y.toFixed(1)}" x2="${p1.x.toFixed(1)}" y2="${p1.y.toFixed(1)}" stroke="#06b6d4" stroke-width="1.4" stroke-dasharray="2.5 2" marker-end="url(#iso-drift-arrow)"/>
      <circle cx="${p1.x.toFixed(1)}" cy="${p1.y.toFixed(1)}" r="3.6" fill="var(--canvas-bg)" stroke="#06b6d4" stroke-width="1.8"/>`;
  }).join('');
  return `<g class="iso-displaced">${curves}${drifts}</g>`;
}
