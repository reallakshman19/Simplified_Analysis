import { readIsoCatalogMeasure } from './isoCatalogDimensions.js';
import { isoLineNo } from './isoDesignations.js';

const massFields=['massOwnerId','massOwnerSpec','massScope','massKg','weightKg','massKgPerM','weightKgPerM',
  'massBasis','massSource','massSourceRow','massWeightKey','massDistribution','sourceComponentId','sourceSegmentId'];
const schedule=value=>String(value??'').trim().toUpperCase().replace(/^SCH\s*/, '');
const nps=value=>String(value??'').trim().replace(/["']/g,'');

export function isoTeeMassMeta(base,owner,massKg,role) {
  const meta={...base};
  for (const field of massFields) delete meta[field];
  meta.massOwnerId=owner;
  if (role==='EP1' && Number.isFinite(massKg) && massKg>=0) meta.massOwnerSpec={massKg};
  return meta;
}

export function isoTeeSizeRow(row) {
  const [run,branch]=String(row?.nps??'').split(/[x×]/i).map(part=>part.trim());
  return branch?{...row,largeNps:row.largeNps??run,smallNps:row.smallNps??branch}:row;
}

export function isoFittingHasAttachedInputs(doc,node) {
  const m=node.meta??{};
  return Boolean(m.equipmentLoads?.length || m.loads || m.movement || m.equipmentJoint || m.flangeJoint ||
    m.unresolvedSourceGap || m.pointMassKg || m.massKg || m.inertiaKgMm2 || doc.caseInputs?.OPE2?.nodeOverrides?.[node.id]);
}

export function checkIsoTeeSections(doc,node,ordered,row,patch,newBranchId,pipeRows) {
  if (doc.sourceMap) return 'New tee geometry requires a native sketch to preserve the imported source fitting identities.';
  if (isoFittingHasAttachedInputs(doc,node) || ordered.some(({ray:{seg}})=>seg.type!=='PIPE'||seg.meta?.arc||seg.meta?.manualLock)) {
    return 'Select three unlocked straight pipes at a junction without attached loads or equipment.';
  }
  const [a,b]=ordered.map(item=>item.ray.seg);
  if (isoLineNo(a)!==isoLineNo(b)) return 'The header Line No changes here. Confirm the fitting owner first.';
  const reducing=String(row.subtype??'').toUpperCase().includes('REDUC') ||
    Boolean(row.smallNps && String(row.smallNps)!==String(row.largeNps??row.nps));
  if (reducing && (!(patch.outletOdMm>0) || !(patch.outletWallMm>0) || patch.outletOdMm>=patch.odMm)) {
    return 'Choose a reducing tee with verified branch OD and wall thickness.';
  }
  if (reducing && !verifiedBranchSection(row,patch,pipeRows)) {
    return 'This reducing tee has no verified branch section for the selected schedule.';
  }
  for (const {ray:{seg},port} of ordered) {
    if (seg.id===newBranchId) continue;
    const branch=port==='BP', od=branch?patch.outletOdMm??patch.odMm:patch.odMm;
    if (!(seg.diameter>0 && seg.thickness>0 && 2*seg.thickness<seg.diameter) || Math.abs(seg.diameter-od)>1) {
      return (branch?'The branch':'Both run pipes')+' must have a known section and match the tee OD.';
    }
  }
  return null;
}

function verifiedBranchSection(row,patch,pipeRows) {
  const direct=readIsoCatalogMeasure(row,['outletOdMm','branchOdMm','smallEndOdMm'])!=null &&
    readIsoCatalogMeasure(row,['outletWallMm','branchWallMm'])!=null;
  if (direct) return true;
  const sch=schedule(row.smallSchedule??row.largeSchedule??row.schedule);
  return Boolean(sch && pipeRows.some(pipe=>!pipe.catalogIdentityConflict && nps(pipe.nps)===nps(row.smallNps) &&
    schedule(pipe.schedule)===sch && readIsoCatalogMeasure(pipe,['odMm','od_mm'])===patch.outletOdMm &&
    readIsoCatalogMeasure(pipe,['wallMm','wall_mm'])===patch.outletWallMm));
}

export function isoTeeTakeouts(row) {
  const run=readIsoCatalogMeasure(row,['centerToEndMm','c2eMm','c2e_mm']);
  const branch=readIsoCatalogMeasure(row,['branchCenterToEndMm','branchC2eMm','branchC2e_mm']);
  const reducing=String(row.subtype??'').toUpperCase().includes('REDUC') ||
    Boolean(row.smallNps && String(row.smallNps)!==String(row.largeNps??row.nps));
  return {run,branch:branch??(reducing?null:run)};
}
