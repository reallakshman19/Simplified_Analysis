/** Double-tap tangent-aware support assignment & unilateral contact preset resolver. */

import { pushIsoHistory } from './isoRouteModel.js';
import { ISO_VERTICAL_SUPPORT_PRESETS, isoVerticalSupport } from './isoVerticalSupport.js';
import { defaultSupportClearances, resolveSupportClearances } from './isoSupportClearances.js';

export const SUPPORT_PRESET_TYPES = Object.freeze([
  'FREE', 'ANCHOR', ...ISO_VERTICAL_SUPPORT_PRESETS, 'GUIDE', 'STOP', 'GUIDE_STOP', 'PIN', 'SPRING', 'FRICTION_SHOE',
]);

const numOrBlank = (v) => {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

/** Determine dominant connected pipe tangent axis at nodeId ('X' | 'Y' | 'Z'). */
export function resolveNodeDominantAxis(doc, nodeId) {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const center = byId.get(nodeId);
  if (!center) return 'X';
  let sx = 0, sy = 0, sz = 0;
  for (const s of doc.segments) {
    if (s.startNodeId !== nodeId && s.endNodeId !== nodeId) continue;
    const other = byId.get(s.startNodeId === nodeId ? s.endNodeId : s.startNodeId);
    if (!other) continue;
    sx += Math.abs(other.x - center.x);
    sy += Math.abs(other.y - center.y);
    sz += Math.abs(other.z - center.z);
  }
  if (sx >= sy && sx >= sz) return 'X';
  return sy >= sz ? 'Y' : 'Z';
}

/** Assign Double-Tap Support preset / spring / unilateral friction contact onto nodeId. */
export function applyNodeSupport(doc, nodeId, supportInput = {}) {
  const idx = doc.nodes.findIndex((n) => n.id === nodeId);
  if (idx < 0) return { ok: false, error: `Unknown node ${nodeId}.` };
  const kind = String(supportInput.preset ?? 'FREE').toUpperCase();
  if (!SUPPORT_PRESET_TYPES.includes(kind)) return { ok: false, error: `Unsupported preset ${kind}.` };

  const tangentAxis = ['X','Y','Z'].includes(supportInput.tangentAxis)?supportInput.tangentAxis:resolveNodeDominantAxis(doc, nodeId);
  const base = pushIsoHistory(doc);
  const node = structuredClone(base.nodes[idx]);
  const nextMeta = { ...(node.meta ?? {}) };
  delete nextMeta.restraint;
  delete nextMeta.springs;
  delete nextMeta.contacts;
  delete nextMeta.unresolvedSourceSpring;
  if (nextMeta.sketcherSupport?.restraint) {
    nextMeta.sketcherSupport = { ...nextMeta.sketcherSupport };
    delete nextMeta.sketcherSupport.restraint;
    if (!Object.keys(nextMeta.sketcherSupport).length) delete nextMeta.sketcherSupport;
  }

  let engineRestraint = 'FREE';
  let supportTag = kind;
  const vertical = isoVerticalSupport(kind);
  const sourceSupportId = supportInput.sourceSupportId ?? node.meta?.isoSupport?.sourceSupportId;
  const sourceVertical = isoVerticalSupport(node.meta?.isoSupport?.preset);
  const bearing = node.meta?.contacts?.find(c => c.axis === 'z');
  const restFriction = numOrBlank(supportInput.frictionCoefficient ?? bearing?.frictionCoefficient) ?? 0;
  if (sourceSupportId && (!vertical || sourceVertical && vertical.liftOff !== sourceVertical.liftOff
    || !Number.isFinite(restFriction) || restFriction < 0)) {
    return { ok:false, error:'An imported vertical restraint needs nonnegative friction and its original support type.' };
  }
  const sideFriction=supportInput.sideFriction ?? node.meta?.isoSupport?.sideFriction;
  const sourceVectors=supportInput.sourceVectors ?? node.meta?.isoSupport?.sourceVectors;
  let clearances;
  const inputClearances = supportInput.clearances ?? (sourceSupportId ? node.meta?.isoSupport?.clearances : undefined);
  if (inputClearances !== undefined || kind === 'GUIDE_STOP') {
    if (vertical?.liftOff && vertical.stop && tangentAxis === 'Z') return { ok:false, error:'An axial stop on a vertical pipe prevents lift-off. Use Hold down with a line stop.' };
    const stiffnessInput = supportInput.normalStiffnessNPerMm === undefined && sourceSupportId ? bearing?.normalStiffnessNPerMm : supportInput.normalStiffnessNPerMm;
    const normalStiffnessNPerMm = numOrBlank(stiffnessInput);
    if (normalStiffnessNPerMm !== null && !(normalStiffnessNPerMm > 0)) return { ok:false, error:'Normal stiffness must be positive.' };
    const resolved = resolveSupportClearances(kind, tangentAxis, inputClearances ?? defaultSupportClearances(kind,tangentAxis), {
      nodeId, sideFriction, normalStiffnessNPerMm, mappedRestFriction:sourceSupportId ? restFriction : null,
    });
    if (resolved.error) return { ok:false, error:resolved.error };
    clearances = resolved.clearances;
    nextMeta.sketcherSupport = { ...nextMeta.sketcherSupport, restraint:resolved.restraint };
    for(const vector of sourceVectors??[])resolved.contacts.push({...vector,nodeId,id:nodeId+':source:'+vector.role});
    if (resolved.contacts.length) nextMeta.contacts = resolved.contacts;
    supportTag = vertical?.label ?? `${kind}_${tangentAxis}`;
  } else if (vertical) {
    const axis = tangentAxis.toLowerCase();
    if (vertical.liftOff && vertical.stop && axis === 'z') return { ok:false, error:'An axial stop on a vertical pipe prevents lift-off. Use Hold down with a line stop.' };
    if (!vertical.liftOff) engineRestraint = 'VERTICAL';
    if (vertical.guide || vertical.stop) {
      const restraint = {};
      if (!vertical.liftOff) restraint.z = true;
      if (vertical.guide) for (const lateral of ['x','y']) if (lateral !== axis) restraint[lateral] = true;
      if (vertical.stop) restraint[axis] = true;
      nextMeta.sketcherSupport = { ...nextMeta.sketcherSupport, restraint };
    }
    if (vertical.liftOff) {
      const normalStiffnessNPerMm = numOrBlank(supportInput.normalStiffnessNPerMm);
      const gapMm = numOrBlank(supportInput.gapMm) ?? 0;
      if (!Number.isFinite(gapMm) || gapMm < 0 || (normalStiffnessNPerMm !== null && !(normalStiffnessNPerMm > 0))) {
        return { ok:false, error:'Rest requires a nonnegative gap and positive normal stiffness when entered.' };
      }
      nextMeta.contacts = [{ id:`${nodeId}:rest`, nodeId, axis:'z', sign:1, gapMm, frictionCoefficient:0,
        ...(normalStiffnessNPerMm !== null ? { normalStiffnessNPerMm } : {}) }];
    }
    supportTag = vertical.label;
  } else if (kind === 'ANCHOR' || kind === 'PIN') {
    engineRestraint = kind;
  } else if (kind === 'GUIDE' || kind === 'STOP') {
    engineRestraint = `${kind}_${tangentAxis}`;
    supportTag = engineRestraint;
  } else if (kind === 'SPRING') {
    const k = numOrBlank(supportInput.stiffnessNPerMm);
    if (!(k > 0)) return { ok: false, error: 'Spring support requires positive stiffness (N/mm).' };
    nextMeta.springs = { z: k };
    supportTag = `SPRING(${k} N/mm)`;
  } else if (kind === 'FRICTION_SHOE') {
    const mu = numOrBlank(supportInput.frictionCoefficient) ?? 0.3;
    const gapMm = numOrBlank(supportInput.gapMm) ?? 0;
    const kn = numOrBlank(supportInput.normalStiffnessNPerMm) ?? 50000;
    if (!Number.isFinite(mu) || !Number.isFinite(gapMm) || !(mu >= 0) || !(gapMm >= 0) || !(kn > 0)) {
      return { ok: false, error: 'Friction/Gap contact requires mu >= 0, gapMm >= 0, and stiffness > 0.' };
    }
    nextMeta.contacts = [{
      id: `${nodeId}:shoe`,
      nodeId,
      axis: 'z',
      // The shoe is below the pipe; compression lies in −Z, reaction is +Z.
      sign: 1,
      gapMm,
      frictionCoefficient: mu,
      normalStiffnessNPerMm: kn,
      ...(Number.isFinite(Number(supportInput.tangentialStiffnessNPerMm)) && Number(supportInput.tangentialStiffnessNPerMm) > 0
        ? { tangentialStiffnessNPerMm: Number(supportInput.tangentialStiffnessNPerMm) }
        : {}),
    }];
    supportTag = `SHOE(μ=${mu}, g=${gapMm})`;
  }

  nextMeta.isoSupport = {
    ...(sideFriction && Object.keys(sideFriction).length?{sideFriction}:{}),
    ...(sourceVectors?.length?{sourceVectors}:{}),
    preset: kind,
    tag: supportTag,
    tangentAxis,
    supportCatalogId: supportInput.supportCatalogId ?? null,
    supportLabel: supportInput.supportLabel ?? (sourceSupportId ? node.meta?.isoSupport?.supportLabel : null),
    ...(sourceSupportId ? { sourceSupportId } : {}),
    ...(clearances ? { clearances } : {}),
    ...(supportInput.unconfirmedGaps?.length ? { unconfirmedGaps:supportInput.unconfirmedGaps } : {}),
  };
  if (sourceSupportId) {
    const sides = clearances?.find(row => row.role === 'rest' && row.axis === 'Z');
    if (!Number.isFinite(sides?.neg) || (vertical.liftOff ? sides.pos !== 'free' : !Number.isFinite(sides.pos))) {
      return { ok:false, error:'Confirm the vertical clearance on each restrained side.' };
    }
  }
  node.restraint = engineRestraint;
  node.meta = nextMeta;

  const nodes = base.nodes.map((n, i) => (i === idx ? node : structuredClone(n)));
  return { ok: true, doc: { ...base, nodes, selectedNodeId: nodeId, activeNodeId: nodeId } };
}
