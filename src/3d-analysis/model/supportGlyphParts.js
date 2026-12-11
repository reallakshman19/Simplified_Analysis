/** What to draw for one support: a box for a full anchor, else arrows and rings. Pure, for tests. */
export function supportGlyphParts({ kind, held, verticalAxis = 'Z' }) {
  if (!kind || !held) return { box: false, arrows: [], rings: [] };
  if (kind === 'anchor' && Object.values(held).every(Boolean)) return { box: true, arrows: [], rings: [] };
  const v = String(verticalAxis).toLowerCase(), oneWay = kind === 'rest' || kind === 'spring';
  return {
    box: false,
    arrows: ['x', 'y', 'z'].filter((a) => held[a]).map((axis) => ({ axis, both: !(oneWay && axis === v), below: oneWay && axis === v })),
    rings: ['rx', 'ry', 'rz'].filter((a) => held[a]).map((a) => a[1]),
  };
}
