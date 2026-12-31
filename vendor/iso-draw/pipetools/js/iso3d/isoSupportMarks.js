import { isoSupportDraftPresentation } from './isoGestureSupport.js';
import { drawingAxis } from '../../../src/iso3d/isoDrawingAxes.js';
import { isoSupportPresentation } from '../../../src/iso3d/isoSupportPresentation.js';
import { defaultSupportClearances, supportSideLabel } from '../../../src/iso3d/isoSupportClearances.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const rotate = (angle, markup) => `<g transform="rotate(${angle.toFixed(2)})">${markup}</g>`;
const iconAxes = { X:[.92,-.37], Y:[.82,.57], Z:[0,-1] };
const anchor = '<circle r="8"/><path d="M-5-5 5 5 M5-5-5 5"/>';
const pin = '<circle cy="5" r="2.5"/><path d="m0 8-7 10h14zM-10 21h20"/>';
const spring = '<path d="M0 4v3l-4 2 8 3-8 3 8 3-4 2v3m-7 0h14"/>';
const shoe = '<path d="M-8 5v4H8V5M-10 9h20"/>';

function arrow(gap) {
  const tip = gap === 0 ? 4 : 12;
  return `<path d="M${tip+10} 0H${tip}m4-3-4 3 4 3"/>`
    + (gap !== 0 ? `<path data-iso-gap-mark d="M4 0H${tip-2}" stroke-dasharray="1.5 2"/>` : '');
}

function axisMark(row, basis, up, unconfirmed, nodeId) {
  const v = basis[row.axis] ?? [0,0];
  const angle = Math.atan2(v[1], v[0]) * 180 / Math.PI;
  const edgeOn = Math.hypot(...v) < .04;
  const sides = [[-1,row.neg],[1,row.pos]].filter(([, gap]) => gap !== 'free');
  if (!sides.length) return '';
  const markup = sides.map(([sign, gap]) => {
    const tag = supportSideLabel(row.axis, sign, up);
    const value = unconfirmed || gap === null ? 'unset' : gap;
    const stroke = edgeOn
      ? `<g transform="translate(${sign * (sides.length === 1 ? 0 : 7)} 0)"><circle r="4"/>${sign > 0 ? '<path d="M-2-2 2 2M2-2-2 2"/>' : '<circle r=".8"/>'}</g>`
      : rotate(angle + (sign < 0 ? 180 : 0), arrow(value));
    return `<g data-iso-side="${tag}" data-iso-gap="${value}">${stroke}</g>`;
  }).join('');
  const pick = nodeId ? ` data-iso-hit="support" data-iso-hit-id="${esc(nodeId)}" data-iso-restraint-role="${row.role}"` : '';
  return `<g${pick} data-iso-restraint-axis="${drawingAxis(row.axis, up)}"${edgeOn ? ' data-iso-end-on' : ''}>${markup}</g>`;
}

function supportMark(support, basis, up, nodeId) {
  if (support.rows.length) return support.rows.map(row => axisMark(row, basis, up, support.unconfirmedGaps?.some(g => g.role === row.role), nodeId)).join('');
  if (support.kind === 'ANCHOR') return `<g fill="var(--canvas-bg, #0d1725)">${anchor}</g>`;
  if (support.kind === 'PIN') return `<g fill="var(--canvas-bg, #0d1725)">${pin}</g>`;
  if (support.kind === 'SPRING') return `<g ${support.unresolved ? 'stroke-dasharray="3 2"' : ''}>${spring}</g>`;
  if (support.kind === 'FRICTION_SHOE') return shoe;
  return '';
}

export function supportGlyphSvg(node, pt, basis = iconAxes, up = 'Z', support = isoSupportPresentation(node, up), preview = false) {
  const mark = supportMark(support, Array.isArray(basis) ? iconAxes : basis, up, preview ? null : node.id);
  if (!mark) return '';
  const { kind, rows } = support;
  const vertical = rows.find(row => row.axis === 'Z' && (row.neg !== 'free' || row.pos !== 'free'));
  const rest = vertical?.role === 'rest';
  const liftOff = rest && vertical.pos === 'free';
  const lock = kind === 'FRICTION_SHOE' || liftOff ? 'unilateral' : vertical ? 'bilateral' : '';
  const colorKey = rest ? (liftOff ? 'rest' : 'vertical') : kind.toLowerCase().replace('_', '-');
  const marker = rest ? (liftOff ? 'data-iso-rest-symbol' : 'data-iso-hold-down-symbol') : kind === 'ANCHOR' ? 'data-iso-anchor-symbol' : '';
  const targets=mark.replace(/ data-iso-([\w-]+)(?:="[^"]*")?/g,(attr,key)=>['hit','hit-id','restraint-role'].includes(key)?attr:'');
  return `<g class="iso-support-glyph" ${preview ? `data-iso-support-preview="${esc(node.id)}" pointer-events="none" opacity=".68"` : `data-node-support="${esc(node.id)}" data-iso-hit="support" data-iso-hit-id="${esc(node.id)}" tabindex="0" role="button" aria-label="${esc('Open Supports for '+node.id+' · '+support.label)}"`} data-iso-support-kind="${esc(kind)}" ${lock ? `data-iso-vertical-lock="${lock}"` : ''} transform="translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <title>${esc(support.label)}</title>
    <g class="iso-symbol-halo" stroke="var(--canvas-bg, #0d1725)" stroke-width="5.2" pointer-events="none" aria-hidden="true">${mark.replace(/ data-iso-[\w-]+(?:="[^"]*")?/g, '')}</g>
    ${preview?'':`<g data-iso-support-hit stroke="transparent" stroke-width="13" pointer-events="stroke" fill-opacity="0" aria-hidden="true">${targets}</g>`}
    <g stroke="var(--iso-support-${colorKey}, ${support.color})" stroke-width="2.2" ${marker}>${mark}</g>
  </g>`;
}

export function isoSupportIcon(kind, axis = 'X', up = 'Z') {
  const [x,y] = iconAxes[axis];
  const centerline = `<path d="M${-16*x} ${-16*y}L${16*x} ${16*y}" stroke-opacity=".68"/>`;
  const mark = kind === 'FREE' ? '<circle r="4" stroke-dasharray="2 2"/>' : supportMark({ kind, rows:defaultSupportClearances(kind, axis) }, iconAxes, up);
  return `<svg viewBox="-24 -24 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${kind === 'FREE' ? '' : centerline}${mark}</svg>`;
}

export function renderIsoNodeSupportGlyph(iso, node, pt, basis, up, support, selected) {
  const committed = supportGlyphSvg(node,pt,basis,up,support);
  const preview = selected && isoSupportDraftPresentation(iso,node.id);
  if (!preview) return committed;
  return `<g data-iso-committed-support display="none">${committed}</g>
    ${supportGlyphSvg(node,pt,basis,up,preview,true)}`;
}
