/** Pure-math orbitable 3D isometric / orthographic camera (Z-up world mm). */

export const ISO_VIEW_PRESETS = Object.freeze({
  ISO_NE: { yawDeg: -45, pitchDeg: 35.264, label: 'ISO NE' },
  ISO_NW: { yawDeg: 45, pitchDeg: 35.264, label: 'ISO NW' },
  ISO_SW: { yawDeg: 135, pitchDeg: 35.264, label: 'ISO SW' },
  ISO_SE: { yawDeg: 225, pitchDeg: 35.264, label: 'ISO SE' },
  PLAN_XY: { yawDeg: 0, pitchDeg: 90, label: 'Plan XY' },
  ELEV_XZ: { yawDeg: 0, pitchDeg: 0, label: 'Front XZ' },
  ELEV_YZ: { yawDeg: 90, pitchDeg: 0, label: 'Side YZ' },
});

export function createDefaultCamera() {
  return {
    yawDeg: -45,
    pitchDeg: 35.264,
    zoom: 0.08,
    panX: 0,
    panY: 0,
    target: [1500, 750, 500],
  };
}

const rad = (deg) => (deg * Math.PI) / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Compute orthonormal right (+screen X), up (+world-mapped up), forward (toward viewer). */
export function createCameraBasis(camera = {}) {
  const yaw = rad(Number.isFinite(camera.yawDeg) ? camera.yawDeg : -45);
  const clampedPitch = Math.max(-90, Math.min(90, Number.isFinite(camera.pitchDeg) ? camera.pitchDeg : 35.264));
  const pitch = rad(clampedPitch);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  const right = [cy, sy, 0];
  const up = [-sp * sy, sp * cy, cp];
  const forward = [
    right[1] * up[2] - right[2] * up[1],
    right[2] * up[0] - right[0] * up[2],
    right[0] * up[1] - right[1] * up[0],
  ];
  return { right, up, forward };
}

/** Project 3D world point [mm] into SVG viewport pixel space { x, y, depth }. */
export function projectIsoPoint(point3d, camera, viewport = { width: 390, height: 520 }) {
  const basis = camera.basis ?? createCameraBasis(camera);
  const target = camera.target ?? [0, 0, 0];
  const rel = [point3d[0] - target[0], point3d[1] - target[1], point3d[2] - target[2]];
  const zoom = Number.isFinite(camera.zoom) && camera.zoom > 0 ? camera.zoom : 0.08;
  const cx = (viewport.width ?? 390) / 2 + (camera.panX ?? 0);
  const cy = (viewport.height ?? 520) / 2 + (camera.panY ?? 0);
  return {
    x: cx + dot(rel, basis.right) * zoom,
    y: cy - dot(rel, basis.up) * zoom,
    depth: dot(rel, basis.forward),
    scale: zoom,
  };
}

const WORLD_AXES = [
  ['+X', [1, 0, 0]],
  ['-X', [-1, 0, 0]],
  ['+Y', [0, 1, 0]],
  ['-Y', [0, -1, 0]],
  ['+Z', [0, 0, 1]],
  ['-Z', [0, 0, -1]],
];

/**
 * Map a 2D screen pointer delta (dx, dy in px) to the closest signed world axis
 * and snapped pipe length in mm.
 */
export function screenDeltaToWorldAxis(
  dx,
  dy,
  camera,
  { lockedAxis = null, stepMm = 100, minScreenPx = 6 } = {},
) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  const distPx = Math.hypot(dx, dy);
  if (distPx < minScreenPx) return null;

  const basis = camera.basis ?? createCameraBasis(camera);
  const zoom = Number.isFinite(camera.zoom) && camera.zoom > 0 ? camera.zoom : 0.08;
  const screenVec = [dx, -dy];

  const evaluateAxis = (code, vec) => {
    const sx = dot(vec, basis.right);
    const sy = dot(vec, basis.up);
    const projMag = Math.hypot(sx, sy);
    if (projMag < 0.08) return { code, vec, score: -Infinity, rawMm: 0 };
    const dotScreen = screenVec[0] * (sx / projMag) + screenVec[1] * (sy / projMag);
    const rawMm = Math.abs(dotScreen) / (projMag * zoom);
    return { code, vec, score: dotScreen / distPx, rawMm };
  };

  let best = null;
  if (lockedAxis && lockedAxis !== 'AUTO') {
    const found = WORLD_AXES.find(([code]) => code === lockedAxis);
    if (!found) return null;
    best = evaluateAxis(found[0], found[1]);
    if (best.score<=0.15 || best.rawMm <= 0 || !Number.isFinite(best.rawMm)) return null;
  } else {
    for (const [code, vec] of WORLD_AXES) {
      const cand = evaluateAxis(code, vec);
      if (!best || cand.score > best.score) best = cand;
    }
    if (!best || best.score <= 0.15) return null;
  }

  const snap = stepMm > 0 ? Math.max(stepMm, Math.round(best.rawMm / stepMm) * stepMm) : Math.round(best.rawMm);
  return {
    axis: best.code,
    dir: best.vec,
    lengthMm: snap,
    delta3d: [best.vec[0] * snap, best.vec[1] * snap, best.vec[2] * snap],
    distPx,
  };
}

/** Project a 2D point onto a 2D screen segment, returning clamped fraction t in [0,1] and px distance. */
export function projectPointOntoSegment2d(px, py, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) return { t: 0, distPx: Math.hypot(px - a.x, py - a.y) };
  const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / lenSq));
  const cx = a.x + t * vx;
  const cy = a.y + t * vy;
  return { t, distPx: Math.hypot(px - cx, py - cy) };
}

/** Fit camera target and zoom cleanly around a set of 3D coordinates. */
export function fitCameraToPoints(points, camera, viewport = { width: 390, height: 520 }) {
  if (!Array.isArray(points) || !points.length) return { ...camera };
  const basis = createCameraBasis(camera);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity, minW = Infinity, maxW = -Infinity;
  for (const p of points) {
    const u = dot(p, basis.right), v = dot(p, basis.up), w = dot(p, basis.forward);
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
    if (w < minW) minW = w; if (w > maxW) maxW = w;
  }
  const midU = (minU + maxU) / 2, midV = (minV + maxV) / 2, midW = (minW + maxW) / 2;
  const target = [0, 1, 2].map((i) => basis.right[i] * midU + basis.up[i] * midV + basis.forward[i] * midW);
  const spanU = Math.max(400, maxU - minU), spanV = Math.max(400, maxV - minV);
  const vw = viewport.width ?? 390, vh = viewport.height ?? 520;
  const padW = Math.min(vw * 0.78, Math.max(120, vw - 96));
  const reserveV = vh < 320 ? 128 : vh < 440 ? 136 : 128;
  const padH = Math.min(vh * 0.72, Math.max(84, vh - reserveV));
  const zoom = Math.max(0.01, Math.min(2.5, Math.min(padW / spanU, padH / spanV)));
  return { ...camera, panX: 0, panY: 0, zoom, target };
}
