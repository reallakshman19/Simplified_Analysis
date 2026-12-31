import { hasDesktopHud } from './isoDesktopHud.js';
import { isoRouteCommandDraft } from './isoRouteCommandHud.js';
import { fitCameraToPoints } from '../../../src/iso3d/isoCamera.js';
import { isRigidIsoSegment } from '../../../src/iso3d/isoGeometryActions.js';
import { isoStraightSpan } from '../../../src/iso3d/isoRouteEdits.js';
import { isoResultReadout, readoutMode } from './isoResultReadout.js';
import { isoSupportPresentation } from '../../../src/iso3d/isoSupportPresentation.js';
import { classifyTeeMainBranch } from '../../../src/iso3d/isoTopology.js';
import { openIsoDrawer } from './isoPresentation.js';
import { selectedIsoNode, selectedIsoSegment } from './isoSelection.js';
import { previewRangeInput } from './isoRangeEditHelper.js';

const hardware = seg => ['VALVE','FLANGE','REDUCER','RIGID'].includes(seg?.type) && !seg.meta?.terminalKind;
const editablePipe = seg => seg && !isRigidIsoSegment(seg) && !seg.meta?.arc;
const round = value => Math.round(value * 1000) / 1000;

export function isoCtrlDragNode(iso,hit,{ctrlKey,pointerType,button}) {
  if (!iso.editMode || !ctrlKey || pointerType!=='mouse' || button!==0) return null;
  if (hit.kind==='canvas') return iso.doc.nodes.find(node=>node.id===iso.doc.activeNodeId) ?? null;
  return ['node','extend'].includes(hit.kind) ? hit.node : null;
}

export function isoCanvasSelection(iso) {
  const node = selectedIsoNode(iso.doc);
  if (node) {
    const selected = iso.gestureSupport?.id === node.id ? iso.gestureSupport : null;
    return { kind:selected ? 'support' : iso.gestureJunction===node.id ? 'junction' : 'node', node, role:selected?.role };
  }
  const seg = selectedIsoSegment(iso.doc);
  return seg ? { kind:'segment', seg, t:iso.gestureStation?.id===seg.id?iso.gestureStation.t:.5 } : { kind:'canvas' };
}

export function clearIsoCanvasAction(iso) {
  return { ...iso, gestureDraft:null, gestureContext:null, gestureSupport:null, extendNodeId:null, bubbleHandleHidden:false,
    gestureReadout:null, peakFocus:null, gestureDimensions:null, gestureJunction:null, gestureStation:null, supportGapDraft:null, dragPreview:null, reroutePreview:null,
    supportProposal:null, supportInputDraft:null, placementDraft:null, designationDraft:null, sectionDraft:null, processPick:null, drawToolArmed:false, hudMoreKey:null, endpointPicker:null };
}

export function selectIsoCanvasTarget(iso, hit) {
  const { node, seg } = hit;
  return { ...clearIsoCanvasAction(iso), errorBanner:null,infoBanner:null,
    drawToolArmed:Boolean(iso.drawToolArmed && (hit.kind==='node' || iso.drawType!=='PIPE' && (hit.kind==='junction' || editablePipe(seg)))),
    doc:{ ...iso.doc, selectedNodeId:node?.id ?? null, selectedSegmentId:seg?.id ?? null, activeNodeId:node?.id ?? iso.doc.activeNodeId },
    ...(seg && Number.isFinite(hit.t) ? {gestureStation:{id:seg.id,t:hit.t}} : {}),
    ...(hit.kind === 'junction' ? { gestureJunction:node.id } : {}),
    ...(hit.kind === 'support' ? { gestureSupport:{ id:node.id, role:hit.role } } : {}) };
}

function contextTarget(iso,hit) {
  if (!hit.node || !['node','nodeLabel','support','junction'].includes(hit.kind)) return hit;
  const support=isoSupportPresentation(hit.node,iso.drawingUpAxis);
  if (support.kind==='FREE') return hit;
  const roles=[...new Set(support.rows.map(row=>row.role))];
  return { kind:'overlap',choices:[{kind:hit.kind==='junction'?'junction':'node',node:hit.node},
    ...(roles.length?roles:[hit.role]).map(role=>({kind:'support',node:hit.node,role}))] };
}

function branchNode(doc, hit) {
  if (hit.kind==='junction') return hit.node;
  if (!['TEE','OLET'].includes(hit.seg?.type)) return null;
  return doc.nodes.find(n=>[hit.seg.startNodeId,hit.seg.endNodeId].includes(n.id)&&classifyTeeMainBranch(doc,n.id).ok);
}

export function isoGestureCommands(iso, hit) {
  if (!iso.editMode) return hit.node ? [['inspectSupport','Supports']] : hit.seg ? [['spec','Properties'],['process','Process']] : [['fit','Fit route']];
  if (hit.kind === 'support') return [['editSupport','Edit restraint'],['addSupport','Add restraint'],['removeSupport','Delete restraint']];
  if (hit.kind === 'junction') return [['junctionSpec','Fitting properties'],['branch','Branch orientation'],['node','Coordinates'],['addSupport','Add support']];
  if (hit.node) {
    const connected = iso.doc.segments.some(seg => seg.startNodeId === hit.node.id || seg.endNodeId === hit.node.id);
    return [['node','Coordinates'],['addSupport','Add support'],['extend','Extend route'],connected ? ['route','Route actions'] : ['remove','Delete node']];
  }
  if (hit.seg) {
    const seg = hit.seg;
    if (editablePipe(seg)) return [['length','Length'],['split','Split'],['spec','Properties'],['process','Process'],['remove','Delete'],...(hasDesktopHud() ? [['jog','5-leg jog']] : [])];
    return [['spec',hardware(seg)?'Change component':'Properties'],[hardware(seg)?'hardware':'geometry',hardware(seg)?'Installed dimensions':'Fitting geometry'],['process','Process'],['remove','Delete']];
  }
  return [['fit','Fit route']];
}

export function applyIsoCanvasAction(iso, hit, action, view) {
  let next = selectIsoCanvasTarget(iso, hit);
  const id = hit.seg?.id ?? hit.node?.id;
  if (hit.kind==='overlap') return { ...next,gestureContext:hit };
  if (action === 'fit') return { ...iso, gestureContext:null, camera:fitCameraToPoints(iso.doc.nodes.map(n=>[n.x,n.y,n.z]),iso.camera,view) };
  if (action === 'clear') return iso.toolMode === 'DRAW' && iso.extendNodeId ? iso : next;
  if (action === 'dimension' && hit.seg) {
    const { seg } = hit, length = isoStraightSpan(iso.doc,seg.id)?.lengthMm;
    const readout = length > 0 ? `${round(length)} mm` : 'Length unavailable';
    const detail = iso.editMode && editablePipe(seg) ? 'length' : iso.editMode && hardware(seg) ? 'hardware' : 'spec';
    return { ...next, gestureReadout:{ id,readout,action:detail,label:detail==='length'?'Length':detail==='hardware'?'Installed dimensions':'Properties' } };
  }
  if (action === 'result') return { ...next, gestureReadout:isoResultReadout(iso,hit) };
  if (['solver','process'].includes(action) && ['result','nodeResult'].includes(hit.kind)) {
    return openIsoDrawer({ ...next, gestureReadout:isoResultReadout(iso,hit) },action);
  }
  if (action === 'context') return { ...next, gestureContext:contextTarget(iso,hit) };
  if (action === 'inspect') return next;
  if (action === 'inspectSupport') return openIsoDrawer({...next,toolMode:'PICK',bubbleHandleHidden:true},'support');
  if (action === 'spec' || action === 'process' || action === 'solver') return openIsoDrawer(next,action);
  if (!iso.editMode) return next;
  if (action === 'jog' && hit.seg || action === 'node' && hit.node && hasDesktopHud()) {
    return { ...next, gestureDraft:isoRouteCommandDraft(iso,hit,action,id) };
  }
  if (action === 'node' || action === 'route') return openIsoDrawer({ ...next, gestureDimensions:null },'edit');
  if (action === 'extend' && hit.node) {
    next = { ...next, toolMode:'DRAW', extendNodeId:id, drawType:'PIPE', drawToolArmed:true };
    return { ...next, dragPreview:previewRangeInput(next) };
  }
  const junction = ['geometry','junctionSpec','branch'].includes(action) && branchNode(iso.doc,hit);
  if (junction) {
    next = { ...next,gestureJunction:junction.id,doc:{...next.doc,selectedNodeId:junction.id,activeNodeId:junction.id,selectedSegmentId:null} };
    return { ...next,gestureDraft:{kind:'branch',id:junction.id,rotation:'0',inspection:action==='junctionSpec',nodes:iso.doc.nodes,segments:iso.doc.segments} };
  }
  if (action === 'geometry' && (hit.seg?.type !== 'ELBOW' || !hit.seg.meta?.arc)) return openIsoDrawer({ ...next, gestureDimensions:id },'spec');
  const span = hit.seg && isoStraightSpan(iso.doc,id);
  const radius = action==='geometry' && span ? Math.hypot(...span.seg.meta.arc.centerMm.map((v,i)=>[span.a.x,span.a.y,span.a.z][i]-v)) : null;
  const draft = { kind:action==='geometry'?'elbow':action, id, role:hit.role, nodes:iso.doc.nodes, segments:iso.doc.segments,
    ...(radius ? { radius:String(round(radius)) } : {}),
    ...(span ? { length:String(round(span.lengthMm)), station:String(round(span.lengthMm*(hit.t ?? .5))), fixedEnd:'start', mass:String(span.seg.meta?.massKg ?? span.seg.meta?.weightKg ?? '') } : {}),
    ...(action === 'remove' ? { target:hit.node ? 'node' : 'segment' } : {}),
  };
  if (action === 'length') draft.fixedEnd = iso.resizeFixedEnd ?? 'start';
  return { ...next, gestureDraft:draft };
}

function isArmedPlacementTarget(iso, hit) {
  return iso.editMode && iso.drawToolArmed && iso.drawType!=='PIPE'
    && (hit.kind==='node' || hit.kind==='junction' || hit.kind==='segment' && editablePipe(hit.seg));
}

export function primaryIsoAction(iso, hit) {
  if (hit.kind==='overlap') return 'context';
  if (hit.kind==='canvas') return 'clear';
  if (['result','nodeResult'].includes(hit.kind)) return 'result';
  if (hit.kind==='support') return 'inspectSupport';
  if (iso.editMode && hit.node && iso.toolMode === 'DRAW') return 'extend';
  if (iso.editMode && iso.toolMode === 'SUPPORT') {
    if (!hit.node) return 'inspect';
    return isoSupportPresentation(hit.node).kind === 'FREE' ? 'addSupport' : 'editSupport';
  }
  if (hit.kind==='length') return 'dimension';
  if (isArmedPlacementTarget(iso,hit)) return 'place';
  if (!iso.editMode) return 'inspect';
  if (hit.kind==='junction') return iso.toolMode==='PICK'?'inspect':'junctionSpec';
  if (hit.kind==='extend') return 'extend';
  if (hit.node) return 'inspect';
  if (hasDesktopHud() && hardware(hit.seg)) return 'spec';
  return editablePipe(hit.seg) && iso.toolMode!=='PICK' ? 'length' : 'inspect';
}

export function secondaryIsoAction(iso, hit) {
  if (hit.kind==='overlap') return 'context';
  if (hit.kind==='canvas') return 'fit';
  if (['result','nodeResult'].includes(hit.kind)) return readoutMode(hit.mode ?? iso.overlay?.colorMode);
  if (hit.kind==='support') return iso.editMode?'addSupport':'inspectSupport';
  if (iso.editMode && hit.node && iso.toolMode === 'DRAW') return 'extend';
  if (iso.editMode && hit.node && iso.toolMode === 'SUPPORT') return 'addSupport';
  if (isArmedPlacementTarget(iso,hit)) return 'place';
  if (!iso.editMode) return hit.node ? 'inspectSupport' : 'inspect';
  if (hit.kind==='junction') return 'branch';
  if (hit.kind==='support' || hit.node && hit.kind!=='extend') return 'addSupport';
  if (hit.kind==='extend') return 'extend';
  if (editablePipe(hit.seg)) return hit.kind==='length' ? 'length' : 'split';
  return hardware(hit.seg) ? 'hardware' : 'geometry';
}

export function deleteIsoAction(iso) {
  const hit = isoCanvasSelection(iso);
  if (!iso.editMode || hit.kind === 'canvas' || iso.gestureReadout?.mode) return iso;
  if (hit.kind === 'overlap') return applyIsoCanvasAction(iso,hit,'context');
  if (hit.kind === 'support') return applyIsoCanvasAction(iso,hit,'removeSupport');
  if (hit.node && iso.doc.segments.some(s=>s.startNodeId===hit.node.id||s.endNodeId===hit.node.id)) {
    return applyIsoCanvasAction(iso,hit,'route');
  }
  return applyIsoCanvasAction(iso,hit,'remove');
}

export function gestureDraftIsCurrent(iso) {
  return iso.editMode && iso.gestureDraft?.nodes === iso.doc.nodes && iso.gestureDraft?.segments === iso.doc.segments;
}

export function formatIsoFittingGeometry(seg) {
  const { type, meta = {} } = seg;
  const basis = meta.catalogFittingBasis ?? {};
  const num = value => Number.isFinite(value) ? round(value) : 'Unset';
  if (type==='ELBOW') return [['Sweep (°)',num(meta.arc?.sweepRad * 180 / Math.PI || basis.angleDeg)],['Radius (mm)',num(meta.bendRadiusMm ?? meta.c2eMm ?? basis.centerlineRadiusMm)]];
  if (type==='TEE' || type==='OLET') return [['Run size',meta.nps ?? `${num(seg.diameter)} mm`],['Branch size',basis.branchNps ?? meta.branchNps ?? `${num(meta.branchOdMm)} mm`],['Branch',String(basis.branchSegmentId ?? meta.branchNodeId ?? seg.endNodeId)]];
  if (type==='REDUCER') return [['Inlet OD (mm)',num(seg.diameter)],['Outlet OD (mm)',num(meta.outletOdMm)],['Form',meta.subtype ?? 'Unset']];
  return [];
}
