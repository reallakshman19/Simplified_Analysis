// CII element ends are source nodes. A bend's CP belongs to the incoming
// element's TO node. Its tangent points are not the element's endpoints.
export function ciiNodeId(component, role) {
  const raw = component?.rawAttributes;
  const field = role === 'SUPPORT_POINT' ? 'CII-NODE'
    : role === 'CP' && raw?.['CII-ELEMENT-TYPE'] === 'BEND' ? 'CII-TO-NODE'
    : role === 'EP1' ? 'CII-FROM-NODE' : role === 'EP2' ? 'CII-TO-NODE' : null;
  const value = raw?.[field];
  return /^\d+$/.test(String(value)) && Number(value) > 0 ? String(value) : null;
}

export function ciiKey(id, pointKey) {
  // Some exports reuse a number at a remote position. Keep both locations.
  return 'cii:' + id + ':' + pointKey;
}

export function warnCiiLocations(doc, buckets) {
  const seen = new Set(), repeated = new Set();
  for (const [key, node] of buckets) {
    if (!key.startsWith('cii:')) continue;
    const id = node.meta.sourceNodeId;
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  if (repeated.size) (doc.importWarnings ??= []).push(
    'CII node IDs at multiple locations were kept separate. Verify connectivity before analysis: ' +
    [...repeated].join(', '));
}

// Explicit endpoint identity takes precedence over the legacy span direction.
// In particular, reducers are large end first and taps sit off the header axis.
export function stationId(anchor, components) {
  const source = components.get(anchor?.componentId)?.rawAttributes?.SOURCE;
  const key = anchor?.meta?.psiStationId;
  if (source === 'xml-to-uxml' && typeof key === 'string' && key) return 'psi:' + key;
  if (source !== 'cii-to-uxml') return null;
  const id = anchor.meta?.ciiStationId;
  return typeof id === 'string' && /^(?:tap:)?[1-9]\d*$/.test(id) ? id : null;
}
