/** Pure auto-fitting engine: 1.5D/1.0D circular corner elbows & Welding Tee vs Weldolet branching. */

import { pushIsoHistory } from './isoRouteModel.js';
import { isRigidIsoSegment } from './isoGeometryActions.js';
import { classifyTeeMainBranch } from './isoTopology.js';

const cloneData = (v) => structuredClone(v);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const xyz = (n) => [n.x, n.y, n.z];
const unrestrained = (n) => n && (!n.restraint || n.restraint === 'FREE') && (!n.meta?.isoSupport || n.meta.isoSupport.preset === 'FREE')
  && !n.meta?.contacts?.length && !n.meta?.springs;

const STD_OD_TO_NPS = [
  [21.3, 0.5], [26.7, 0.75], [33.4, 1], [42.2, 1.25], [48.3, 1.5], [60.3, 2],
  [73.0, 2.5], [88.9, 3], [101.6, 3.5], [114.3, 4], [141.3, 5], [168.3, 6],
  [219.1, 8], [273.1, 10], [323.9, 12], [355.6, 14], [406.4, 16], [457.2, 18], [508.0, 20], [609.6, 24],
];

function parseNpsNumber(raw) {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  const s = String(raw).split(/[x×]/i)[0].replace(/["']/g, '').trim();
  const mix = /^(\d+)\s*[+\s-]\s*(\d+)\/(\d+)$/.exec(s);
  if (mix) return Number(mix[1]) + Number(mix[2]) / Number(mix[3]);
  const frac = /^(\d+)\/(\d+)$/.exec(s);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Infer nominal pipe size (inches) from segment metadata, PipeSpec catalog, or OD lookup. */
export function inferNominalSizeIn(seg, pipeRows = []) {
  const fromMeta = parseNpsNumber(seg?.meta?.component?.nps ?? seg?.meta?.nps);
  if (fromMeta) return fromMeta;
  const od = Number(seg?.meta?.pipe?.od_mm ?? seg?.diameter);
  if (!(od > 0)) return null;
  for (const r of pipeRows ?? []) {
    const rOd = Number(r.odMm ?? r.dimensions?.odMm?.value);
    if (rOd > 0 && Math.abs(rOd - od) <= Math.max(2.5, od * 0.04)) {
      const n = parseNpsNumber(r.nps);
      if (n) return n;
    }
  }
  const hit = STD_OD_TO_NPS.find(([stdOd]) => Math.abs(stdOd - od) <= Math.max(2.5, od * 0.04));
  return hit ? hit[1] : od / 25.4;
}

export function resolveElbowRadiusMm(seg, { ratioD = 1.5, pipeRows = [] } = {}) {
  const rD = ratioD === 1 || ratioD === 1.0 ? 1.0 : 1.5;
  const nps = inferNominalSizeIn(seg, pipeRows) ?? 8;
  const od = Number(seg?.meta?.pipe?.od_mm ?? seg?.diameter ?? 0);
  return Math.max(rD * nps * 25.4, od > 0 ? od * 0.65 : 0);
}

/** Automatically carve a true circular-arc 1.5D/1.0D ELBOW at cornerNodeId when legs permit. */
export function autoCarveCornerElbow(doc, cornerNodeId, { ratioD = 1.5, pipeRows = [], atomic = false, radiusMm, ownerSegmentId } = {}) {
  const corner = doc.nodes.find((n) => n.id === cornerNodeId);
  if (!unrestrained(corner)) return { ok: false, skipped: true, reason: 'Corner restrained or missing.', doc };
  const inc = doc.segments.filter((s) => s.startNodeId === cornerNodeId || s.endNodeId === cornerNodeId);
  if (inc.length !== 2 || inc.some((s) => String(s.type).toUpperCase() !== 'PIPE' || isRigidIsoSegment(s))) {
    return { ok: false, skipped: true, reason: 'Auto-elbow requires 2 straight PIPE legs.', doc };
  }
  const [segA, segB] = inc[1].id===ownerSegmentId?[inc[1],inc[0]]:inc;
  const nA = doc.nodes.find((n) => n.id === (segA.startNodeId === cornerNodeId ? segA.endNodeId : segA.startNodeId));
  const nB = doc.nodes.find((n) => n.id === (segB.startNodeId === cornerNodeId ? segB.endNodeId : segB.startNodeId));
  if (!nA || !nB) return { ok: false, skipped: true, reason: 'Endpoint missing.', doc };

  const vC = xyz(corner), vecA = sub(xyz(nA), vC), vecB = sub(xyz(nB), vC);
  const La = norm(vecA), Lb = norm(vecB);
  if (La <= 1e-3 || Lb <= 1e-3) return { ok: false, skipped: true, reason: 'Zero-length leg.', doc };
  const uBackA = scale(vecA, 1 / La), dirOut = scale(vecB, 1 / Lb), dirIn = scale(uBackA, -1);
  const cosTurn = Math.max(-1, Math.min(1, dot(dirIn, dirOut)));
  const theta = Math.acos(cosTurn);
  if (theta <= (5 * Math.PI) / 180 || theta >= (175 * Math.PI) / 180) {
    return { ok: false, skipped: true, reason: 'Legs collinear or reversed (<5 deg turn).', doc };
  }

  const R = radiusMm ?? resolveElbowRadiusMm(segA, { ratioD, pipeRows });
  const tDist = cosTurn === 0 ? R : R * Math.tan(theta / 2);
  const remaining=radiusMm==null?2:.002;
  if (La <= tDist + remaining || Lb <= tDist + remaining) {
    return { ok: false, skipped: true, reason: `Leg shorter than ${ratioD}D tangent (${Math.round(tDist)} mm).`, doc };
  }

  const crossVec = cross(dirIn, dirOut), cn = norm(crossVec);
  if (cn <= 1e-8) return { ok: false, skipped: true, reason: 'Degenerate bend plane.', doc };
  const normal = scale(crossVec, 1 / cn);
  const arr = add(vC, scale(uBackA, tDist));
  const centerMm = add(arr, scale(cross(normal, dirIn), R));
  const dep = add(vC, scale(dirOut, tDist));

  const base = atomic ? cloneData(doc) : pushIsoHistory(doc);
  let nextN = base.nextNodeSeq, nextS = base.nextSegSeq;
  const depId = `N${nextN++}`, bendId = `S${nextS++}`;

  const nodes = base.nodes.map((n) => (n.id === cornerNodeId ? {
    ...n, x: arr[0], y: arr[1], z: arr[2], meta: { ...n.meta, fittingKind: 'ELBOW_PORT' },
  } : n));
  nodes.push({ id: depId, x: dep[0], y: dep[1], z: dep[2], meta: { fittingKind: 'ELBOW_PORT' } });

  const segments = base.segments.map((s) => (s.id === segB.id
    ? { ...s, [s.startNodeId === cornerNodeId ? 'startNodeId' : 'endNodeId']: depId }
    : s));
  const m = cloneData(segA.meta ?? {});
  delete m.manualLock;
  delete m.bendPressureCorrection;
  const bendSeg = {
    id: bendId, startNodeId: cornerNodeId, endNodeId: depId, type: 'ELBOW',
    diameter: segA.diameter ?? null, thickness: segA.thickness ?? null, material: segA.material ?? null,
    meta: {
      ...m,
      arc: { centerMm, normal, sweepRad: theta },
      bendRadiusMm: R,
      ratioD,
      c2eMm: tDist,
      bendFactorMethod: 'B31J2017_UNFLANGED_90',
      fittingKind: 'ELBOW',
    },
  };
  const idxB = segments.findIndex((s) => s.id === segB.id);
  if (idxB >= 0) segments.splice(idxB, 0, bendSeg);
  else segments.push(bendSeg);
  return { ok: true, carvedSegmentId: bendId, radiusMm: R, doc: { ...base, nextNodeSeq: nextN, nextSegSeq: nextS, nodes, segments } };
}

/** Auto-classify a 3-way branch junction into WELDING_TEE vs WELDOLET (branch NPS <= 0.5*header NPS or OLET tool). */
export function autoClassifyAndFitBranch(doc, nodeId, { preferOlet = null, drawType = 'PIPE', pipeRows = [], atomic = false } = {}) {
  const cls = classifyTeeMainBranch(doc, nodeId);
  if (!cls.ok || cls.colinearity < 0.98) return { ok: false, skipped: true, reason: 'Requires collinear run + branch.', doc };
  const hSeg = cls.main[0], bSeg = cls.branch;
  const hNps = inferNominalSizeIn(hSeg, pipeRows) ?? 8;
  const bNps = inferNominalSizeIn(bSeg, pipeRows) ?? hNps;
  const tool = String(drawType ?? 'PIPE').toUpperCase();
  const branchKind = preferOlet === true || tool === 'OLET' ? 'WELDOLET'
    : preferOlet === false || tool === 'TEE' ? 'WELDING_TEE'
    : bNps <= hNps * 0.5 ? 'WELDOLET' : 'WELDING_TEE';

  const base = atomic ? cloneData(doc) : pushIsoHistory(doc);
  const nodes = base.nodes.map((n) => (n.id === nodeId ? {
    ...n,
    meta: {
      ...n.meta,
      fittingKind: branchKind === 'WELDOLET' ? 'OLET' : 'TEE',
      branchFitting: { kind: branchKind, headerNps: hNps, branchNps: bNps, branchSegmentId: bSeg.id, headerSegmentIds: cls.main.map((s) => s.id), sifMethod: 'B31J_TEE' },
    },
  } : n));
  const segments = base.segments.map((s) => (s.id === bSeg.id
    ? { ...s, type: branchKind === 'WELDOLET' && tool === 'OLET' ? 'OLET' : s.type, meta: { ...s.meta, branchType: branchKind, teeSifType: branchKind } }
    : s));
  return { ok: true, branchKind, headerNps: hNps, branchNps: bNps, doc: { ...base, nodes, segments } };
}

/** Toggle a 3-way branch junction explicitly between WELDING_TEE and WELDOLET. */
export function toggleBranchFittingKind(doc, nodeId, pipeRows = []) {
  const node = doc.nodes.find((n) => n.id === nodeId);
  const nextPreferOlet = String(node?.meta?.fittingKind ?? '').toUpperCase() !== 'OLET';
  return autoClassifyAndFitBranch(doc, nodeId, { preferOlet: nextPreferOlet, pipeRows, atomic: false });
}

/** Apply auto-fitting (1.5D elbow on turning corners, Tee/Weldolet on 3-way branches) at junctionNodeId. */
export function applyAutoFittingsAtNode(doc, junctionNodeId, { autoFittings = true, ratioD = 1.5, drawType = 'PIPE', pipeRows = [] } = {}) {
  if (!autoFittings || !junctionNodeId) return { ok: true, kind: null, doc };
  const deg = doc.segments.filter((s) => s.startNodeId === junctionNodeId || s.endNodeId === junctionNodeId).length;
  if (deg === 2) {
    const res = autoCarveCornerElbow(doc, junctionNodeId, { ratioD, pipeRows, atomic: true });
    return res.ok ? { ...res, kind: 'ELBOW' } : { ok: true, kind: null, skippedReason: res.reason, doc };
  }
  if (deg === 3) {
    const res = autoClassifyAndFitBranch(doc, junctionNodeId, { drawType, pipeRows, atomic: true });
    return res.ok ? { ...res, kind: res.branchKind } : { ok: true, kind: null, skippedReason: res.reason, doc };
  }
  return { ok: true, kind: null, doc };
}
