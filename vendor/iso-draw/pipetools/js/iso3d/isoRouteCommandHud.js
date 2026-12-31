import { drawingAxis, drawingSide, drawingPointFromModel, modelPointFromDrawing } from '../../../src/iso3d/isoDrawingAxes.js';
import { planIsoNodeMove } from '../../../src/iso3d/isoGestureEdits.js';
import { commitOffsetReroute, previewOffsetReroute } from '../../../src/iso3d/isoGeometryActions.js';
import { isoStraightSpan } from '../../../src/iso3d/isoRouteEdits.js';

const axes = ['X','Y','Z'];

export function isoRouteCommandDraft(iso, hit, kind, id) {
  const {nodes,segments} = iso.doc;
  if (kind==='node') {
    const [x,y,z] = drawingPointFromModel([hit.node.x,hit.node.y,hit.node.z],iso.drawingUpAxis);
    return {kind,id,nodes,segments,x,y,z};
  }
  const length = isoStraightSpan(iso.doc,id)?.lengthMm ?? 0;
  const end = String(Math.max(1,Math.round(length*.2)));
  return {kind,id,nodes,segments,axis:'Z',offset:'800',lead:end,tail:end};
}

export function renderIsoRouteCommand(iso,d,numeric) {
  if (d.kind==='node') return axes.map(axis=>numeric(`${axis} (mm)`,axis.toLowerCase(),d[axis.toLowerCase()])).join('');
  if (d.kind!=='jog') return '';
  return `<label>Jog axis<select data-iso-gesture-field="axis">${axes.map(axis=>`<option value="${axis}" ${axis===d.axis?'selected':''}>${drawingAxis(axis,iso.drawingUpAxis)}</option>`).join('')}</select></label>
    ${numeric('Offset (mm)','offset',d.offset)}${numeric('Lead (mm)','lead',d.lead)}${numeric('Tail (mm)','tail',d.tail)}`;
}

export function planIsoRouteCommand(iso,d) {
  if (d.kind==='node') {
    const xyz=axes.map(axis=>d[axis.toLowerCase()]).map(value=>String(value).trim()===''?NaN:Number(value));
    const to=modelPointFromDrawing(xyz,iso.drawingUpAxis);
    const node=iso.doc.nodes.find(n=>n.id===d.id);
    const unchanged=node && to.every((value,i)=>value===[node.x,node.y,node.z][i]);
    return {...planIsoNodeMove(iso.doc,d.id,to),unchanged};
  }
  if (d.kind==='jog') return previewOffsetReroute(iso.doc,{segmentId:d.id,axis:d.axis,offsetMm:Number(d.offset)*drawingSide(d.axis,1,iso.drawingUpAxis),leadMm:d.lead,tailMm:d.tail});
  return null;
}

export const commitIsoRouteCommand = (iso,d,plan) => d.kind==='jog' ? commitOffsetReroute(iso.doc,plan) : plan;
