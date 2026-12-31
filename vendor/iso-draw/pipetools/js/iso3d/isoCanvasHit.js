import { isoScreenCandidates } from './isoScreenPickIndex.js';
import { projectPointOntoSegment2d } from '../../../src/iso3d/isoCamera.js';

export function viewDims(svgEl, proj) {
  const vb = svgEl?.viewBox?.baseVal;
  return [proj?.view?.width || vb?.width || 640, proj?.view?.height || vb?.height || 520];
}

export function clientToViewCoords(svgEl, proj, clientX, clientY) {
  const rect = svgEl.getBoundingClientRect();
  if (!rect.width || !rect.height) return { x: 0, y: 0, viewScale: 1 };
  const [vw, vh] = viewDims(svgEl, proj);
  const s = Math.min(rect.width / vw, rect.height / vh) || 1;
  return {
    x: (clientX - rect.left - (rect.width - vw * s) / 2) / s,
    y: (clientY - rect.top - (rect.height - vh * s) / 2) / s,
    viewScale: 1 / s,
  };
}

export function hitTestIsoCanvas(proj, doc, vx, vy, isTouch = false) {
  const candidates=isoScreenCandidates(proj,doc,vx,vy);
  let hitSeg = null;
  let bestSeg = { distPx: isTouch ? 28 : 18, t: 0.5 };
  for (const s of candidates.segments) {
    const ps=s.line??[s.a,s.b];let res={distPx:Infinity,t:0};
    for(let i=1;i<ps.length;i++){const v=projectPointOntoSegment2d(vx,vy,ps[i-1],ps[i]);
      if(v.distPx<res.distPx)res={...v,t:(i-1+v.t)/(ps.length-1)};}
    if (res.distPx < bestSeg.distPx) {
      bestSeg = res;
      hitSeg = { seg: s.seg, t: res.t, distPx: res.distPx };
    }
  }

  let hitNode = null, bestNodeDist = isTouch ? 24 : 18;
  for (const n of candidates.nodes) {
    const p = proj.nodeProj?.get(n.id);
    if (!p) continue;
    const d = Math.hypot(vx - p.x, vy - p.y);
    if (d < bestNodeDist) { bestNodeDist = d; hitNode = n; }
  }

  // Keep mid-span pipe body tappable on short mobile spans unless directly on a node dot.
  if (hitSeg && hitSeg.t >= 0.2 && hitSeg.t <= 0.8 && (!hitNode || bestNodeDist > 12)) {
    return { kind: 'segment', ...hitSeg };
  }
  if (hitNode) return { kind: 'node', node: hitNode };
  return hitSeg ? { kind: 'segment', ...hitSeg } : { kind: 'canvas' };
}

export function hitAtCanvasEvent(canvasHost, getCtx, e) {
  const svg = canvasHost.querySelector('#iso3d-svg');
  if (!svg) return null;
  const ctx = getCtx();
  if (!ctx.proj) return null;
  const pt = clientToViewCoords(svg, ctx.proj, e.clientX, e.clientY);
  // A nearby label can overlap a spring or guide. Give its actual symbol priority over labels.
  const label=e.target?.closest?.('.iso-scene-labels');
  const glyph=label && svg.ownerDocument.elementsFromPoint?.(e.clientX,e.clientY)
    .find(element=>element.closest('[data-node-support]'));
  const picked = pickSvgTarget(glyph??e.target, ctx, pt) ?? hitTestIsoCanvas(ctx.proj, ctx.iso.doc, pt.x, pt.y, e.pointerType === 'touch');
  const hit = overlappingTargets(picked,ctx,pt);
  return { svg, ctx, pt, hit };
}

function overlappingTargets(hit, { proj, iso }, pt) {
  const { segments,nodes } = isoScreenCandidates(proj,iso.doc,pt.x,pt.y);
  if (hit.kind==='node') {
    const center = proj.nodeProj.get(hit.node.id);
    const same = nodes.filter(n=>{
      const p = proj.nodeProj.get(n.id);
      return p && Math.hypot(center.x-p.x,center.y-p.y) < 4;
    }).map(node=>({ kind:'node',node }));
    if (same.length > 1) return { kind:'overlap', choices:same };
  }
  if (hit.kind==='segment' && hit.t > .12 && hit.t < .88) {
    const same = segments.flatMap(({ seg,a,b,line })=>{
      if (line || seg.meta?.arc) return [];
      const p = projectPointOntoSegment2d(pt.x,pt.y,a,b);
      return p.distPx < 3.5 && p.t > .12 && p.t < .88 ? [{ kind:'segment',seg,t:p.t }] : [];
    });
    if (same.length > 1) return { kind:'overlap', choices:same };
  }
  return hit;
}

function pickSvgTarget(target, { iso, proj }, pt) {
  const mark = target?.closest?.('[data-iso-hit]');
  const data = mark?.dataset;
  if (!data) return null;
  const kind = data.isoHit, id = data.isoHitId;
  if (['node','nodeLabel','support','extend','nodeResult','junction'].includes(kind)) {
    const node = iso.doc.nodes.find(n => n.id === id);
    return node ? { kind, node, role:data.isoRestraintRole, mode:data.isoResultMode } : null;
  }
  const projected = proj.segProj.find(s => s.seg.id === id);
  if (!projected) return null;
  const { seg, a, b } = projected;
  return { kind, seg, mode:data.isoResultMode, t:kind === 'segment' ? projectPointOntoSegment2d(pt.x, pt.y, a, b).t : .5 };
}
