import { createDiagnostic, SEVERITY } from './ruleEngine.js';
import {modelRestraint} from '../engine/frame/supportPresets.js';

export const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const isPos = (v) => isFiniteNum(v) && v > 0;
export const isNonNeg = (v) => isFiniteNum(v) && v >= 0;

export function readFinite(v) {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function checkEffectiveWall({ odMm, wallMm, corrosionMm = 0, millTolerancePct = 0, entityId = '?' } = {}) {
  const od = readFinite(odMm);
  const wt = readFinite(wallMm);
  const ca = readFinite(corrosionMm ?? 0);
  const mill = readFinite(millTolerancePct ?? 0);

  if (!isPos(od) || !isPos(wt) || 2 * wt >= od) {
    return [createDiagnostic({
      code: od === null || wt === null ? 'MISSING_PIPE_SECTION' : 'INVALID_PIPE_SECTION',
      severity: SEVERITY.ERROR,
      entityId,
      message: `${entityId}: positive OD and wall thickness < OD/2 required.`,
    })];
  }
  if (!isNonNeg(ca) || !isNonNeg(mill) || mill >= 100) {
    return [createDiagnostic({
      code: 'WALL_ALLOWANCES_INVALID',
      severity: SEVERITY.ERROR,
      entityId,
      message: `${entityId}: corrosion allowance >= 0 and 0 <= mill tolerance < 100 required.`,
    })];
  }
  const tEff = wt * (1 - mill / 100) - ca;
  if (!isPos(tEff) || 2 * tEff >= od) {
    return [createDiagnostic({
      code: 'EFFECTIVE_WALL_NON_POSITIVE',
      severity: SEVERITY.ERROR,
      entityId,
      message: `${entityId}: effective wall (${tEff.toFixed(3)} mm) <= 0 after corrosion/mill reductions.`,
      remediationHint: 'Increase nominal schedule or reduce corrosion/mill tolerance.',
    })];
  }
  return [];
}

export function checkSpatialModelPrereqs(geometry = {}, settings = {}) {
  const diags = [];
  if (geometry?.unit !== 'mm') {
    diags.push(createDiagnostic({
      code: 'UNIT_CONTRACT_VIOLATION',
      severity: SEVERITY.ERROR,
      message: `Canonical spatial geometry must declare unit='mm' (got '${geometry?.unit ?? 'none'}').`,
    }));
  }
  const nodes = geometry?.nodes || [];
  const segments = geometry?.segments || [];
  if (!nodes.length || !segments.length) {
    diags.push(createDiagnostic({
      code: 'EMPTY_FRAME_MODEL',
      severity: SEVERITY.ERROR,
      message: 'Frame model requires at least one segment and two nodes.',
    }));
    return diags;
  }

  const nodeIds = new Set();
  for (const n of nodes) {
    if (nodeIds.has(n.id)) {
      diags.push(createDiagnostic({ code: 'DUPLICATE_NODE_ID', severity: SEVERITY.ERROR, entityId: n.id, message: `Duplicate node ID ${n.id}.` }));
    }
    nodeIds.add(n.id);
    if (![n.x, n.y, n.z].every(isFiniteNum)) {
      diags.push(createDiagnostic({ code: 'NON_FINITE_COORDINATE', severity: SEVERITY.ERROR, entityId: n.id, message: `Node ${n.id} has non-finite coordinates.` }));
    }
  }

  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const segIds = new Set();
  for (const s of segments) {
    if (segIds.has(s.id)) {
      diags.push(createDiagnostic({ code: 'DUPLICATE_SEGMENT_ID', severity: SEVERITY.ERROR, entityId: s.id, message: `Duplicate segment ID ${s.id}.` }));
    }
    segIds.add(s.id);
    const a = nodeById.get(s.startNodeId);
    const b = nodeById.get(s.endNodeId);
    if (!a || !b) {
      diags.push(createDiagnostic({ code: 'DANGLING_SEGMENT_ENDPOINT', severity: SEVERITY.ERROR, entityId: s.id, message: `Segment ${s.id} references missing node.` }));
      continue;
    }
    if ([a.x, a.y, a.z, b.x, b.y, b.z].every(isFiniteNum) && Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) <= 0) {
      diags.push(createDiagnostic({ code: 'ZERO_LENGTH_MEMBER', severity: SEVERITY.ERROR, entityId: s.id, message: `Segment ${s.id} has zero geometric length.` }));
    }
  }

  const hasRestraint = nodes.some((n) => {
    const o = settings.nodeOverrides?.[n.id] || {};
    const r={...modelRestraint(n),...o.restraint};
    const sp = { ...n.meta?.springs, ...o.springs };
    return Object.values(r).some((v) => v === true) || Object.values(sp).some((v) => isPos(v)) || Boolean((o.contact??n.meta?.contact)&& (o.contact??n.meta?.contact).enabled!==false) || Boolean((o.contacts??n.meta?.contacts??[]).some(c=>c.enabled!==false)) || Boolean(settings.contacts?.some(c=>c.nodeId===n.id&&c.enabled!==false)) || Object.values({...n.meta?.movement,...o.movement}).some(isFiniteNum);
  });
  if (!hasRestraint && !settings.constraints?.length) {
    diags.push(createDiagnostic({
      code: 'UNRESTRAINED_MECHANISM',
      severity: SEVERITY.ERROR,
      message: 'Structural model has zero active translational/rotational restraints or springs (rigid-body mechanism).',
      remediationHint: 'Add at least one anchor or orthogonal support restraints.',
    }));
  }
  return diags;
}

export const BUILTIN_PRE_RULES = [
  {
    id: 'REQUIRE_UNITS_MM',
    stage: 'PRE_SOLVE',
    description: 'Require millimeter unit contract on canonical 3D geometry.',
    check: (ctx) => (ctx?.geometry?.unit === 'mm' ? [] : [createDiagnostic({
      code: 'UNIT_CONTRACT_VIOLATION', severity: SEVERITY.ERROR, message: 'Geometry unit must be mm.',
    })]),
  },
  {
    id: 'FINITE_NODES_SEGMENTS',
    stage: 'PRE_SOLVE',
    description: 'Validate spatial nodes, connectivity, non-zero lengths, and restraints.',
    check: (ctx) => checkSpatialModelPrereqs(ctx?.geometry, ctx?.settings),
  },
  {
    id: 'POSITIVE_EFFECTIVE_SECTION',
    stage: 'PRE_SOLVE',
    description: 'Validate every segment OD/wall/corrosion/mill allowance leaves positive section.',
    check: (ctx) => (ctx?.sections || []).flatMap((sec) => checkEffectiveWall(sec)),
  },
  {
    id: 'CHECK_BASIS_NO_FABRICATION',
    stage: 'PRE_SOLVE',
    description: 'Block UNAVAILABLE DB leaves unless explicit user override exists.',
    check: (ctx) => (ctx?.dataRequirements || []).filter((r) => r.missing).map((r) => createDiagnostic({
      code: r.code || 'MISSING_DATA',
      severity: SEVERITY.ERROR,
      entityId: r.entityId,
      message: r.message || `Missing catalog property for ${r.entityId}.`,
    })),
  },
];
