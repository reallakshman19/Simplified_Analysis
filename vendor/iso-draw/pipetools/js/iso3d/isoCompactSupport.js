import { drawingAxis } from '../../../src/iso3d/isoDrawingAxes.js';
import { defaultSupportClearances } from '../../../src/iso3d/isoSupportClearances.js';
import { gestureDraftIsCurrent } from './isoCanvasGestureActions.js';
import { isoSupportGesturePlan } from './isoGestureSupport.js';

export const compactSupportKinds = ['REST','REST_GUIDE'];

function commonHorizontalAxis(doc,node) {
  const spans=doc.segments.filter(seg=>seg.startNodeId===node.id || seg.endNodeId===node.id);
  const axes=spans.map(seg=>{
    if (seg.meta?.arc) return null;
    const other=doc.nodes.find(n=>n.id===(seg.startNodeId===node.id ? seg.endNodeId : seg.startNodeId));
    if (!other) return null;
    const delta=[other.x-node.x,other.y-node.y,other.z-node.z], length=Math.hypot(...delta);
    return length>1e-3 ? ['X','Y'].find((_,index)=>Math.abs(delta[index])/length>.9998) : null;
  });
  return axes[0] && axes.every(axis=>axis===axes[0]) ? axes[0] : null;
}

export function compactIsoSupport(iso) {
  const draft=iso.gestureDraft;
  if (!draft?.compact || !gestureDraftIsCurrent(iso)) return null;
  const base=isoSupportGesturePlan(iso,draft);
  if (!base) return null;
  const {node,existing}=base;
  const supported=['FREE',...compactSupportKinds].includes(existing.kind);
  const inferred=existing.kind==='REST_GUIDE' && ['X','Y'].includes(existing.axis) ? existing.axis : commonHorizontalAxis(iso.doc,node);
  const axis=draft.axis ?? inferred;
  const guide=draft.choice==='REST_GUIDE';
  const options=guide && !inferred ? ['X','Y'].map(value=>({
    value,label:'Guide '+drawingAxis(defaultSupportClearances('REST_GUIDE',value).find(row=>row.role==='guide').axis,iso.drawingUpAxis),
  })) : [];
  const changeGuide=existing.kind==='REST_GUIDE' && (draft.choice==='REST' || guide && axis && axis!==existing.axis);
  const hasGaps=existing.unconfirmedGaps.some(gap=>gap.role==='guide') || existing.rows.some(row=>row.role==='guide' && (row.neg!==0 || row.pos!==0));
  const error=!supported ? 'Open Details to change this restraint.'
    : changeGuide && hasGaps ? 'Open Details to change the existing guide clearance.' : '';
  const plan=!error && compactSupportKinds.includes(draft.choice) && (!guide || axis)
    ? isoSupportGesturePlan(iso,{...draft,axis:axis ?? base.axis}) : null;
  return { draft,node,existing,axis:axis ?? base.axis,options,choice:draft.choice,error:plan?.error ?? error,plan };
}
