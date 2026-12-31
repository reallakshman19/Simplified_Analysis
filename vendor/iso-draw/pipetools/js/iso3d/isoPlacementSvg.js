import { isoStraightSpan } from '../../../src/iso3d/isoRouteEdits.js';
import { isoArcScreenPolyline } from '../../../src/iso3d/isoArcGeometry.js';
import { currentIsoPlacement } from './isoCatalogContext.js';
import { isoInlineMarkSvg } from './isoInlineMarks.js';

const xyz = n => [n.x, n.y, n.z];
const samePosition = (a, b) => a && b && a.x === b.x && a.y === b.y && a.z === b.z;

export function renderIsoPlacementSvg(iso, rendered, project, fittingPoints = []) {
  const draft = currentIsoPlacement(iso), result = draft?.result;
  if (!result?.ok) return '';
  const { doc } = iso, original = new Map(doc.nodes.map(n => [n.id, n]));
  const proposed = new Map(result.doc.nodes.map(n => [n.id, n]));
  const span = isoStraightSpan(doc,draft.segmentId ?? result.pipeId);
  const anchor = span?.a ?? original.get(draft.nodeId), shown = anchor && rendered.get(anchor.id);
  const [x, y, z] = shown && anchor ? xyz(shown).map((v, i) => v - xyz(anchor)[i]) : [0, 0, 0];
  const shownEnd = span && rendered.get(span.b.id);
  const scale = shown && shownEnd ? Math.hypot(shownEnd.x - shown.x, shownEnd.y - shown.y, shownEnd.z - shown.z) / span.lengthMm : 1;
  const toCanvas = node => {
    const existing = rendered.get(node.id);
    if (existing && samePosition(node, original.get(node.id))) return project(xyz(existing));
    return project([node.x + x, node.y + y, node.z + z].map((v, i) => shown ? xyz(shown)[i] + (v - xyz(shown)[i]) * scale : v));
  };
  const initial = new Map(doc.segments.map(s => [s.id, s]));
  const fittings = new Set([result.componentSegmentId, result.fittedSegmentId, ...(result.fittedSegmentIds ?? [])]);
  const lines = result.doc.segments.map(seg => {
    const prev = initial.get(seg.id), a = proposed.get(seg.startNodeId), b = proposed.get(seg.endNodeId);
    if (!a || !b) return '';
    const isPart = fittings.has(seg.id);
    if (!isPart && prev && prev.startNodeId === a.id && prev.endNodeId === b.id && samePosition(a, original.get(a.id)) && samePosition(b, original.get(b.id))) return '';
    const from = toCanvas(a), to = toCanvas(b);
    const curve=isPart && isoArcScreenPolyline(seg,a,([x,y,z])=>toCanvas({x,y,z}));
    if (curve) return `<polyline data-iso-preview-elbow points="${curve.map(p=>p.x+','+p.y).join(' ')}" fill="none"
      stroke="#34d399" stroke-width="8" stroke-dasharray="9 4" stroke-linecap="round"/>`;
    if (isPart && ['VALVE','FLANGE','REDUCER','RIGID'].includes(seg.type)) {
      if (draft.compact) fittingPoints.push(...[0,.25,.5,.75,1].map(t=>({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t})));
      return isoInlineMarkSvg(seg,from,to,8,'#34d399',undefined,'#34d399') +
        [from,to].map(p=>`<circle cx="${p.x}" cy="${p.y}" r="4" fill="#34d399" stroke="#0f172a" stroke-width="2"/>`).join('');
    }
    return `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="${isPart ? '#34d399' : '#7dd3fc'}" stroke-width="${isPart ? 8 : 4}" stroke-dasharray="${isPart ? '9 4' : '4 4'}" stroke-linecap="round"/>
      ${isPart ? [from,to].map(p => `<circle cx="${p.x}" cy="${p.y}" r="5" fill="#34d399" stroke="#0f172a" stroke-width="2"/>`).join('') : ''}`;
  }).join('');
  const node = result.fittedNodeId && rendered.get(result.fittedNodeId);
  const p = node && project(xyz(node));
  return `<g data-iso-placement-preview pointer-events="none">${lines}${p ? `<circle cx="${p.x}" cy="${p.y}" r="13" fill="none" stroke="#34d399" stroke-width="3"/>` : ''}</g>`;
}
