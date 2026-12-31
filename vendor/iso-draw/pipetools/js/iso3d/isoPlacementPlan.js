import { assignCatalogRowToSegment } from '../../../src/iso3d/isoCatalogBinding.js';
import { isoCatalogInlineLength, readIsoCatalogMeasure } from '../../../src/iso3d/isoCatalogDimensions.js';
import { fitIsoTeeAtNode, fitIsoTerminalAtNode } from '../../../src/iso3d/isoFittingFitters.js';
import { planIsoCornerElbow } from '../../../src/iso3d/isoBulkTopology.js';
import { autoClassifyAndFitBranch } from '../../../src/iso3d/isoAutoFitting.js';
import { classifyTeeMainBranch } from '../../../src/iso3d/isoTopology.js';
import { extricateRouteFromNode, pushIsoHistory } from '../../../src/iso3d/isoRouteModel.js';
import { extricateRouteToPoint } from '../../../src/iso3d/isoDraftingCoords.js';
import { isoNodeFittingContext, planIsoNodeTrim, planIsoTeeBranch } from '../../../src/iso3d/isoNodeFittingPlan.js';
import { insertInlineComponent, isoComponentSection, isoStraightSpan } from '../../../src/iso3d/isoRouteEdits.js';
import { isoValveFace, isoValveFlangeBlocker, planIsoValveFlange } from '../../../src/iso3d/isoValveFlangePlacement.js';
import { sameNpsValue } from '../pipespecFilters.js';
import { isIsoBlindFlange, isoCatalogContext, isoCatalogTarget } from './isoCatalogContext.js';

function fitJunction(iso, draft) {
  const { doc, catalog: { pipeRows } } = iso, { type, nodeId, row } = draft;
  const options = { pipeRows };
  if (type==='ELBOW') return planIsoCornerElbow(doc,nodeId,{row,pipeRows,ownerSegmentId:draft.elbowOwner});
  if (type === 'TEE') return fitIsoTeeAtNode(doc, nodeId, row, options);
  if (type === 'CAP' || type === 'FLANGE') return fitIsoTerminalAtNode(doc, nodeId, row, { ...options, kind: type === 'CAP' ? 'CAP' : 'FLANGE_BLIND' });
  const tee = classifyTeeMainBranch(doc, nodeId);
  if (!tee.ok || tee.mainDirs.some(dir => Math.abs(dir.reduce((sum, v, i) => sum + v * tee.branchDir[i], 0)) > 0.15)) {
    return { ok:false, error:'An olet needs two collinear header pipes and a perpendicular branch.' };
  }
  const result = autoClassifyAndFitBranch(doc, nodeId, { preferOlet: true, drawType: 'OLET', pipeRows });
  if (!result.ok) return { ok: false, error: result.reason };
  const junction = result.doc.nodes.find(n => n.id === nodeId), fitting = junction.meta.branchFitting;
  const branch = doc.segments.find(s => s.id === fitting.branchSegmentId);
  const od = branch.meta?.pipe?.od_mm ?? branch.diameter;
  const pipe = od > 0 && pipeRows?.find(row => Math.abs((row.odMm ?? row.dimensions?.odMm?.value) - od) <= 0.5);
  if (!pipe || !sameNpsValue(pipe.nps, row.nps)) return { ok: false, error: 'Set the branch pipe size and pick a matching olet row.' };
  // The Olet is a junction attachment. Its catalogue height is a body dimension, not a pipe cut length.
  const nodes = result.doc.nodes.map(n => n.id === nodeId ? { ...n, meta: { ...n.meta, branchFitting: {
    ...fitting, catalogRowId: row.id, subtype: row.subtype ?? row.oletType,
    ...(readIsoCatalogMeasure(row, ['heightAMm']) ? { heightAMm: readIsoCatalogMeasure(row, ['heightAMm']) } : {}),
  } } } : n);
  const segments = result.doc.segments.map(s => s.id === branch.id ? { ...s, type: branch.type } : s);
  return { ok: true, doc: { ...result.doc, nodes, segments }, fittedNodeId: nodeId };
}

function checkReducerOutlet(placement, base, component, patch, sourceId) {
  if (!patch.outletOdMm || !patch.outletWallMm) return { ok:false, error:'This row lacks a verified reducer outlet OD and wall.' };
  const connected = placement.doc.segments.filter(s => s.id !== component.id && [s.startNodeId,s.endNodeId].includes(component.endNodeId));
  const madeRemainder = placement.afterMm > 0 && connected.length === 1 ? connected[0] : null;
  const outside = madeRemainder ? base.segments.filter(s => s.id !== sourceId && [s.startNodeId,s.endNodeId].includes(madeRemainder.endNodeId)) : connected;
  if (outside.some(s => s.diameter > 0 && Math.abs(s.diameter - patch.outletOdMm) > Math.max(1, s.diameter * 0.01))) {
    return { ok:false, error:`The downstream pipe must match the ${patch.outletOdMm} mm OD reducer outlet.` };
  }
  if (!madeRemainder) return { ok:true, doc:placement.doc };
  const { outletOdMm: od, outletWallMm: wall } = patch;
  const pipe = isoComponentSection(madeRemainder, 'PIPE');
  delete pipe.meta.schedule;
  const narrowed = { ...pipe, diameter:od, thickness:wall, meta:{ ...pipe.meta, pipe:{ od_mm:od, wall_mm:wall }, od_mm:od, wall_mm:wall, sectionBasis:'inherited' } };
  return { ok:true, doc:{ ...placement.doc, segments:placement.doc.segments.map(s => s === madeRemainder ? narrowed : s) } };
}

export function teePlacementDefaults(doc,{kind,type,nodeId}) {
  if (kind!=='node' || type!=='TEE') return {};
  const node=doc.nodes.find(item=>item.id===nodeId);
  const branchAxis=node && isoNodeFittingContext(doc,node).branchAxes[0];
  return branchAxis ? {branchAxis,branchLength:'1000'} : {};
}

export function evaluateIsoPlacement(iso, draft) {
  if (draft.compact && draft.type==='FLANGE' && isIsoBlindFlange(draft.row)) {
    const context=isoCatalogContext(iso,isoCatalogTarget(iso));
    return context.allowBlind ? fitJunction(iso,draft) : {ok:false,error:'A blind flange needs an unrestrained open pipe end.'};
  }
  if (draft.kind==='node' && draft.type==='TEE' && draft.branchAxis) {
    return planIsoTeeBranch(iso.doc,draft,{pipeRows:iso.catalog.pipeRows});
  }
  if (draft.kind === 'node') return draft.row ? fitJunction(iso, draft) : { error: 'Choose a fitting row in Properties to preview the junction.' };
  if (draft.kind==='valveFlange' && !draft.row && !draft.manual) return {error:isoValveFlangeBlocker(isoValveFace(iso.doc,draft.nodeId)) ?? 'Choose a matching flange in Properties to preview it at the valve face.'};
  const custom=draft.type==='RIGID';
  const name=String(draft.customName ?? '').trim(), mass=Number(draft.customMass);
  if (custom && (!name || name.length>80)) return {ok:false,error:'Enter a name of up to 80 characters for the custom rigid.'};
  if (custom && (!String(draft.customMass ?? '').trim() || !Number.isFinite(mass) || mass<0)) {
    return {ok:false,error:'Enter a nonnegative dry mass in kg.'};
  }
  if (draft.bubble && draft.type==='REDUCER' && !draft.row) {
    return {ok:false,error:'Choose a reducer with verified inlet, outlet and axial length from PipeSpec.'};
  }
  const lengthMm = draft.row ? isoCatalogInlineLength(draft.row) : Number(draft.length);
  if (!Number.isFinite(lengthMm) || lengthMm <= 1e-3) return { ok:false,error: draft.row ? 'This row has no verified face-to-face or axial length.' : 'Enter the fitting length or choose a catalogue row.' };
  try {
    const base = iso.doc;
    let placement;
    if (draft.kind==='valveFlange') {
      placement = planIsoValveFlange(base,draft.nodeId,lengthMm,draft.row);
      if (placement.ok===false) return placement;
    } else if (draft.kind === 'extend') {
      const { nodeId, axis, type, direction } = draft;
      const origin = base.nodes.find(n => n.id === nodeId);
      const routed = direction
        ? extricateRouteToPoint(base, [origin.x, origin.y, origin.z].map((v, i) => v + direction[i] * lengthMm), { fromNodeId:nodeId, type })
        : extricateRouteFromNode(base, { fromNodeId:nodeId, axis, lengthMm, type });
      const componentSegmentId = routed.selectedSegmentId;
      placement = { doc: { ...routed, segments: routed.segments.map(s => s.id === componentSegmentId ? isoComponentSection(s, draft.type) : s) }, componentSegmentId };
    } else if (draft.trimNodeId) {
      placement=planIsoNodeTrim(base,draft.trimNodeId,draft.segmentId,draft.type,lengthMm);
      if (!placement.ok) return placement;
    } else {
      if (draft.cornerNodeId) {
        const span=isoStraightSpan(base,draft.segmentId);
        const cornerEnd=span?.a.id===draft.cornerNodeId?'start':'end';
        if (!span || lengthMm>=span.lengthMm-.0005 || [cornerEnd,'replace'].includes(draft.snap)) {
          return {ok:false,error:'Leave straight pipe between this fitting and the corner.'};
        }
      }
      placement = insertInlineComponent(base, draft.segmentId, { type: draft.type, lengthMm, snap: draft.snap, fixedEnd: draft.fixedEnd });
    }
    if (custom) {
      placement.doc={ ...placement.doc,segments:placement.doc.segments.map(seg=>seg.id!==placement.componentSegmentId ? seg :
        {...seg,meta:{...seg.meta,rigid:true,customRigidName:name,massKg:mass,massSource:'manual',faceToFaceMm:lengthMm,installedLengthSource:'manual'}}) };
    }
    if (draft.row) {
      const bind = assignCatalogRowToSegment(placement.doc, placement.componentSegmentId, draft.row, { cascade: false, pipeRows: iso.catalog.pipeRows });
      if (!bind.ok) return bind;
      const old = placement.doc.segments.find(s => s.id === placement.componentSegmentId);
      if (old.diameter > 0 && Math.abs(old.diameter - bind.patch.odMm) > Math.max(1, old.diameter * 0.01)) {
        return { ok: false, error: `Catalogue OD ${bind.patch.odMm} mm does not match connected pipe OD ${old.diameter} mm.` };
      }
      const segments = draft.kind==='valveFlange' && old.diameter>0 && old.thickness>0 ? bind.doc.segments.map(seg=>{
        if (seg.id!==old.id) return seg;
        const { diameter,thickness } = old;
        const meta = { ...seg.meta, od_mm:diameter, wall_mm:thickness, pipe:{...old.meta?.pipe,od_mm:diameter,wall_mm:thickness} };
        if (old.meta?.schedule) meta.schedule = old.meta.schedule;
        meta.sectionBasis = old.meta?.sectionBasis ?? 'inherited';
        return {...seg,diameter,thickness,meta};
      }) : bind.doc.segments;
      placement.doc = { ...bind.doc, segments, activeDefaults: base.activeDefaults, history: pushIsoHistory(base).history };
      if (draft.trimNodeId && draft.type!=='RIGID' && (draft.type!=='REDUCER' || old.startNodeId===draft.trimNodeId)) {
        const adjacent=base.segments.filter(s=>s.id!==draft.segmentId &&
          (s.startNodeId===draft.trimNodeId || s.endNodeId===draft.trimNodeId));
        const mismatch=adjacent.find(s=>{
          const od=s.endNodeId===draft.trimNodeId?s.meta?.outletOdMm ?? s.diameter:s.diameter;
          return od>0 && Math.abs(od-bind.patch.odMm)>Math.max(1,od*.01);
        });
        if (mismatch) return {ok:false,error:'The fitting does not match the pipe size at '+draft.trimNodeId+' on '+mismatch.id+'.'};
      }
      if (draft.type === 'REDUCER') {
        const checked = checkReducerOutlet(placement, base, old, bind.patch, draft.segmentId);
        if (!checked.ok) return checked;
        placement.doc = checked.doc;
      }
    }
    return { ok: true, lengthMm, ...placement };
  } catch (error) {
    return { ok: false, lengthMm, error: error.message };
  }
}
