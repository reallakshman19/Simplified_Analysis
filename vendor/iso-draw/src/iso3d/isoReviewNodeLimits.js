const axes = ['X', 'Y', 'Z'];
const modes = ['magnitude', 'positive', 'negative'];
export const isoReviewVector = vector => Array.isArray(vector) && vector.length === 3 && vector.every(Number.isFinite);
export const isoReviewPoint = node => [node?.x, node?.y, node?.z];

export function readIsoNodeLimits(values = {}) {
  const rules = [];
  for (const [index, axis] of axes.entries()) {
    const raw = String(values[axis]?.threshold ?? '').trim();
    if (!raw) continue;
    const limit = Number(raw), mode = values[axis].mode;
    if (!Number.isFinite(limit) || limit < 0 || !modes.includes(mode)) {
      throw Error('Enter a finite nonnegative threshold and a direction for ' + axis + '.');
    }
    rules.push({ axis, index, limit, mode });
  }
  return rules;
}

export function isoReviewNodeLimits(doc, result, rules, includeStations = false) {
  const solved = result?.reviewDisplacements ?? {};
  const targets = new Map(doc.nodes.map(node => [node.id, { name:node.id, point:isoReviewPoint(node) }]));
  if (includeStations) {
    for (const seg of doc.segments) {
      for (const station of result?.reviewStations?.[seg.id] ?? []) {
        if (targets.has(station.id)) continue;
        targets.set(station.id,{ name:seg.id+' @ '+Number(station.mm.toFixed(2))+' mm',
          point:station.point, segmentId:seg.id, t:station.t });
      }
    }
  }
  const rows = [];
  let missing = 0;
  for (const [id, target] of targets) {
    const vector = solved[id];
    if (!isoReviewVector(vector) || !isoReviewVector(target.point)) { missing++; continue; }
    const matches = rules.filter(({ index, mode, limit }) => {
      const value = vector[index];
      return (mode === 'magnitude' ? Math.abs(value) : mode === 'negative' ? -value : value) > limit;
    });
    if (matches.length) rows.push({ id, ...target, vector, matches });
  }
  return { rows, missing, evaluated:targets.size-missing };
}
