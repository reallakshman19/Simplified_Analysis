/** Automatic downstream property & wall-thickness propagation across connected 3D iso routes. */

import { isoMaterialEdit } from './isoMaterialLibrary.js';
import { pushIsoHistory } from './isoRouteModel.js';

const PROCESS_KEYS = Object.freeze([
  'tOperate', 'tInstall', 'internalMPa', 'externalMPa', 'axialBasis', 'service',
  'fluidDensityKgM3', 'insulationMm', 'insulationDensityKgM3',
  'corrosionMm', 'millTolerance',
  'densityKgM3', 'allowableMPa',
  'qualityFactor', 'weldStrengthFactor', 'coefficientY',
  'source', 'codeEdition', 'coldAllowableMPa', 'hotAllowableMPa', 'hot2AllowableMPa', 'caseAllowableSource', 'scMaterialId',
]);

function applySectionToSegment(seg, sectionPatch, preserveCatalogIfTypeDiffers = false) {
  let next = structuredClone(seg);
  next.meta = { ...(next.meta ?? {}) };
  if (sectionPatch.odMm != null) {
    next.diameter = sectionPatch.odMm;
    next.meta.od_mm = sectionPatch.odMm;
    next.meta.pipe = { ...(next.meta.pipe ?? {}), od_mm: sectionPatch.odMm };
  }
  if (sectionPatch.wallMm != null) {
    next.thickness = sectionPatch.wallMm;
    next.meta.wall_mm = sectionPatch.wallMm;
    next.meta.pipe = { ...(next.meta.pipe ?? {}), wall_mm: sectionPatch.wallMm };
  }
  if (sectionPatch.schedule !== undefined) next.meta.schedule = sectionPatch.schedule;
  if (sectionPatch.odMm != null && sectionPatch.wallMm != null) {
    const sameType = next.type === sectionPatch.sourceType || !preserveCatalogIfTypeDiffers;
    next.meta.sectionBasis = sectionPatch.catalogRowId ? (sameType ? sectionPatch.sectionBasis ?? 'catalogue' : 'inherited') : 'user';
    delete next.meta.sectionUnavailable;
    const resized=seg.diameter!==sectionPatch.odMm || seg.thickness!==sectionPatch.wallMm;
    if (!sectionPatch.catalogRowId && next.type==='PIPE' && resized) delete next.meta.massKgPerM;
  }
  if (sectionPatch.material != null) {
    next.material = sectionPatch.material;
    delete next.meta.materialInheritedFromId;
    next.meta.materialBasis = sectionPatch.catalogRowId ? 'catalogue' : 'user';
    if (sectionPatch.material!==seg.material) next=isoMaterialEdit(next,sectionPatch.material);
    if (sectionPatch.catalogRowId) next.meta.materialBasis='catalogue';
  }
  if (sectionPatch.catalogRowId !== undefined) {
    if (!preserveCatalogIfTypeDiffers || next.type === sectionPatch.sourceType) {
      next.meta.catalogRowId = sectionPatch.catalogRowId;
    } else if (sectionPatch.odMm != null && seg.diameter !== sectionPatch.odMm) {
      delete next.meta.catalogRowId;
    }
  }
  if (next.type==='PIPE') {
    if (sectionPatch.weightKgPerM!=null) next.meta.massKgPerM=sectionPatch.weightKgPerM;
    else if (sectionPatch.sourceType==='PIPE' && sectionPatch.catalogRowId) delete next.meta.massKgPerM;
  }
  if (sectionPatch.outletOdMm != null && next.type === 'REDUCER') next.meta.outletOdMm = sectionPatch.outletOdMm;
  if (sectionPatch.outletWallMm != null && next.type === 'REDUCER') next.meta.outletWallMm = sectionPatch.outletWallMm;
  if (sectionPatch.componentMeta && !preserveCatalogIfTypeDiffers) {
    Object.assign(next.meta, sectionPatch.componentMeta);
  }
  return next;
}

function applyProcessToSegment(seg, processPatch) {
  const next = structuredClone(seg);
  next.meta = { ...(next.meta ?? {}) };
  for (const key of PROCESS_KEYS) {
    if (Object.hasOwn(processPatch, key)) {
      const val = processPatch[key];
      if (val === null || val === undefined || val === '') delete next.meta[key];
      else next.meta[key] = val;
    }
  }
  if (Object.hasOwn(processPatch,'allowableMPa') && processPatch.allowableMPa !== seg.meta?.allowableMPa) next.meta.allowableBasis = 'user';
  if (processPatch.scMaterialId) {
    next.meta.scMaterialBasis = Object.hasOwn(processPatch,'material')
      ? isoMaterialEdit(next,processPatch.material).material : processPatch.scMaterialBasis;
  }
  if (Object.hasOwn(processPatch, 'material')) return isoMaterialEdit(next,processPatch.material);
  return next;
}

/**
 * Propagate section geometry (OD, wall thickness, schedule, material) and/or process
 * properties automatically downstream from sourceSegmentId.
 */
export function propagateSegmentProperties(
  doc,
  sourceSegmentId,
  { sectionPatch = null, processPatch = null, cascade = true, outletOnly = false } = {},
) {
  const sourceIdx = doc.segments.findIndex((s) => s.id === sourceSegmentId);
  if (sourceIdx < 0) throw Error(`Segment not found: ${sourceSegmentId}`);

  const base = pushIsoHistory(doc);
  const segMap = new Map(base.segments.map((s) => [s.id, structuredClone(s)]));
  const outgoingByNode = new Map();
  for (const s of base.segments) {
    if (!outgoingByNode.has(s.startNodeId)) outgoingByNode.set(s.startNodeId, []);
    outgoingByNode.get(s.startNodeId).push(s.id);
  }

  let sourceSeg = segMap.get(sourceSegmentId);
  if (sectionPatch && !outletOnly) {
    sourceSeg = applySectionToSegment(sourceSeg, { ...sectionPatch, sourceType: sourceSeg.type }, false);
  } else if (sectionPatch && outletOnly && sourceSeg.type === 'REDUCER') {
    sourceSeg.meta = {
      ...(sourceSeg.meta ?? {}),
      ...(sectionPatch.odMm != null ? { outletOdMm: sectionPatch.odMm } : {}),
      ...(sectionPatch.wallMm != null ? { outletWallMm: sectionPatch.wallMm } : {}),
    };
  }
  if (processPatch) sourceSeg = applyProcessToSegment(sourceSeg, processPatch);
  segMap.set(sourceSegmentId, sourceSeg);

  const updatedSegmentIds = [sourceSegmentId];
  const sectionUpdatedIds = sectionPatch ? [sourceSegmentId] : [];
  const processUpdatedIds = processPatch ? [sourceSegmentId] : [];
  const stoppedReducerIds = [];
  const skippedLockedIds = [];

  if (cascade !== false) {
    const startSection = sectionPatch
      ? {
          odMm: sourceSeg.type === 'REDUCER' ? (sourceSeg.meta?.outletOdMm ?? sectionPatch.odMm) : sectionPatch.odMm,
          wallMm: sourceSeg.type === 'REDUCER' ? (sourceSeg.meta?.outletWallMm ?? sectionPatch.wallMm) : sectionPatch.wallMm,
          schedule: sectionPatch.schedule,
          material: sectionPatch.material,
          catalogRowId: sourceSeg.type === 'REDUCER' ? undefined : sectionPatch.catalogRowId,
          weightKgPerM: sectionPatch.weightKgPerM,
          sourceType: sourceSeg.type,
        }
      : null;

    const visited = new Set([sourceSegmentId]);
    const queue = [{ seg: sourceSeg, activeSection: startSection }];

    while (queue.length) {
      const { seg, activeSection } = queue.shift();
      const nextIds = outgoingByNode.get(seg.endNodeId) ?? [];
      for (const nextId of nextIds) {
        if (visited.has(nextId)) continue;
        visited.add(nextId);

        let target = segMap.get(nextId);
        if (!target) continue;
        if (target.meta?.manualLock === true) {
          skippedLockedIds.push(nextId);
          continue;
        }

        let nextSectionToCarry = activeSection;
        let touched = false;

        if (activeSection && (activeSection.odMm != null || activeSection.wallMm != null || activeSection.material != null)) {
          target = applySectionToSegment(target, activeSection, true);
          sectionUpdatedIds.push(nextId);
          touched = true;
          if (target.type === 'REDUCER' && target.meta?.outletOdMm > 0 && target.meta.outletOdMm !== activeSection.odMm) {
            stoppedReducerIds.push(nextId);
            nextSectionToCarry = null;
          }
        }
        if (processPatch && Object.keys(processPatch).length) {
          target = applyProcessToSegment(target, processPatch);
          processUpdatedIds.push(nextId);
          touched = true;
        }

        segMap.set(nextId, target);
        if (touched) updatedSegmentIds.push(nextId);
        queue.push({ seg: target, activeSection: nextSectionToCarry });
      }
    }
  }

  const nextDefaults = structuredClone(base.activeDefaults ?? {});
  if (sectionPatch && !outletOnly) {
    if (sectionPatch.odMm != null) nextDefaults.diameter = sectionPatch.odMm;
    if (sectionPatch.wallMm != null) nextDefaults.thickness = sectionPatch.wallMm;
    if (sectionPatch.schedule !== undefined) nextDefaults.schedule = sectionPatch.schedule;
    if (sectionPatch.material) nextDefaults.material = sectionPatch.material;
    if (sourceSeg.type === 'PIPE' && sectionPatch.catalogRowId !== undefined) nextDefaults.catalogRowId = sectionPatch.catalogRowId;
  }
  if (processPatch) {
    nextDefaults.process = { ...(nextDefaults.process ?? {}), ...processPatch };
  }

  return {
    doc: {
      ...base,
      segments: base.segments.map((s) => segMap.get(s.id)),
      activeDefaults: nextDefaults,
    },
    updatedSegmentIds,
    sectionUpdatedIds,
    processUpdatedIds,
    stoppedReducerIds,
    skippedLockedIds,
  };
}
