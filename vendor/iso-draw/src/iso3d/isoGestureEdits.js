import { collectRigidClosure, isRigidIsoSegment, moveIsoNodeRigid, resizeIsoSegment } from './isoGeometryActions.js';
import { insertInlineComponent, isoComponentSection, isoStraightSpan, splitSegmentAtFraction } from './isoRouteEdits.js';
import { pushIsoHistory } from './isoRouteModel.js';
import { isoSupportPresentation } from './isoSupportPresentation.js';

const blocked = error => ({ ok:false, error });
const near = (a, b) => Math.abs(a - b) <= 0.0005;
export const isEccentricIsoReducer = seg => seg?.type==='REDUCER' && /ECCENTRIC/i.test(seg.meta?.subtype ?? seg.meta?.component?.subtype ?? '');

function fixedNode(doc, closure, allowAttachedSupports = false) {
  return doc.nodes.find(node => {
    if (!closure.has(node.id)) return false;
    const kind = isoSupportPresentation(node).kind;
    if (node.id === 'N1' || node.meta?.fixed || ['ANCHOR','PIN'].includes(kind)) return true;
    // An assigned sketch support can travel with a resized route. Preserve imported
    // restraints without a sketch preset, and retain the stricter rule for drag moves.
    if (allowAttachedSupports && node.meta?.isoSupport?.preset) return false;
    return kind !== 'FREE' || node.meta?.contacts?.length || Object.keys(node.meta?.sketcherSupport?.restraint ?? {}).length;
  });
}

export function planIsoNodeMove(doc, nodeId, to) {
  const closure = collectRigidClosure(doc, nodeId);
  const fixed = fixedNode(doc, closure);
  if (fixed) return blocked(`${fixed.id} is supported or fixed and cannot move with this selection.`);
  return moveIsoNodeRigid(doc, nodeId, to, { moveClosure:closure });
}

export const isoSplitClearanceMm = length => Math.max(1,.02 * length);

export function isoSplitStationError(span,station) {
  if (!span || isRigidIsoSegment(span.seg) || span.seg.meta?.arc) return 'Only straight pipe can be split.';
  const clearance=isoSplitClearanceMm(span.lengthMm);
  return Number.isFinite(station) && station>clearance && span.lengthMm-station>clearance
    ? null : 'Choose a station clear of both pipe ends.';
}

export function planIsoSplit(doc, id, station) {
  const span = isoStraightSpan(doc, id);
  const error=isoSplitStationError(span,station);
  if (error) return blocked(error);
  return { ok:true, ...splitSegmentAtFraction(doc, id, station / span.lengthMm), station, after:span.lengthMm - station };
}

export function planIsoLength(doc, id, lengthMm, fixedEnd, hardware = false, massKg, flatSide, { relocateSupports = false } = {}) {
  const span = isoStraightSpan(doc, id);
  if (!span) return blocked('This element has no editable installed length.');
  const { seg, lengthMm:old } = span;
  const rigid = seg.type==='RIGID';
  if (hardware && (!['VALVE','FLANGE','REDUCER','RIGID'].includes(seg.type) || seg.meta?.terminalKind || seg.meta?.arc)) {
    return blocked('This fitting uses catalogue geometry at its connected ports.');
  }
  const minLength = rigid ? 0.001 : 1;
  if (!Number.isFinite(lengthMm) || lengthMm <= minLength) return blocked(`Enter a length greater than ${minLength} mm.`);
  if (massKg != null && (!Number.isFinite(massKg) || (rigid ? massKg < 0 : massKg <= 0))) {
    return blocked(rigid ? 'Enter a nonnegative mass in kg.' : 'Enter a positive weight in kg or leave it blank.');
  }
  let movingIds = [];
  if (!near(old, lengthMm)) {
    const moving = fixedEnd === 'end' ? seg.startNodeId : seg.endNodeId;
    const stationary = fixedEnd === 'end' ? seg.endNodeId : seg.startNodeId;
    const closure = collectRigidClosure(doc, moving, { includeConnectedPipeTree:true, excludeSegmentId:id });
    if (closure.has(stationary)) return blocked('The pipe is part of a closed loop. Split the route before changing its length.');
    const locked = doc.nodes.find(node=>closure.has(node.id) &&
      (node.meta?.fixed || node.id==='N1' && isoSupportPresentation(node).kind==='FREE'));
    if (locked) return blocked(`${locked.id} is locked to its position. Choose the other fixed end or adjust the route first.`);
    const fixed = fixedNode(doc, closure, !hardware);
    if (fixed && (hardware || !relocateSupports)) {
      return { ...blocked(`${fixed.id} is fixed and would move.`), canRelocate:!hardware };
    }
    movingIds = [...closure];
  }
  if (!hardware) {
    const result = resizeIsoSegment(doc, id, { lengthMm, fixedEnd });
    if (!result.ok) return result;
    const movingSupports = doc.nodes.filter(node => movingIds.includes(node.id) && isoSupportPresentation(node).kind !== 'FREE').map(node => node.id);
    return { ...result, movingIds, movingSupports };
  }
  const oldMass = seg.meta?.massKg ?? seg.meta?.weightKg ?? null;
  if (rigid && massKg===null && oldMass!==null) return blocked('Enter a nonnegative mass in kg.');
  if (flatSide !== undefined && (!isEccentricIsoReducer(seg) || !['top','bottom'].includes(flatSide))) return blocked('Flat-side orientation applies to an eccentric reducer.');
  if (near(old, lengthMm) && (massKg === undefined || massKg === oldMass) && (flatSide === undefined || flatSide === (seg.meta?.eccentricFlatSide ?? 'bottom'))) {
    return { ok:true, unchanged:true, doc, shiftedNodes:0 };
  }
  try {
    const result = insertInlineComponent(doc, id, { type:seg.type, lengthMm, fixedEnd, snap:'replace' });
    const segments = result.doc.segments.map(s => {
      if (s.id !== id) return s;
      const meta = { ...s.meta };
      if (flatSide) meta.eccentricFlatSide = flatSide;
      if (!near(old, lengthMm) && (rigid || massKg !== undefined)) {
        meta.installedLengthSource = 'manual';
        if (!rigid) meta.catalogFaceToFaceMm ??= meta.faceToFaceMm;
        meta.faceToFaceMm = lengthMm;
      }
      if (massKg !== undefined && massKg !== oldMass) {
        if (!rigid) meta.catalogMassKg ??= oldMass;
        delete meta.weightKg;
        if (rigid) delete meta.massSourceRow;
        meta.massKg = massKg;
        meta.massSource = 'manual';
        meta.massBasis = 'manual installed weight';
      }
      return { ...s, meta };
    });
    return { ...result, ok:true, doc:{ ...result.doc, segments } };
  } catch (error) { return blocked(error.message); }
}

export function planIsoRemoval(doc, kind, id, replace = false) {
  if (kind === 'node') {
    if (id === 'N1') return blocked('The route origin stays in the sketch.');
    if (doc.segments.some(s => s.startNodeId === id || s.endNodeId === id)) return blocked('Select a connected element to edit the route.');
    return { ok:true, doc:{ ...pushIsoHistory(doc), nodes:doc.nodes.filter(n => n.id !== id), selectedNodeId:null, activeNodeId:'N1' } };
  }
  const seg = doc.segments.find(s => s.id === id);
  if (!seg) return blocked('Select an element to remove.');
  if (replace) {
    if (!['VALVE','FLANGE','REDUCER'].includes(seg.type) || seg.meta?.terminalKind) return blocked('Only inline fittings can be replaced with pipe.');
    const pipe = isoComponentSection(seg, 'PIPE');
    delete pipe.meta.installedLengthSource;
    delete pipe.meta.catalogFaceToFaceMm;
    delete pipe.meta.catalogMassKg;
    delete pipe.meta.eccentricFlatSide;
    return { ok:true, doc:{ ...pushIsoHistory(doc), segments:doc.segments.map(s => s === seg ? pipe : s) } };
  }
  const group = seg.type==='TEE' && seg.meta?.teeRole ? doc.segments.filter(s=>s.type==='TEE'&&s.meta?.teeRole&&s.startNodeId===seg.startNodeId) : [seg];
  const endpoints = new Set(group.flatMap(s=>[s.startNodeId,s.endNodeId]));
  const segments = doc.segments.filter(s=>!group.includes(s));
  const connected = new Set(segments.flatMap(s=>[s.startNodeId,s.endNodeId]));
  const supported = doc.nodes.find(n=>endpoints.has(n.id)&&!connected.has(n.id)&&n.id!=='N1'&&isoSupportPresentation(n).kind!=='FREE');
  if (supported) return blocked(`Remove the restraint at ${supported.id} before removing its last element.`);
  const nodes = doc.nodes.filter(n=>n.id==='N1'||!endpoints.has(n.id)||connected.has(n.id));
  const activeNodeId = nodes.some(n=>n.id===doc.activeNodeId) ? doc.activeNodeId : nodes.at(-1)?.id ?? 'N1';
  const openEnds = [...endpoints].filter(id=>connected.has(id));
  return { ok:true, openEnds, removed:group.map(s=>s.id),doc:{...pushIsoHistory(doc),nodes,segments,activeNodeId,selectedNodeId:null,selectedSegmentId:null} };
}
