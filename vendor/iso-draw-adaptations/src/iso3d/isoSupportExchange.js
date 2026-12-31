import { isoVerticalSupport } from './isoVerticalSupport.js';

const GAP_ATTRIBUTE = 'PIPETOOLS-SUPPORT-CLEARANCES';
export const ISO_CONTACT_EXCHANGE_REVIEW = 'UXML_CONTACT_UNSUPPORTED';

export function supportGapAttributes(node) {
  const { clearances, unconfirmedGaps, sourceSupportId } = node.meta?.isoSupport ?? {};
  return clearances || unconfirmedGaps ? { [GAP_ATTRIBUTE]:JSON.stringify({
    clearances, unconfirmedGaps, ...(sourceSupportId ? { mappedRest:true } : {}),
  }) } : {};
}

export function readSupportGapAttributes(attributes) {
  if (!Object.hasOwn(attributes ?? {}, GAP_ATTRIBUTE)) return null;
  try {
    const value = JSON.parse(attributes[GAP_ATTRIBUTE]);
    if (!value || value.clearances !== undefined && !Array.isArray(value.clearances)
      || value.unconfirmedGaps !== undefined && (!Array.isArray(value.unconfirmedGaps) || !value.unconfirmedGaps.every(g =>
        ['guide','stop'].includes(g?.role) && Number.isFinite(g.mm) && g.mm > 0))) return { invalid:true };
    return value;
  } catch { return { invalid:true }; }
}

export function resolveSupportSpec(node) {
  const assigned = node.meta?.isoSupport ?? {};
  const contact = node.meta?.contacts?.find(c => c.axis === 'z');
  const springZ = node.meta?.springs?.z;
  const kind = String(node.restraint ?? 'FREE').toUpperCase();
  const vertical = isoVerticalSupport(assigned.preset) ?? (kind === 'VERTICAL' ? isoVerticalSupport('VERTICAL') : null);
  const restraint = (type, direction, options = {}) => [type, {
    kind:type, frame:['GUIDE','LINESTOP'].includes(type) ? 'PIPE' : 'GLOBAL', direction, unilateral:false, gap:null, stiffness:null, ...options,
  }];
  if (vertical) {
    const sides = assigned.clearances?.find(row => row.role === 'rest' && row.axis === 'Z');
    const gap = sides && assigned.sourceSupportId
      ? (vertical.liftOff || sides.neg === sides.pos ? sides.neg : null)
      : contact?.gapMm ?? null;
    const additionalRestraints = [vertical.guide && restraint('GUIDE', 'LATERAL')[1], vertical.stop && restraint('LINESTOP', 'AXIAL')[1]].filter(Boolean);
    return restraint('REST', 'Z', { unilateral:vertical.liftOff, gap,
      ...(vertical.liftOff || assigned.sourceSupportId ? { frictionCoefficient:contact?.frictionCoefficient ?? 0, stiffness:contact?.normalStiffnessNPerMm ?? null } : {}),
      ...(additionalRestraints.length ? { additionalRestraints } : {}) });
  }
  if (assigned.preset === 'GUIDE_STOP') return restraint('GUIDE','LATERAL',{ additionalRestraints:[restraint('LINESTOP','AXIAL')[1]] });
  if (assigned.preset === 'GUIDE' || kind.startsWith('GUIDE')) {
    const tangent = assigned.tangentAxis ?? kind.at(-1);
    const legacyVertical = !assigned.clearances && /^GUIDE_[XY]$/.test(kind);
    const bilateralVertical = assigned.clearances?.some(row => row.axis === 'Z' && row.neg === 0 && row.pos === 0);
    const additionalRestraints = tangent !== 'Z' && (legacyVertical || bilateralVertical)
      ? [restraint('REST','Z')[1]] : [];
    return restraint('GUIDE','LATERAL', additionalRestraints.length ? { additionalRestraints } : {});
  }
  if (assigned.preset === 'STOP' || kind.startsWith('STOP')) return restraint('LINESTOP','AXIAL');
  if (contact || assigned.preset === 'FRICTION_SHOE') {
    // The supported WT01 friction shoe is the explicit below-pipe +Z law.
    // A top contact or unresolved sign cannot be represented as that shoe.
    if (contact && contact.sign !== 1) throw Error(ISO_CONTACT_EXCHANGE_REVIEW+': '+node.id+' bearing direction is not +Z. Preserve the signed contact in the native Iso Draw project.');
    const kt=contact?.tangentialStiffnessNPerMm;
    if (kt != null && (!Number.isFinite(kt) || kt <= 0)) throw Error(ISO_CONTACT_EXCHANGE_REVIEW+': '+node.id+' tangential stiffness is invalid; retain the native project.');
    return restraint('FRICTION_SHOE', 'Z', {
      unilateral:true, gap:contact?.gapMm ?? assigned.gapMm ?? 0, frictionCoefficient:contact?.frictionCoefficient ?? assigned.frictionCoefficient ?? 0.3,
      normalStiffness:contact?.normalStiffnessNPerMm ?? 50000,
      ...(kt != null ? {tangentialStiffnessNPerMm:kt} : {}),
    });
  }
  if (springZ > 0) return restraint('SPRING','Z',{ stiffness:springZ });
  if (kind === 'ANCHOR' || kind === 'PIN') return restraint(kind, null);
  return null;
}
