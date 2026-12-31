import {isoArcScreenPolyline} from '../../../src/iso3d/isoArcGeometry.js';
/** Pure-math 3D isometric SVG canvas renderer (#iso3d-svg). */
import { createCameraBasis, projectIsoPoint } from '../../../src/iso3d/isoCamera.js';
import { computeNtsLegMm, computeNtsNodePositions } from '../../../src/iso3d/isoNtsLayout.js';
import { resolveSelectionColor } from '../../../src/iso3d/isoEditGuard.js';
import { normalizeIsoOverlayMode, resolveSegmentOverlayInfo } from '../../../src/iso3d/isoOverlayModes.js';
import { isoOverlayCategories } from '../../../src/iso3d/isoOverlayCategories.js';
import { isoSupportPresentation } from '../../../src/iso3d/isoSupportPresentation.js';
import { missingIsoElbowAngle } from '../../../src/iso3d/isoTopology.js';
import { isoCornerStatus } from '../../../src/iso3d/isoCornerReview.js';
import { isoDeflectionScaleLabel, renderIsoOverlayDefs, renderIsoResultsOverlaySvgs } from './isoOverlaySvg.js';
import { junctionSymbolSvg, segmentBodyAndGlyphSvg, renderIsoNodeSupportGlyph } from './isoSymbols.js';
import { renderIsoCanvasLabels } from './isoCanvasLabels.js';
import { isoReviewTrueScale, renderIsoReviewCanvas, renderIsoReviewDeformation, showIsoReviewLayout } from './isoReviewCanvas.js';
import { isoLabelFields, isoNodeLabel, isoPieceLabel } from './isoLabelOptions.js';
import { renderIsoPlacementSvg } from './isoPlacementSvg.js';
import { renderIsoNodeBubbles } from './isoNodeBubbles.js';
import { renderIsoPeakMarker } from './isoPeakMarker.js';
import { renderIsoGestureMarks } from './isoGestureMarks.js';
import { drawingAxis, drawingDirection, drawingSide } from '../../../src/iso3d/isoDrawingAxes.js';

const DEFAULT_VIEW = { width: 640, height: 520 };
const AXIS_COLORS = { X: '#e11d48', Y: '#059669', Z: '#0284c7' };

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function getIsoCanvasViewport(svgHost) {
  const rect = svgHost?.getBoundingClientRect?.();
  if (!rect || rect.width < 40 || rect.height < 40) return DEFAULT_VIEW;
  return { width: Math.round(rect.width), height: Math.round(rect.height) };
}

function renderGrid(camera, basis, view, nodes) {
  let minX = -1000, maxX = 4000, minY = -1000, maxY = 4000;
  for (const n of nodes) {
    minX = Math.min(minX, Math.floor((n.x - 1500) / 1000) * 1000);
    maxX = Math.max(maxX, Math.ceil((n.x + 1500) / 1000) * 1000);
    minY = Math.min(minY, Math.floor((n.y - 1500) / 1000) * 1000);
    maxY = Math.max(maxY, Math.ceil((n.y + 1500) / 1000) * 1000);
  }
  const span = Math.max(maxX - minX, maxY - minY);
  const step = Math.max(span > 14000 ? 2000 : 1000, Math.ceil(span / 120000) * 1000);
  const line = (p1, p2) => {
    const a = projectIsoPoint(p1, { ...camera, basis }, view), b = projectIsoPoint(p2, { ...camera, basis }, view);
    return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="var(--iso-grid-line, rgba(148,163,184,0.16))" stroke-width="1"/>`;
  };
  const lines = [];
  for (let x = minX; x <= maxX; x += step) lines.push(line([x, minY, 0], [x, maxY, 0]));
  for (let y = minY; y <= maxY; y += step) lines.push(line([minX, y, 0], [maxX, y, 0]));
  return `<g class="iso-grid">${lines.join('')}</g>`;
}

function renderTriad(basis, view, up) {
  const narrow = view.width < 600, ox = narrow ? 28 : 36, oy = view.height - (narrow ? 62 : 34), len = narrow ? 18 : 22;
  const axes = [['X', [1, 0, 0]], ['Y', [0, 1, 0]], ['Z', [0, 0, 1]]];
  return `<g class="iso-triad" aria-hidden="true">${axes.map(([axis, v]) => {
    const label = drawingAxis(axis, up), sign = drawingSide(axis, 1, up);
    const dx = (v[0] * basis.right[0] + v[1] * basis.right[1] + v[2] * basis.right[2]) * len * sign;
    const dy = -(v[0] * basis.up[0] + v[1] * basis.up[1] + v[2] * basis.up[2]) * len * sign;
    const col = AXIS_COLORS[label];
    return `<line x1="${ox}" y1="${oy}" x2="${(ox + dx).toFixed(1)}" y2="${(oy + dy).toFixed(1)}" stroke="${col}" stroke-width="2.5" stroke-linecap="round"/><text class="iso-svg-label" x="${(ox + dx * 1.45).toFixed(1)}" y="${(oy + dy * 1.45).toFixed(1)}" fill="${col}" font-size="12" font-weight="800" text-anchor="middle" dominant-baseline="central">${label}</text>`;
  }).join('')}</g>`;
}

// Only the actual pointer onSelect transition may use this narrow path.
// A new drawable, model revision, view, results, or any other workbench
// change falls through to the original complete renderer.
const sameExcept=(a,b,except)=>[...new Set([...Object.keys(a),...Object.keys(b)])]
  .every(key=>except.includes(key)||Object.is(a[key],b[key]));
const plainPipe=seg=>seg?.type==='PIPE'&&!seg.meta?.arc;
function fastViewPipeSelection(host,iso,view){
  const token=host._isoSelectionTransition, cache=host._isoSelectionCache;
  if(!token||!cache||
    !sameExcept(token.after,iso,['catalog'])||
    !(sameExcept(token.before,cache.iso,['catalog'])||sameExcept(token.after,cache.iso,['catalog']))||
    iso.editMode||iso.doc.segments.length<128||token.hit?.kind!=='segment'||
    !plainPipe(token.hit.seg)||iso.doc.selectedNodeId||cache.iso.doc.selectedNodeId||
    iso.job?.result||iso.job?.status==='DONE'||iso.job?.status==='RUNNING'||iso.activeDrawer==='results'||
    iso.gestureDraft||iso.gestureReadout||iso.placementDraft||iso.dragPreview||iso.reroutePreview||
    view.width!==cache.projection.view.width||view.height!==cache.projection.view.height||
    host.dataset.isoRafQueued==='true'||!cache.svg.isConnected||
    !sameExcept(cache.iso,iso,['doc','gestureStation','infoBanner','errorBanner','catalog'])||
    !sameExcept(cache.iso.doc,iso.doc,['selectedSegmentId']))return null;
  const prev=cache.iso.doc.selectedSegmentId,next=iso.doc.selectedSegmentId;
  if(!next||next!==token.hit.seg.id)return null;
  // A synchronous catalogue-context refresh can call the same renderer twice
  // during one pointer action. Nothing visual changes in this second pass.
  if(prev===next){cache.iso=iso;if(cache.fullSceneForExport)cache.svg._isoFullSceneForExport=()=>cache.fullSceneForExport(iso);host._isoLastFastSelection=true;return cache.projection;}
  if(!prev)return null;
  const a=cache.paint.get(prev), b=cache.paint.get(next);
  if(!plainPipe(a?.seg)||!plainPipe(b?.seg)||!a.el?.isConnected||!b.el?.isConnected)return null;
  const labels=cache.labels.map(row=>['length','segment'].includes(row.hit)?(row.id===prev?{...row,priority:0}:
    row.id===next?{...row,priority:5}:row):row);
  const scene=renderIsoCanvasLabels(labels,view,cache.points);
  const el=cache.svg.querySelector('.iso-scene-labels');
  if(!el)return null;
  // Replace only the two selected pipe bodies, using the same symbol function
  // and layer order as the full renderer. Keep all original projected hits.
  for(const [entry,selected] of [[a,false],[b,true]]){
    entry.el.setAttribute('class',selected?'iso-seg is-selected':'iso-seg ');
    entry.el.innerHTML=segmentBodyAndGlyphSvg(entry.seg,entry.a,entry.b,entry.widthPx,entry.color,
      {...entry.options,isSelected:selected});
  }
  el.innerHTML=scene.svg;
  cache.iso=iso;cache.labels=labels;
  if(cache.fullSceneForExport)cache.svg._isoFullSceneForExport=()=>cache.fullSceneForExport(iso);
  host._isoLastFastSelection=true;
  return cache.projection;
}

/** Render interactive 3D Isometric SVG canvas and return projected screen geometry for hit testing. */
export function renderIsoCanvasSvg(svgHost, isoState, options={}) {
  if (!svgHost || !isoState?.doc) return { nodeProj: new Map(), segProj: [], view: DEFAULT_VIEW };
  const view = options.view ?? getIsoCanvasViewport(svgHost);
  svgHost._isoLastFastSelection=false;
  const fast=!options.exportAll&&fastViewPipeSelection(svgHost,isoState,view);
  if(fast)return fast;
  svgHost._isoSelectionCache=null;
  const { doc, camera, overlay, job, livePreview, dragPreview } = isoState;
  const basis = createCameraBasis(camera);
  const up = isoState.drawingUpAxis ?? 'Z';
  const supportBasis = Object.fromEntries(['X','Y','Z'].map((axis, i) => [axis, [basis.right[i], -basis.up[i]]]));
  const cam = { ...camera, basis };
  const projectPt = (pt) => projectIsoPoint(pt, cam, view);
  const trueReview = isoReviewTrueScale(isoState);
  // Viewport culling is geometric presentation only. Keep complete model and
  // full projected hit arrays. Restrict to ordinary read-only background pipes
  // and unsupported ordinary nodes; complex CAD fittings/marks always render.
  const cull=!options.exportAll&&!isoState.editMode&&!isoState.job?.result&&
    isoState.job?.status!=='RUNNING'&&isoState.activeDrawer!=='results'&&!isoState.review?.active&&
    !isoState.gestureDraft&&!isoState.gestureReadout&&!isoState.placementDraft&&!livePreview&&
    !isoState.dragPreview&&!isoState.reroutePreview&&!trueReview&&!overlay.nts&&doc.segments.length>=2000;
  const outside=points=>{
    if(!points.length||points.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)))return false;
    const margin=128;
    return points.every(p=>p.x< -margin)||points.every(p=>p.x>view.width+margin)||
      points.every(p=>p.y< -margin)||points.every(p=>p.y>view.height+margin);
  };
  let culledPipes=0,culledNodes=0;
  const nts = overlay.nts && !trueReview;
  const renderNodes = nts ? computeNtsNodePositions(doc) : doc.nodes;
  svgHost._isoRenderNodes = renderNodes;
  const realMap = new Map(doc.nodes.map((n) => [n.id, n]));
  const rMap = new Map(renderNodes.map((n) => [n.id, n]));
  const segsByNode = new Map();
  for (const s of doc.segments) {
    for (const id of [s.startNodeId, s.endNodeId]) {
      if (!segsByNode.has(id)) segsByNode.set(id, []);
      segsByNode.get(id).push(s);
    }
  }
  const nodeProj = new Map();
  for (const n of renderNodes) nodeProj.set(n.id, projectPt([n.x, n.y, n.z]));

  const solveRes = job?.status === 'DONE' && job.result?.ok ? job.result : null;
  const selCol = resolveSelectionColor(isoState);
  const mode = normalizeIsoOverlayMode(overlay.colorMode);
  const colorMode = overlay.heatmap === false && mode==='stress' ? 'flat' : mode;
  const categories = isoOverlayCategories(doc,colorMode,isoState.solverConfig);
  const labelFields = new Set(isoLabelFields(overlay));
  const segDrawables = [], segProj = [], labels = [];
  const paint = !options.exportAll&&!isoState.editMode && doc.segments.length>=128 ? new Map() : null;
  for (const seg of doc.segments) {
    const a = nodeProj.get(seg.startNodeId), b = nodeProj.get(seg.endNodeId);
    if (!a || !b) continue;
    const rn1 = realMap.get(seg.startNodeId), rn2 = realMap.get(seg.endNodeId);
    const realLen = rn1 && rn2 ? Math.hypot(rn2.x - rn1.x, rn2.y - rn1.y, rn2.z - rn1.z) : 0;
    const length = seg.meta?.arc && seg.meta.bendRadiusMm>0 ? seg.meta.bendRadiusMm*Math.abs(seg.meta.arc.sweepRad) : realLen;
    const hasSpecs = seg.diameter > 0 && seg.thickness > 0;
    const ovInfo = colorMode === 'flat'
      ? { color: hasSpecs ? 'var(--iso-pipe, #38bdf8)' : 'var(--iso-warn, #f59e0b)', readout: '' }
      : resolveSegmentOverlayInfo(seg, doc, solveRes, colorMode, categories, isoState.solverConfig);
    const color = ovInfo.color;
    const widthPx = hasSpecs ? Math.min(11, 4 + Math.sqrt(seg.diameter) / 3) : 4;
    const isSel = doc.selectedSegmentId === seg.id && !doc.selectedNodeId;

    let line=seg.meta?.arc?isoArcScreenPolyline(seg,rn1,projectPt,8):null;
    if(line&&nts){
      const ra=line[0],rb=line.at(-1),rm=line[4];
      const q={x:(a.x+b.x)/2+(rm.x-(ra.x+rb.x)/2)*1.4,y:(a.y+b.y)/2+(rm.y-(ra.y+rb.y)/2)*1.4};
      line=Array.from({length:9},(_,i)=>{const t=i/8,u=1-t;return {x:u*u*a.x+2*u*t*q.x+t*t*b.x,y:u*u*a.y+2*u*t*q.y+t*t*b.y};});
    }
    segProj.push({ id: seg.id, a, b, seg, ...(line?{line}: {}) });
    if(paint&&plainPipe(seg))paint.set(seg.id,{seg,a,b,widthPx,color,
      options:{selectionColor:selCol,hasSpecs,isNts:nts,rn1,rn2,projectPt}});
    const skipPipe=cull&&plainPipe(seg)&&!seg.meta?.terminalKind&&!isSel&&outside([a,b]);
    if(skipPipe)culledPipes++;
    else segDrawables.push({
      depth: (a.depth + b.depth) / 2,
      svg: `<g class="iso-seg ${isSel ? 'is-selected' : ''}" data-seg-id="${esc(seg.id)}" data-iso-hit="segment" data-iso-hit-id="${esc(seg.id)}">${segmentBodyAndGlyphSvg(seg, a, b, widthPx, color, { isSelected: isSel, selectionColor: selCol, hasSpecs, isNts: nts, rn1, rn2, projectPt })}</g>`,
    });
    const label=isoPieceLabel(seg,length,labelFields);
    const center=line?.[Math.floor(line.length/2)]??{x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    if (label.text) labels.push({
      id:seg.id,x:center.x,anchorY:center.y,y:center.y-(seg.type === 'PIPE' ? widthPx/2+8 : 24),
      ...label,priority:isSel?5:0,
    });
  }
  segDrawables.sort((x, y) => x.depth - y.depth);

  const reviewingInputs = !['stress','disp','flat'].includes(colorMode);
  const visibleOverlay = reviewingInputs ? { ...overlay, displaced:false, reactions:false } : overlay;
  const scaleReadout = svgHost.parentElement?.querySelector('[data-iso-deflection-scale]');
  if (scaleReadout && solveRes) scaleReadout.textContent = trueReview ? 'Clash review · true 1×' : isoDeflectionScaleLabel(visibleOverlay,solveRes.maxDispMm,cam.zoom,view);
  const baseOpacity = visibleOverlay.displaced && solveRes?.ok && Object.keys(solveRes.nodeDisplacements ?? {}).length ? '0.32' : '1';
  const worldOverlaySvg = trueReview ? renderIsoReviewDeformation(isoState,realMap,nodeProj,cam,view)
    : renderIsoResultsOverlaySvgs(doc, nodeProj, cam, view, visibleOverlay, solveRes, renderNodes);

  const supportBoxes=[];
  const nodesSvg = [...renderNodes]
    .sort((x, y) => (nodeProj.get(x.id)?.depth ?? 0) - (nodeProj.get(y.id)?.depth ?? 0))
    .map((n) => {
      const p = nodeProj.get(n.id), inc = segsByNode.get(n.id) ?? [];
      const active = doc.activeNodeId === n.id, selected = doc.selectedNodeId === n.id;
      const isWeldPort = n.meta?.fittingKind === 'ELBOW_PORT';
      const jSvg = junctionSymbolSvg(n, p, inc, nodeProj, labelFields.has('node'));
      const rPt = isWeldPort ? 3.8 : (active ? 7 : 5.5);
      const support = isoSupportPresentation(n, up);
      const supported = support.kind !== 'FREE';
      if (supported) supportBoxes.push({left:p.x-24,right:p.x+24,top:p.y-24,bottom:p.y+24});
      const bend=missingIsoElbowAngle(realMap.get(n.id),inc,realMap);
      const kept=bend!==null && isoCornerStatus(realMap.get(n.id),inc,realMap)==='kept';
      const label = isoNodeLabel(n,support,labelFields,selected);
      if (label) labels.push({ id:n.id,x:p.x+16,anchorY:p.y,y:p.y-(supported ? 25 : 9),
        text:bend===null || !selected || !labelFields.has('node') ? label : `${label} · ${kept?'Kept as drawn':'Missing elbow'}`,
        hit:supported ? 'support' : 'nodeLabel',priority:selected?6:active?4:bend!==null||supported?3:0 });
      if(cull&&!active&&!selected&&!supported&&!n.meta?.fittingKind&&!n.meta?.branchFitting&&inc.length<=2&&bend===null&&outside([p])){
        culledNodes++;return '';
      }
      return `<g class="iso-node" data-node-id="${esc(n.id)}">
        ${jSvg}
        ${bend===null||kept?'':`<circle data-iso-missing-elbow="${esc(n.id)}" cx="${p.x}" cy="${p.y}" r="${rPt+4}" fill="none" stroke="var(--iso-warn)" stroke-width="2" stroke-dasharray="3 2"><title>Missing elbow at ${esc(n.id)} · ${bend}° pipe turn</title></circle>`}
        ${selected ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rPt + 4}" fill="none" stroke="${selCol}" stroke-width="2.4" stroke-opacity="0.9"/>` : ''}
        ${renderIsoNodeSupportGlyph(isoState,n,p,supportBasis,up,support,selected)}
        <circle data-iso-hit="node" data-iso-hit-id="${esc(n.id)}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${supported ? Math.min(rPt, 4) : rPt}" fill="${supported?support.color:selected ? selCol : active ? '#38bdf8' : '#cbd5e1'}" stroke="#0f172a" stroke-width="1.8"/>
      </g>`;
    }).join('');
  const fittingPoints=[];
  const placementSvg=renderIsoPlacementSvg(isoState,rMap,projectPt,fittingPoints);
  let rubberSvg = renderIsoGestureMarks(isoState, nodeProj, realMap, projectPt)+renderIsoNodeBubbles(svgHost,isoState,nodeProj,segProj,view,fittingPoints);
  if (dragPreview?.from && dragPreview?.to && dragPreview.kind !== 'move') {
    const rnFrom = rMap.get(dragPreview.fromNodeId);
    const dx = dragPreview.to[0] - dragPreview.from[0], dy = dragPreview.to[1] - dragPreview.from[1], dz = dragPreview.to[2] - dragPreview.from[2];
    const L = Math.hypot(dx, dy, dz) || 1, visL = overlay.nts ? computeNtsLegMm(L) : L;
    const fPt = rnFrom ? [rnFrom.x, rnFrom.y, rnFrom.z] : dragPreview.from;
    const p1 = projectPt(fPt), p2 = projectPt([fPt[0] + (dx / L) * visL, fPt[1] + (dy / L) * visL, fPt[2] + (dz / L) * visL]);
    const drawAxis = drawingDirection(dragPreview.axis, up);
    const axCol = AXIS_COLORS[String(drawAxis).slice(-1)] ?? '#38bdf8';
    rubberSvg += `<g class="iso-rubber" data-iso-route-preview="${esc(dragPreview.fromNodeId)}" pointer-events="none"><line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="${axCol}" stroke-width="3.5" stroke-dasharray="6 4"/><circle cx="${p2.x}" cy="${p2.y}" r="5" fill="${axCol}"/></g>`;
  }
  if (isoState.reroutePreview?.ok && isoState.reroutePreview.points?.length >= 4) {
    const pts = isoState.reroutePreview.points.map(projectPt);
    rubberSvg += `<g class="iso-reroute-preview"><polyline points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="none" stroke="#f59e0b" stroke-width="3.5" stroke-dasharray="6 4"/>${pts.slice(1, -1).map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#f59e0b" stroke="#0f172a" stroke-width="1.5"/>`).join('')}</g>`;
  }
  let svg = svgHost.querySelector('#iso3d-svg');
  if (!svg) {
    svgHost.insertAdjacentHTML('afterbegin', `<svg id="iso3d-svg" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Interactive 3D Isometric Pipe Canvas"></svg>`);
    svg = svgHost.querySelector('#iso3d-svg');
  }
  svg.setAttribute('viewBox', `0 0 ${view.width} ${view.height}`);
  svg.setAttribute('data-iso-up-axis', up);
  const projection = { nodeProj, segProj, view, renderNodes, nts };
  const scene = renderIsoCanvasLabels(labels, view, [...nodeProj.values()]);
  const review=renderIsoReviewCanvas(isoState,svgHost,projection,projectPt,scene.boxes,supportBoxes);
  projection.reviewPoints=review.points;
  projection.reviewLayout=review.layout;
  showIsoReviewLayout(svgHost.closest('[data-iso3d-workbench]'),review.layout);
  svg.innerHTML = `${renderIsoOverlayDefs()}${renderGrid(cam, basis, view, renderNodes)}<g class="iso-base-pipes" opacity="${trueReview?'1':baseOpacity}">${segDrawables.map((d) => d.svg).join('')}</g>${worldOverlaySvg}${nodesSvg}${placementSvg}${trueReview?'':renderIsoPeakMarker(isoState,projection)}<g class="iso-scene-labels" pointer-events="none">${scene.svg}</g>${review.svg}${rubberSvg}${renderTriad(basis, view, up)}`;
  const fullSceneForExport=latest=>{
    const detached=svgHost.ownerDocument.createElement('div');
    renderIsoCanvasSvg(detached,latest,{view,exportAll:true});
    const rendered=detached.querySelector('#iso3d-svg');
    if(!rendered)throw Error('Complete Iso Draw SVG export could not be generated');
    return rendered;
  };
  svg._isoFullSceneForExport=cull&&(culledPipes||culledNodes)?()=>fullSceneForExport(isoState):null;
  svgHost._isoCullingReceipt={culledPipes,culledNodes,modelSegments:doc.segments.length,modelNodes:doc.nodes.length};
  if(paint){
    for(const el of svg.querySelectorAll('.iso-base-pipes > [data-seg-id]')){
      const entry=paint.get(el.dataset.segId);if(entry)entry.el=el;
    }
    svgHost._isoSelectionCache={iso:isoState,projection,svg,paint,labels,points:[...nodeProj.values()],fullSceneForExport:cull&&(culledPipes||culledNodes)?fullSceneForExport:null};
  }
  return projection;
}
