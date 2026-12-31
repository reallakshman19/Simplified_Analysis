// Source-backed identity projection shared by the lazy catalog and compact search index.
// Never mutate raw packs, source values, or stable IDs. Explicit source fields win.
const text = value => String(value ?? '').trim();
const upper = value => text(value).toUpperCase();
export function catalogFamily(row = {}) {
  return upper(row.componentType ?? row.component ?? row.componentFamily ?? row.family);
}
export function catalogSubtype(row = {}) {
  return row.subtype ?? row.valveType ?? row.flangeType ?? row.fittingType
    ?? row.reducerType ?? row.oletType ?? row.supportType ?? row.supportKind ?? row.type
    ?? (catalogFamily(row) === 'PIPE' ? 'PIPE' : null);
}
export function catalogEnd(row = {}) {
  const explicit = row.endType ?? row.endConnection;
  if (text(explicit)) return explicit;
  const family = catalogFamily(row);
  if (family !== 'FITTING' && family !== 'REDUCER') return null;
  const source = text(row.source ?? row.provenance?.source);
  // The repository's folder-family map explicitly identifies Ftbw as BUTTWELD.
  // Compact index retains standard but not source path. B16.9 establishes BW
  // construction for these wrought fitting/reducer families, not for valves.
  const standard = upper(row.standard ?? row.provenance?.standard);
  if (/(?:^|[\\/])Ftbw[\\/]/i.test(source) || standard === 'ASME B16.9') return 'BUTTWELD';
  return null;
}
export function catalogPair(row = {}) {
  if (text(row.inletNps) && text(row.outletNps)) return [String(row.inletNps), String(row.outletNps)];
  if (text(row.largeNps) && text(row.smallNps)) return [String(row.largeNps), String(row.smallNps)];
  const parts = text(row.nps).split(/[x×]/i).map(s => s.trim());
  return parts.length === 2 && parts.every(Boolean) ? parts : null;
}
export function catalogRating(row = {}) {
  if (text(row.pressureRating)) return String(row.pressureRating);
  const family = catalogFamily(row);
  const value = upper(row.schedule ?? row.scheduleOrRating);
  // Source forged/olet packs encode numeric pressure classes in schedule fields.
  // Restrict to these source families and explicitly numbered rating values.
  if (['FITTING', 'OLET'].includes(family) && /^(?:2000|3000|6000|9000)$/.test(value)) return value;
  return null;
}
export function catalogSchedule(row = {}) {
  return catalogRating(row) ? null : row.schedule ?? row.largeSchedule ?? row.scheduleOrRating ?? null;
}
export function projectCatalogIdentity(row = {}) {
  const pair = catalogPair(row);
  const endType = catalogEnd(row);
  const subtype = catalogSubtype(row);
  const pressureRating = catalogRating(row);
  return {
    ...row,
    componentType: catalogFamily(row),
    subtype,
    ...(endType == null ? {} : { endType }),
    ...(pair && subtype !== 'PRESSURE_SAFETY' ? { largeNps: pair[0], smallNps: pair[1] } : {}),
    ...(pressureRating == null ? {} : { pressureRating }),
  };
}
