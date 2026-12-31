/** Pure SVG CAD symbol generators for 3D Isometric components, 3-way junctions & supports. */

import { isoInlineMarkSvg } from './isoInlineMarks.js';
export { supportGlyphSvg, renderIsoNodeSupportGlyph } from './isoSupportMarks.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normLen = (a) => Math.hypot(a[0], a[1], a[2]);
const f = (n) => n.toFixed(1);
const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ink = 'var(--iso-symbol-ink, #f1f5f9)';

function weldMark(point, tangent, radius) {
  const n = Math.hypot(tangent.x, tangent.y);
  if (n < 0.001) return '';
  const x = -tangent.y * radius / n, y = tangent.x * radius / n;
  return `<path d="M${f(point.x - x)} ${f(point.y - y)}L${f(point.x + x)} ${f(point.y + y)}" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/>`;
}

function sampleArcScreenPts(seg, n1, n2, projectPt, steps = 8) {
  const arc = seg.meta?.arc;
  if (!arc || !n1 || !n2) return null;
  const nLen = normLen(arc.normal);
  if (!(nLen > 1e-8) || !Number.isFinite(arc.sweepRad)) return null;
  const n = scale(arc.normal, 1 / nLen);
  const u = sub([n1.x, n1.y, n1.z], arc.centerMm);
  const v = cross(n, u);
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const th = (arc.sweepRad * i) / steps;
    pts.push(projectPt(add(arc.centerMm, add(scale(u, Math.cos(th)), scale(v, Math.sin(th))))));
  }
  return pts;
}

/** Draw pipe centerline or true curved 3D Elbow arc + crisp CAD inline component symbols. */
export function segmentBodyAndGlyphSvg(seg, a, b, w, color, { isSelected, selectionColor = '#facc15', hasSpecs, isNts, rn1, rn2, projectPt }) {
  const selCol = /^#[0-9a-fA-F]{6}$/.test(String(selectionColor ?? '')) ? selectionColor : '#facc15';
  const t = String(seg.type ?? 'PIPE').toUpperCase();
  if (t==='RIGID' || t==='VALVE' || t==='FLANGE' && seg.meta?.terminalKind!=='CAP') {
    return isoInlineMarkSvg(seg,a,b,w,color,undefined,isSelected ? selCol : color);
  }
  const dash = hasSpecs ? '' : 'stroke-dasharray="7 4"';
  if (t === 'ELBOW' && seg.meta?.arc && rn1 && rn2) {
    const arcPts = sampleArcScreenPts(seg, rn1, rn2, projectPt, 8);
    if (arcPts?.length >= 2) {
      let d, first = arcPts[1], last = arcPts.at(-2);
      if (!isNts) {
        d = arcPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${f(p.x)},${f(p.y)}`).join(' ');
      } else {
        const ra = arcPts[0], rb = arcPts.at(-1), rm = arcPts[Math.floor(arcPts.length / 2)];
        const qx = (a.x + b.x) / 2 + (rm.x - (ra.x + rb.x) / 2) * 1.4;
        const qy = (a.y + b.y) / 2 + (rm.y - (ra.y + rb.y) / 2) * 1.4;
        first = last = { x:qx, y:qy };
        d = `M${f(a.x)},${f(a.y)} Q${f(qx)},${f(qy)} ${f(b.x)},${f(b.y)}`;
      }
      return `${isSelected ? `<path d="${d}" fill="none" stroke="${selCol}" stroke-width="${f(w + 5)}" stroke-opacity="0.88" stroke-linecap="round"/>` : ''}
        <path class="iso-elbow-arc" d="${d}" fill="none" stroke="${color}" stroke-width="${f(w)}" stroke-linecap="round" stroke-linejoin="round" ${dash}/>
        ${weldMark(a, { x:first.x-a.x, y:first.y-a.y }, w/2+2)}${weldMark(b, { x:b.x-last.x, y:b.y-last.y }, w/2+2)}`;
    }
  }

  const bodySvg = `${isSelected ? `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${selCol}" stroke-width="${f(w + 5)}" stroke-opacity="0.88" stroke-linecap="round"/>` : ''}
    <line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${color}" stroke-width="${f(w)}" ${dash} stroke-linecap="round"/>`;

  let projectedUp;
  if (t==='REDUCER' && rn1 && projectPt) {
    const p = projectPt([rn1.x,rn1.y,rn1.z]), up = projectPt([rn1.x,rn1.y,rn1.z+1]);
    projectedUp = [up.x-p.x,up.y-p.y];
  }
  return bodySvg + isoInlineMarkSvg(seg, a, b, w, color,projectedUp);
}

/** Render Welding Tee crotch/weld dots or Weldolet reinforcing saddle at 3-way junctions. */
export function junctionSymbolSvg(node, pt, incSegs, nodeProj, showLabels) {
  const fk = String(node.meta?.fittingKind ?? '').toUpperCase();
  const branchKind = String(node.meta?.branchFitting?.kind ?? '').toUpperCase();
  const isOlet = fk === 'OLET' || branchKind === 'WELDOLET';
  const isTee = fk === 'TEE' || fk === 'WELDING_TEE' || branchKind === 'WELDING_TEE' || (incSegs.length === 3 && !isOlet);
  if (!isTee && !isOlet) return '';

  const dirs = incSegs.map((s) => {
    const o = nodeProj.get(s.startNodeId === node.id ? s.endNodeId : s.startNodeId);
    const L = o ? Math.hypot(o.x - pt.x, o.y - pt.y) : 0;
    return L > 1 ? { seg: s, ux: (o.x - pt.x) / L, uy: (o.y - pt.y) / L } : null;
  }).filter(Boolean);
  if (dirs.length < 2) return '';
  const pairs = dirs.length === 3 ? [[0,1],[0,2],[1,2]].map(([i,j]) => ({ i,j, dot: dirs[i].ux * dirs[j].ux + dirs[i].uy * dirs[j].uy })).sort((a,b) => a.dot - b.dot) : [];
  const remaining = pairs.length ? dirs.find((_, i) => i !== pairs[0].i && i !== pairs[0].j) : dirs.at(-1);
  const br = dirs.find((d) => d.seg.id === node.meta?.branchFitting?.branchSegmentId) ?? remaining;
  const run = dirs.find((d) => d.seg.id !== br.seg.id) ?? dirs[0];
  const col = ink;
  const d = 13;

  if (isOlet) {
    const p1x = pt.x - run.ux * 9, p1y = pt.y - run.uy * 9, p2x = pt.x + run.ux * 9, p2y = pt.y + run.uy * 9;
    const b1x = pt.x + br.ux * 9 - run.ux * 4.5, b1y = pt.y + br.uy * 9 - run.uy * 4.5;
    const b2x = pt.x + br.ux * 9 + run.ux * 4.5, b2y = pt.y + br.uy * 9 + run.uy * 4.5;
    return `<g class="iso-cad-olet" data-iso-hit="junction" data-iso-hit-id="${esc(node.id)}">
      <polygon points="${f(p1x)},${f(p1y)} ${f(p2x)},${f(p2y)} ${f(b2x)},${f(b2y)} ${f(b1x)},${f(b1y)}" fill="var(--canvas-bg)" stroke="${col}" stroke-width="1.9" stroke-linejoin="round"/>
      ${showLabels ? '<title>WOL · Weldolet</title>' : ''}
    </g>`;
  }

  return `<g class="iso-cad-tee" data-iso-hit="junction" data-iso-hit-id="${esc(node.id)}">
    <path d="M${f(pt.x - run.ux * d)} ${f(pt.y - run.uy * d)}L${f(pt.x + run.ux * d)} ${f(pt.y + run.uy * d)} M${f(pt.x)} ${f(pt.y)}L${f(pt.x + br.ux * d)} ${f(pt.y + br.uy * d)}" stroke="${col}" stroke-width="2.2" stroke-linecap="round"/>
    ${[run, { ux:-run.ux, uy:-run.uy }, br].map(dir => weldMark({ x:pt.x + dir.ux*d, y:pt.y + dir.uy*d }, { x:dir.ux, y:dir.uy }, 4.8)).join('')}
  </g>`;
}
