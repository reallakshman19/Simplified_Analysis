/**
 * Deflected shape of the frame's weight case (step S3b of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
 * Each pipe is drawn as a cubic between its two end nodes. The cubic matches the movement and
 * the rotation at both ends (the frame element's own end shape), so a cantilever with a tip
 * load is drawn exactly. The extra sag of a spread load between two nodes is not added: the
 * shape shows how the nodes move, and it is a picture, not a result.
 */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a) => Math.hypot(a[0], a[1], a[2]);

/** Movement [dx, dy, dz] in mm and rotation [rx, ry, rz] in rad of one node (0 when not given). */
export const movementOf = (d) => [d?.dx_mm || 0, d?.dy_mm || 0, d?.dz_mm || 0];
export const rotationOf = (d) => [d?.rx_rad || 0, d?.ry_rad || 0, d?.rz_rad || 0];

/**
 * Points along one pipe from startPos to endPos (mm), moved by `factor` times the shape.
 * Across the pipe: a cubic with slope θ × t at each end (t = unit vector along the pipe).
 * Along the pipe: straight between the two ends' movements.
 */
export function deflectedPoints(startPos, endPos, startMove, endMove, factor = 1, steps = 12) {
  const span = sub(endPos, startPos);
  const L = length(span);
  const ua = movementOf(startMove), ub = movementOf(endMove);
  if (!(L > 0)) return [add(startPos, times(ua, factor))];
  const t = times(span, 1 / L);
  const along = times(t, dot(sub(ub, ua), t));
  const ta = add(times(cross(rotationOf(startMove), t), L), along);
  const tb = add(times(cross(rotationOf(endMove), t), L), along);
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const s = i / steps, s2 = s * s, s3 = s2 * s;
    const d = [
      [ua, 2 * s3 - 3 * s2 + 1], [ta, s3 - 2 * s2 + s], [ub, -2 * s3 + 3 * s2], [tb, s3 - s2],
    ].reduce((sum, [v, h]) => add(sum, times(v, h)), [0, 0, 0]);
    points.push(add(add(startPos, times(span, s)), times(d, factor)));
  }
  return points;
}

/** Largest node movement in mm (0 when none). */
export function largestMovement(displacements = {}) {
  return Object.values(displacements).reduce((most, d) => Math.max(most, length(movementOf(d))), 0);
}

const niceDown = (x) => { const p = 10 ** Math.floor(Math.log10(x)); const f = x / p; return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p; };

/**
 * Scale so the largest movement shows as about 10% of the model's largest size, rounded down to
 * 1, 2 or 5 × 10ⁿ and never below 1 (a large movement is drawn true to size). 0 when nothing moves.
 */
export function autoScale(positions = [], displacements = {}) {
  const most = largestMovement(displacements);
  if (!(most > 0) || !positions.length) return 0;
  const size = Math.max(...[0, 1, 2].map((i) => Math.max(...positions.map((p) => p[i])) - Math.min(...positions.map((p) => p[i]))));
  return size > 0 ? Math.max(1, niceDown((0.1 * size) / most)) : 1;
}
