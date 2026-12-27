/** Pure-math 6-DOF Euler-Bernoulli cubic Hermite deflected shape sampler & scale helpers. */

const fin = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Compute adaptive display magnification factor targeting ~12% of minimum viewport span. */
export function computeAutoDispScale(maxDispMm, cameraZoom, view = { width: 640, height: 520 }) {
  if (!Number.isFinite(maxDispMm) || maxDispMm <= 1e-6) return 1;
  const zoom = Number.isFinite(cameraZoom) && cameraZoom > 0 ? cameraZoom : 0.08;
  const minSpan = Math.max(140, Math.min(fin(view?.width, 640), fin(view?.height, 520)));
  return clamp((0.12 * minSpan) / (maxDispMm * zoom), 0.15, 80);
}

/** Resolve base scale and phase-multiplied effective deflection scale cleanly. */
export function resolveEffectiveDispScale(overlay, maxDispMm, cameraZoom, view) {
  const mode = overlay?.dispScaleMode ?? 'auto';
  const baseScale = mode === 'auto' || mode == null
    ? computeAutoDispScale(maxDispMm, cameraZoom, view)
    : clamp(fin(Number(mode), 25), 0.05, 500);
  const phase = clamp(fin(overlay?.dispPhase, 1), 0, 1);
  return { baseScale, phase, effScale: baseScale * phase };
}

/** Sample smooth 3D Euler-Bernoulli cubic Hermite centerline across normalized ξ ∈ [0..1]. */
export function sampleHermiteSegmentPoints(
  p0,
  p1,
  u0 = [0, 0, 0],
  u1 = [0, 0, 0],
  r0 = [0, 0, 0],
  r1 = [0, 0, 0],
  scale = 1,
  steps = 8,
) {
  const x0 = fin(p0?.[0]), y0 = fin(p0?.[1]), z0 = fin(p0?.[2]);
  const x1 = fin(p1?.[0]), y1 = fin(p1?.[1]), z1 = fin(p1?.[2]);
  const d0 = [fin(u0?.[0]), fin(u0?.[1]), fin(u0?.[2])];
  const d1 = [fin(u1?.[0]), fin(u1?.[1]), fin(u1?.[2])];
  const s = fin(scale, 0);

  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  const L = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(L) || L <= 1e-6) {
    return [[x0 + d0[0] * s, y0 + d0[1] * s, z0 + d0[2] * s]];
  }

  const t = [dx / L, dy / L, dz / L];
  const rot0 = [fin(r0?.[0]), fin(r0?.[1]), fin(r0?.[2])];
  const rot1 = [fin(r1?.[0]), fin(r1?.[1]), fin(r1?.[2])];
  // Transverse slope du_perp/ds equals theta x tangent across all 3D orthogonal planes.
  const m0 = cross3(rot0, t).map((v) => v * L);
  const m1 = cross3(rot1, t).map((v) => v * L);
  const n = Math.max(1, Math.min(32, Math.round(fin(steps, 8))));
  const out = [];

  for (let k = 0; k <= n; k++) {
    const xi = k / n;
    const xi2 = xi * xi;
    const xi3 = xi2 * xi;
    const h00 = 2 * xi3 - 3 * xi2 + 1;
    const h10 = xi3 - 2 * xi2 + xi;
    const h01 = -2 * xi3 + 3 * xi2;
    const h11 = xi3 - xi2;
    const ux = h00 * d0[0] + h10 * m0[0] + h01 * d1[0] + h11 * m1[0];
    const uy = h00 * d0[1] + h10 * m0[1] + h01 * d1[1] + h11 * m1[1];
    const uz = h00 * d0[2] + h10 * m0[2] + h01 * d1[2] + h11 * m1[2];
    out.push([
      x0 + dx * xi + s * ux,
      y0 + dy * xi + s * uy,
      z0 + dz * xi + s * uz,
    ]);
  }
  return out;
}
