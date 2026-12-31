import { layoutIsoReviewLabels } from '../../../src/iso3d/isoReviewLayout.js';
import { isoReviewVector } from '../../../src/iso3d/isoReviewNodeLimits.js';
import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';
import { visibleIsoDrawer } from './isoPresentation.js';
import { activeIsoReview, isoReviewView, isoReviewSolvedResult } from './isoReviewModel.js';
import { isoReviewTables } from './isoReviewViews.js';
import { renderDeflectedLayer } from './isoDeflectedOverlaySvg.js';

export const isoReviewTrueScale = iso => visibleIsoDrawer(iso)==='results' &&
  activeIsoReview(iso)==='clashes' && Boolean(iso.review?.applied?.clashes);

export function renderIsoReviewDeformation(iso,realMap,nodeProj,cam,view) {
  const result=isoReviewSolvedResult(iso,iso.review?.applied?.clashes?.caseId);
  if (!result || result.from) return '';
  const arcStations=Object.fromEntries(Object.entries(result.reviewStations).map(([id,stations])=>
    [id,stations.map(s=>({nodeId:s.id,t:s.t}))]));
  const segments=iso.doc.segments.filter(seg=>['startNodeId','endNodeId'].every(key=>
    isoReviewVector(result.reviewDisplacements[seg[key]])));
  return renderDeflectedLayer({...iso.doc,segments},realMap,nodeProj,cam,view,{
    nodeDisplacements:result.reviewDisplacements,nodeRotations:result.reviewRotations,arcStations,
  },1);
}

function screenPoint(row,projection,project) {
  const node=projection.nodeProj.get(row.nodeId??row.id);
  if (node && !row.segmentId) return node;
  if (projection.nts && row.segmentId && Number.isFinite(row.t)) {
    const span=projection.segProj.find(seg=>seg.id===row.segmentId);
    if (span) {
      const points=span.line??[span.a,span.b], index=row.t*(points.length-1), i=Math.floor(index);
      const a=points[i],b=points[i+1]??a;
      return {x:a.x+(index-i)*(b.x-a.x),y:a.y+(index-i)*(b.y-a.y)};
    }
  }
  return isoReviewVector(row.point) ? project(row.point) : null;
}

const fixed=n=>n.toFixed(1);
const line=(a,b,extra='')=>`<line x1="${fixed(a.x)}" y1="${fixed(a.y)}" x2="${fixed(b.x)}" y2="${fixed(b.y)}" ${extra}/>`;

function canvasControlBoxes(host,view) {
  const frame=host.getBoundingClientRect();
  if (!frame.width || !frame.height) return [];
  const sx=view.width/frame.width, sy=view.height/frame.height;
  return [...host.querySelectorAll('[data-iso-view-note],.iso-canvas-hud')].flatMap(element=>{
    if (element.hidden || !element.getClientRects().length) return [];
    const box=element.getBoundingClientRect();
    return [{left:(box.left-frame.left)*sx,right:(box.right-frame.left)*sx,
      top:(box.top-frame.top)*sy,bottom:(box.bottom-frame.top)*sy}];
  });
}

export function renderIsoReviewCanvas(iso,host,projection,project,boxes,supportBoxes) {
  const {view}=projection, points=new Map();
  if (visibleIsoDrawer(iso)!=='results') return {svg:'',points,layout:null};
  const module=activeIsoReview(iso), data=isoReviewView(iso,module);
  if (!data.applied) return {svg:'',points,layout:null};
  const visible=[], focused=iso.review.focus?.module===module?iso.review.focus.id:null;
  let offscreen=0;
  for (const row of data.rows) {
    const p=screenPoint(row,projection,project);
    if (!p) {offscreen++;continue;}
    points.set(row.id,p);
    if (p.x<0 || p.y<0 || p.x>view.width || p.y>view.height) {offscreen++;continue;}
    const title=isoReviewTables[module].marker(row);
    const text=title.length>31?title.slice(0,30)+'…':title;
    visible.push({...p,row,title,text,width:Math.min(236,14+text.length*7.15)});
  }
  visible.sort((a,b)=>Number(b.row.id===focused)-Number(a.row.id===focused));
  const lines=projection.segProj.flatMap(seg=>{
    const points=seg.line??[seg.a,seg.b];
    const width=seg.seg.diameter>0?Math.min(11,4+Math.sqrt(seg.seg.diameter)/3):4;
    return points.slice(1).map((b,i)=>({a:points[i],b,width}));
  });
  const reserved=canvasControlBoxes(host,view);
  const layout=layoutIsoReviewLabels(visible,view,[...boxes,...supportBoxes,...reserved],lines,view.width<480?8:18);
  const marked=visible.map(m=>{
    const pair=m.row.points?.every(isoReviewVector) ? m.row.points.map(project) : null;
    const style=m.row.id===focused?' is-focused':'';
    return `<g class="iso-review-marker${style}" data-iso-review-marker="${esc(m.row.id)}"><title>${esc(m.title)}</title>
      ${pair?line(...pair,'stroke-dasharray="4 3"'):''}
      <circle cx="${fixed(m.x)}" cy="${fixed(m.y)}" r="${m.row.id===focused?10:6}"/>
      ${pair?.map(p=>`<circle cx="${fixed(p.x)}" cy="${fixed(p.y)}" r="3"/>`).join('')??''}</g>`;
  }).join('');
  const labels=layout.placed.map(({box,text,title,x,y})=>{
    const leader={x:Math.max(box.left,Math.min(box.right,x)),y:Math.max(box.top,Math.min(box.bottom,y))};
    return `<g class="iso-review-label"><title>${esc(title)}</title>
      ${line({x,y},leader,'stroke-width="1"')}
      <rect x="${fixed(box.left)}" y="${fixed(box.top)}" width="${fixed(box.right-box.left)}" height="19" rx="4"/>
      <text x="${fixed(box.left+6)}" y="${fixed(box.top+13)}">${esc(text)}</text></g>`;
  }).join('');
  return {svg:`<g class="iso-review-marks" data-iso-review-layer="${module}" pointer-events="none">${marked}${labels}</g>`,
    points,layout:{module,placed:layout.placed.length,moved:layout.moved,deferred:layout.deferred,offscreen}};
}

export function showIsoReviewLayout(host,layout) {
  const output=host?.querySelector('[data-iso-review-layout]');
  if (!output) return;
  const value=layout
    ? `Layout checked · ${layout.placed} labels · ${layout.moved} repositioned · ${layout.deferred+layout.offscreen} in table only`
    : '';
  if (output.textContent!==value) output.textContent=value;
}
