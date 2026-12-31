import { isIsoSelectionPipe, isoNodeFittingContext } from '../../../src/iso3d/isoNodeFittingPlan.js';
import { classifyTeeMainBranch } from '../../../src/iso3d/isoTopology.js';

const visible=iso=>iso.editMode && !iso.bubbleHandleHidden && !iso.gestureDraft && !iso.placementDraft && !iso.gestureContext &&
  !iso.gestureReadout && (!iso.drawToolArmed || iso.drawType==='PIPE');
export const isoBubbleOrigin=iso=>visible(iso)?iso.extendNodeId ?? iso.doc.selectedNodeId:null;

export function isoBubbleSelection(iso) {
  if (!visible(iso)) return null;
  const {doc}=iso, node=doc.nodes.find(n=>n.id===isoBubbleOrigin(iso));
  if (!node) {
    const seg=doc.segments.find(s=>s.id===doc.selectedSegmentId);
    if (!seg || iso.toolMode==='SUPPORT') return null;
    const hardware=['VALVE','FLANGE','REDUCER'].includes(seg.type) && !seg.meta?.terminalKind;
    const lengthAction=isIsoSelectionPipe(seg)?'length':hardware?'hardware':null;
    if (!lengthAction) return null;
    const station=iso.gestureStation?.id===seg.id?iso.gestureStation.t:.5;
    return {id:seg.id,seg,station,actions:[lengthAction]};
  }
  const fit=isoNodeFittingContext(doc,node), junction=['TEE','WELDING_TEE','OLET'].includes(node.meta?.fittingKind);
  if (fit.incident.length<2) return {id:node.id,node,fit,actions:['pipe','support','rigids']};
  const actions=['support'];
  if (fit.pipes.length) actions.push('rigids');
  if (junction) actions.push('branch');
  else if (fit.branchAxes.length || fit.pipes.length===3 && classifyTeeMainBranch(doc,node.id).ok) actions.push('TEE');
  else if (fit.elbow) actions.push('ELBOW');
  return {id:node.id,node,fit,actions};
}
