/** Physical corner/terminal PipeSpec fitting carvers (Elbow C2E, Tee run/branch, Cap / Blind). */
import { pushIsoHistory } from './isoRouteModel.js';
import { isRigidIsoSegment } from './isoGeometryActions.js';
import { extractSpecBindingFromRow } from './isoCatalogBinding.js';
import { classifyTeeMainBranch } from './isoTopology.js';
import { checkIsoTeeSections, isoTeeMassMeta, isoTeeSizeRow, isoTeeTakeouts } from './isoTeeAssembly.js';

const cloneData = (v) => structuredClone(v);
const roundMm = (v) => Math.round(v * 1000) / 1000;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const numAt = (row, keys) => {
  for (const k of keys) {
    const raw = row?.[k] ?? row?.dimensions?.[k];
    const v = Number(raw && typeof raw === 'object' ? raw.value : raw);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return null;
};

export const isIsoNodeUnrestrained = node => node && (!node.restraint || node.restraint === 'FREE') && (!node.meta?.isoSupport || node.meta.isoSupport.preset === 'FREE') && !node.meta?.contacts?.length
  && !Object.keys(node.meta?.springs ?? {}).length && !node.meta?.unresolvedSourceSpring;
const cleanNps = (v) => String(v ?? '').split(/[x×]/i)[0].trim().replace(/["']/g, '');

function checkSizeCompatibility(seg, row, specPatch) {
  const pipeOd = Number(seg?.meta?.pipe?.od_mm ?? seg?.diameter);
  if (Number.isFinite(pipeOd) && pipeOd > 0) {
    const tol = Math.max(4, pipeOd * 0.06);
    if (Math.abs(specPatch.odMm - pipeOd) > tol) {
      return { ok: false, error: `Fitting OD (${specPatch.odMm} mm) does not match connected pipe (${pipeOd} mm).` };
    }
  }
  const segNps = cleanNps(seg?.meta?.component?.nps ?? seg?.meta?.nps);
  const rowNps = cleanNps(row?.largeNps ?? row?.nps);
  if (segNps && rowNps && segNps !== rowNps) {
    return { ok: false, error: `Fitting NPS ${rowNps}" does not match connected pipe NPS ${segNps}".` };
  }
  return { ok: true };
}

function incidentRays(doc, nodeId) {
  const n = doc.nodes.find((x) => x.id === nodeId);
  if (!n) return null;
  const segs = doc.segments.filter((s) => s.startNodeId === nodeId || s.endNodeId === nodeId);
  const rays = segs.map((s) => {
    const otherId = s.startNodeId === nodeId ? s.endNodeId : s.startNodeId;
    const other = doc.nodes.find((x) => x.id === otherId);
    const L = other ? Math.hypot(other.x - n.x, other.y - n.y, other.z - n.z) : 0;
    const u = L > 1e-3 ? [(other.x - n.x) / L, (other.y - n.y) / L, (other.z - n.z) / L] : null;
    return { seg: s, L, u };
  });
  return rays.some((r) => !r.u || isRigidIsoSegment(r.seg)) ? null : { node: n, rays };
}

function makeFittingMeta(baseMeta, row, patch, basis, extra = {}) {
  return {
    ...cloneData(baseMeta ?? {}),
    pipe: { od_mm: patch.odMm, wall_mm: patch.wallMm },
    od_mm: patch.odMm,
    wall_mm: patch.wallMm,
    schedule: patch.schedule ?? baseMeta?.schedule,
    catalogRowId: row?.id ?? baseMeta?.catalogRowId,
    catalogFittingBasis: basis,
    ...extra,
  };
}

/** Carve exact catalog centerToEndMm tangent legs out of a 2-pipe orthogonal corner for an ELBOW. */
export function fitIsoElbowAtNode(doc, nodeId, row, { pipeRows = [], sourceSection = null } = {}) {
  const data = incidentRays(doc, nodeId);
  if (!data || !isIsoNodeUnrestrained(data.node) || data.rays.length !== 2) {
    return { ok: false, error: 'Select an unrestrained corner connecting exactly 2 straight pipes.' };
  }
  const c2e = numAt(row, ['centerToEndMm', 'c2eMm', 'c2e_mm']);
  if (!c2e) return { ok: false, error: 'Selected fitting lacks a positive centerToEndMm dimension.' };
  const [r0, r1] = data.rays;
  if (Math.abs(dot(r0.u, r1.u)) > 0.15) return { ok: false, error: 'Corner pipes must meet cleanly (~90°) to fit elbow C2E.' };
  if (r0.L - c2e <= 0.002 || r1.L - c2e <= 0.002) return { ok: false, error: `Both legs must exceed elbow C2E (${Number(c2e.toFixed(3))} mm) to retain straight pipe.` };

  // A measured source corner is geometry, not a catalogue fitting selection.
  // An unavailable source section must not prevent reconstructing its tangent geometry,
  // and is never substituted with a catalogue default.
  const spec = sourceSection ? { ok: true, patch: sourceSection } :
    extractSpecBindingFromRow(row, { fallbackOdMm: r0.seg.diameter, fallbackWallMm: r0.seg.thickness, pipeRows });
  if (!spec.ok) return spec;
  const sizeOk = sourceSection && sourceSection.odMm == null ? { ok: true } :
    checkSizeCompatibility(r0.seg, row, spec.patch);
  if (!sizeOk.ok) return sizeOk;

  const base = pushIsoHistory(doc);
  let nextN = doc.nextNodeSeq, nextS = doc.nextSegSeq;
  const v = [data.node.x, data.node.y, data.node.z];
  const arr = [roundMm(v[0] + r0.u[0] * c2e), roundMm(v[1] + r0.u[1] * c2e), roundMm(v[2] + r0.u[2] * c2e)];
  const dep = [roundMm(v[0] + r1.u[0] * c2e), roundMm(v[1] + r1.u[1] * c2e), roundMm(v[2] + r1.u[2] * c2e)];

  const depId = `N${nextN++}`, bendId = `S${nextS++}`;
  const nodes = base.nodes.map((n) => (n.id === nodeId ? { ...cloneData(n), x: arr[0], y: arr[1], z: arr[2], meta: { ...n.meta, fittingKind: 'ELBOW_PORT' } } : cloneData(n)));
  nodes.push({ id: depId, x: dep[0], y: dep[1], z: dep[2], meta: { fittingKind: 'ELBOW_PORT' } });

  const segments = base.segments.map((s) => (s.id === r1.seg.id ? { ...cloneData(s), [s.startNodeId === nodeId ? 'startNodeId' : 'endNodeId']: depId } : cloneData(s)));
  segments.push({
    id: bendId, startNodeId: nodeId, endNodeId: depId, type: 'ELBOW',
    diameter: spec.patch.odMm, thickness: spec.patch.wallMm, material: spec.patch.material ?? r0.seg.material,
    meta: makeFittingMeta(r0.seg.meta, row, spec.patch, sourceSection ? 'SOURCE_BEND_C2E' : 'CATALOGUE_BEND_C2E', {
      c2eMm: c2e, component: spec.patch.componentMeta,
      ...(sourceSection ? { sectionUnavailable: spec.patch.wallMm == null, catalogRowId: sourceSection.catalogRowId ?? null } : {}),
    }),
  });
  return { ok: true, doc: { ...base, nextNodeSeq: nextN, nextSegSeq: nextS, nodes, segments, selectedSegmentId: bendId, selectedNodeId: null }, fittedSegmentId: bendId };
}

/** Carve exact run C2E & branch C2E legs at an orthogonal 3-pipe TEE junction. */
export function fitIsoTeeAtNode(doc, nodeId, row, { pipeRows = [], newBranchId = null } = {}) {
  if (!row || row.catalogIdentityConflict) return {ok:false,error:'Choose a unique PipeSpec tee.'};
  const data = incidentRays(doc, nodeId);
  if (!data || !isIsoNodeUnrestrained(data.node) || data.rays.length !== 3) {
    return { ok: false, error: 'Select an unrestrained junction connecting 3 straight pipes.' };
  }
  const cls = classifyTeeMainBranch(doc, nodeId);
  if (!cls.ok || cls.colinearity < 0.99 || cls.mainDirs.some((d) => Math.abs(dot(d, cls.branchDir)) > 0.15)) {
    return { ok: false, error: 'Tee requires 2 collinear run pipes perpendicular to 1 branch pipe.' };
  }
  row=isoTeeSizeRow(row);
  const {run:runC2e,branch:brC2e}=isoTeeTakeouts(row);
  if (!runC2e || !brC2e) return { ok: false, error: 'Selected tee row lacks centerToEndMm / branchCenterToEndMm.' };

  const ordered = [cls.main[0], cls.main[1], cls.branch].map((seg, i) => ({
    ray: data.rays.find((r) => r.seg.id === seg.id),
    c2e: i < 2 ? runC2e : brC2e,
    port: ['EP1','EP2','BP'][i],
  }));
  if (ordered.some((o) => !o.ray || o.ray.L <= o.c2e + 1)) return { ok: false, error: 'Adjacent pipes must exceed Tee C2E distances.' };

  const spec = extractSpecBindingFromRow(row, { fallbackOdMm: ordered[0].ray.seg.diameter, fallbackWallMm: ordered[0].ray.seg.thickness, pipeRows });
  if (!spec.ok) return spec;
  const sizeOk = checkSizeCompatibility(ordered[0].ray.seg, row, spec.patch);
  if (!sizeOk.ok) return sizeOk;
  const error=checkIsoTeeSections(doc,data.node,ordered,row,spec.patch,newBranchId,pipeRows);
  if (error) return {ok:false,error};

  const base = pushIsoHistory(doc);
  let nextN = doc.nextNodeSeq, nextS = doc.nextSegSeq;
  const v = [data.node.x, data.node.y, data.node.z];
  const nodes = base.nodes.map((n) => (n.id === nodeId ? { ...cloneData(n), meta: { ...n.meta, fittingKind: 'TEE' } } : cloneData(n)));
  const segments = base.segments.map(cloneData);
  const teeIds = [];

  for (const { ray, c2e, port } of ordered) {
    const pid = `N${nextN++}`, lid = `S${nextS++}`;
    nodes.push({ id: pid, x: roundMm(v[0] + ray.u[0] * c2e), y: roundMm(v[1] + ray.u[1] * c2e), z: roundMm(v[2] + ray.u[2] * c2e), meta: { fittingKind: 'TEE_PORT' } });
    const targetSeg = segments.find((s) => s.id === ray.seg.id);
    if (targetSeg.startNodeId === nodeId) targetSeg.startNodeId = pid;
    else targetSeg.endNodeId = pid;
    const isBranch = port === 'BP';
    const d = isBranch && spec.patch.outletOdMm ? spec.patch.outletOdMm : spec.patch.odMm;
    const t = isBranch && spec.patch.outletWallMm ? spec.patch.outletWallMm : spec.patch.wallMm;
    segments.push({
      id: lid, startNodeId: nodeId, endNodeId: pid, type: 'TEE', diameter: d, thickness: t, material: spec.patch.material ?? ray.seg.material,
      meta: makeFittingMeta(isoTeeMassMeta(ray.seg.meta,'ISO-TEE:'+nodeId,spec.patch.componentMeta.massKg,port),
        row,{...spec.patch,odMm:d,wallMm:t,schedule:isBranch?row.smallSchedule??spec.patch.schedule:spec.patch.schedule},'CATALOGUE_TEE_C2E',{
          teeRole:isBranch?'branch':'run',teePortRole:port,teeSectionVerified:true,c2eMm:c2e,subtype:row.subtype,
          component:spec.patch.componentMeta,
        }),
    });
    teeIds.push(lid);
  }
  return { ok: true, doc: { ...base, nextNodeSeq: nextN, nextSegSeq: nextS, nodes, segments, selectedNodeId: nodeId, selectedSegmentId: null }, fittedSegmentIds: teeIds };
}

/** Carve an exact end CAP or BLIND FLANGE segment onto a 1-pipe terminal node. */
export function fitIsoTerminalAtNode(doc, nodeId, row, { kind = 'CAP', variant = 'E', pipeRows = [] } = {}) {
  const data = incidentRays(doc, nodeId);
  if (!data || !isIsoNodeUnrestrained(data.node) || data.rays.length !== 1) {
    return { ok: false, error: 'Select an unrestrained free terminal connected to 1 straight pipe.' };
  }
  const ray = data.rays[0];
  const extMm = kind === 'FLANGE_BLIND'
    ? numAt(row, ['flangeThicknessMm', 'overallLengthMm', 'faceToFaceMm'])
    : numAt(row, variant === 'E1' ? ['overCapE1Mm', 'overCapMm'] : ['overCapMm', 'overCapE1Mm', 'overallLengthMm']);
  if (!extMm || ray.L <= extMm + 1) return { ok: false, error: `Terminal pipe (${Math.round(ray.L)} mm) must exceed cap/blind length.` };

  const spec = extractSpecBindingFromRow(row, { fallbackOdMm: ray.seg.diameter, fallbackWallMm: ray.seg.thickness, pipeRows });
  if (!spec.ok) return spec;
  const sizeOk = checkSizeCompatibility(ray.seg, row, spec.patch);
  if (!sizeOk.ok) return sizeOk;

  const base = pushIsoHistory(doc);
  let nextN = doc.nextNodeSeq, nextS = doc.nextSegSeq;
  const weldId = `N${nextN++}`, termId = `S${nextS++}`, v = [data.node.x, data.node.y, data.node.z];
  const nodes = [...base.nodes.map(cloneData), { id: weldId, x: roundMm(v[0] + ray.u[0] * extMm), y: roundMm(v[1] + ray.u[1] * extMm), z: roundMm(v[2] + ray.u[2] * extMm), meta: {} }];
  const segments = base.segments.map((s) => (s.id === ray.seg.id ? { ...cloneData(s), [s.startNodeId === nodeId ? 'startNodeId' : 'endNodeId']: weldId } : cloneData(s)));
  const segType = kind === 'FLANGE_BLIND' ? 'FLANGE' : 'ELBOW';
  segments.push({
    id: termId, startNodeId: weldId, endNodeId: nodeId, type: segType,
    diameter: spec.patch.odMm, thickness: spec.patch.wallMm, material: spec.patch.material ?? ray.seg.material,
    meta: makeFittingMeta(ray.seg.meta, row, spec.patch, `CATALOGUE_${kind}`, { terminalKind: kind, c2eMm: extMm, component: spec.patch.componentMeta }),
  });
  return { ok: true, doc: { ...base, nextNodeSeq: nextN, nextSegSeq: nextS, nodes, segments, selectedSegmentId: termId, selectedNodeId: null }, fittedSegmentId: termId };
}
