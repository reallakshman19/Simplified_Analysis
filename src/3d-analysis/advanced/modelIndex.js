// Cache per immutable segment array; no change to geometry, topology or solver state.
const cache = new WeakMap();
export function modelIndex(segments) {
  if (!Array.isArray(segments)) throw new TypeError('Expected segment array');
  if (cache.has(segments)) return cache.get(segments);
  const byId = new Map(), adjacent = new Map();
  for (const s of segments) {
    if (!byId.has(s.id)) byId.set(s.id, s);
    for (const id of new Set([s.startNode, s.endNode])) {
      if (!adjacent.has(id)) adjacent.set(id, []);
      adjacent.get(id).push(s);
    }
  }
  const index = { byId, adjacent }; cache.set(segments,index); return index;
}
export const segmentsAt = (segments,id) => modelIndex(segments).adjacent.get(id) ?? [];
export const segmentById = (segments,id) => modelIndex(segments).byId.get(id);
