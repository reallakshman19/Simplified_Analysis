import { resolveSupportClearances } from './isoSupportClearances.js';

/** Apply the optional gap default to compiled support inputs. */
export function applyIsoUndefinedSupportGapDefault(nodeId, meta) {
  const support = meta.isoSupport;
  const clearances = support?.clearances;
  const undefinedRows = clearances?.filter(row => row.neg == null || row.pos == null) ?? [];
  if (!undefinedRows.length) return meta;

  const contacts = meta.contacts ?? [];
  const bearing = contacts.find(contact => contact.axis === 'z' && contact.sign === 1)
    ?? contacts.find(contact => contact.axis === 'z');
  const resolved = resolveSupportClearances(support.preset, support.tangentAxis,
    clearances.map(row => ({ ...row, neg:row.neg ?? 0, pos:row.pos ?? 0 })), {
      nodeId,
      mappedRestFriction:support.sourceSupportId ? bearing?.frictionCoefficient ?? 0 : null,
      normalStiffnessNPerMm:bearing?.normalStiffnessNPerMm,
    });
  if (resolved.error) return meta;

  const unconfirmed = support.unconfirmedGaps ?? [];
  const assumedZeroSupportGaps = undefinedRows.map(({role,axis,neg,pos}) => ({
    role, axis, negative:neg == null, positive:pos == null,
    sourceGapMm:unconfirmed.find(gap => gap.role === role)?.mm ?? null,
  }));
  const changedAxes = new Set(undefinedRows.map(row => row.axis.toLowerCase()));
  const replacedIds = new Set(undefinedRows.flatMap(({axis,role}) => [
    `${nodeId}:${axis}:-1`, `${nodeId}:${axis}:1`, `${nodeId}:${axis}:bilateral`,
    ...(role === 'rest' ? [`${nodeId}:rest`] : []),
  ]));
  const originalContacts = new Map(contacts.map(contact => [contact.id, contact]));
  const changedContacts = resolved.contacts.filter(contact => changedAxes.has(contact.axis)).map(contact => {
    const prior = originalContacts.get(contact.id)
      ?? (contact.axis === 'z' && contact.sign === 1 ? originalContacts.get(`${nodeId}:rest`) : null);
    return prior ? {...contact, ...prior, id:contact.id, gapMm:contact.gapMm} : contact;
  });
  const fixed = Object.fromEntries([...changedAxes].filter(axis => resolved.restraint[axis]).map(axis => [axis,true]));
  return {
    ...meta,
    assumedZeroSupportGaps,
    isoSupport: {...support, clearances:resolved.clearances,
      unconfirmedGaps:unconfirmed.filter(gap => !undefinedRows.some(row => row.role === gap.role))},
    sketcherSupport: {...meta.sketcherSupport, restraint:{...meta.sketcherSupport?.restraint, ...fixed}},
    contacts: [...contacts.filter(contact => !replacedIds.has(contact.id)), ...changedContacts],
  };
}
