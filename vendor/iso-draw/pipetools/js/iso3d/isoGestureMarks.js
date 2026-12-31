import { isoGestureGeometryPlan } from './isoGestureGeometryPlan.js';
import { drawingDirection } from '../../../src/iso3d/isoDrawingAxes.js';
import { isoArcScreenPolyline } from '../../../src/iso3d/isoArcGeometry.js';

const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const line = (a,b) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;

function geometrySvg(iso, nodeProj, realMap, project) {
  const draft = iso.gestureDraft;
  if (draft?.kind==='split') return '';
  const drag = iso.dragPreview?.kind === 'move' ? iso.dragPreview : null;
  const plan = drag?.result ?? isoGestureGeometryPlan(iso);
  if (drag?.error) {
    const p = nodeProj.get(drag.fromNodeId);
    if (!p) return '';
    return `<g class="iso-gesture-mark is-blocked" data-iso-gesture-move-blocked pointer-events="none"><circle cx="${p.x}" cy="${p.y}" r="12"/><text x="${p.x+14}" y="${p.y-13}">${esc(drag.error)}</text></g>`;
  }
  if (draft?.kind==='remove' && plan?.span && !draft.replace && !drag) {
    const paths = iso.doc.segments.filter(s=>(plan.removed??[draft.id]).includes(s.id)).map(s=>{
      const a = nodeProj.get(s.startNodeId), b = nodeProj.get(s.endNodeId);
      return a && b ? line(a,b) : '';
    }).join('');
    return `<g class="iso-gesture-mark is-blocked" data-iso-gesture-remove-mark pointer-events="none">${paths}</g>`;
  }
  if (draft?.kind==='jog' && plan?.ok) {
    const points = plan.points.map(project);
    return `<polyline class="iso-gesture-mark" data-iso-jog-preview pointer-events="none" points="${points.map(p=>`${p.x},${p.y}`).join(' ')}"/>`;
  }
  if (!plan?.ok || !plan.doc || !drag && !['length','hardware','catalog','elbow','branch','node'].includes(draft?.kind)) return '';
  const changed = new Map();
  for (const node of plan.doc.nodes) {
    const old = realMap.get(node.id), p = nodeProj.get(node.id);
    if (!old || !p || old.x===node.x && old.y===node.y && old.z===node.z) continue;
    const a = project([old.x,old.y,old.z]), b = project([node.x,node.y,node.z]);
    changed.set(node.id,{ x:p.x+b.x-a.x,y:p.y+b.y-a.y });
  }
  if (!changed.size) return '';
  const afterNodes = new Map(plan.doc.nodes.map(n=>[n.id,n]));
  const paths = plan.doc.segments.filter(s=>changed.has(s.startNodeId)||changed.has(s.endNodeId)).map(s=>{
    const a = changed.get(s.startNodeId) ?? nodeProj.get(s.startNodeId), b = changed.get(s.endNodeId) ?? nodeProj.get(s.endNodeId);
    const arc = a && b && s.meta?.arc && isoArcScreenPolyline(s,afterNodes.get(s.startNodeId),project,12);
    if (arc) {
      const start = arc[0], end = arc.at(-1);
      const points = arc.map((point,i)=>{
        const t = i/(arc.length-1);
        return `${point.x+(a.x-start.x)*(1-t)+(b.x-end.x)*t},${point.y+(a.y-start.y)*(1-t)+(b.y-end.y)*t}`;
      }).join(' ');
      return `<polyline points="${points}"/>`;
    }
    return a && b ? line(a,b) : '';
  }).join('');
  const p = drag && changed.get(drag.fromNodeId);
  return `<g class="iso-gesture-mark" data-iso-gesture-motion="${drag?'move':'length'}" pointer-events="none">${paths}${p ? `<circle cx="${p.x}" cy="${p.y}" r="6"/><text x="${p.x+10}" y="${p.y-10}">${esc(drawingDirection(drag.axis,iso.drawingUpAxis))} · ${drag.lengthMm} mm</text>` : ''}</g>`;
}

export function renderIsoGestureMarks(iso, nodeProj, realMap, project) {
  return geometrySvg(iso,nodeProj,realMap,project);
}
