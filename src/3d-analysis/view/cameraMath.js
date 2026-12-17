export function upVector(axis) {
  return axis === 'Z' ? [0, 0, 1] : axis === 'X' ? [1, 0, 0] : [0, 1, 0];
}
export function viewDirection(view, axis) {
  const directions = axis === 'Z'
    ? { top: [0, -.001, 1], front: [0, -1, 0], right: [1, 0, 0], iso: [1, -1, 1] }
    : axis === 'X' ? { top: [1, 0, -.001], front: [0, 0, -1], right: [0, 1, 0], iso: [1, 1, -1] }
    : { top: [0, 1, .001], front: [0, 0, 1], right: [1, 0, 0], iso: [1, 1, 1] };
  return unit(directions[view]);
}
export function gridPlacement({ points, verticalAxis, maxOd }) {
  const vertical = verticalAxis === 'Z' ? 2 : verticalAxis === 'X' ? 0 : 1;
  if (!points.length) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) for (let i = 0; i < 3; i++) {
    min[i] = Math.min(min[i], point[i]); max[i] = Math.max(max[i], point[i]);
  }
  const position = min.map((v, i) => (v + max[i]) / 2);
  position[vertical] = min[vertical] - maxOd;
  const extent = Math.max(...max.map((v, i) => i === vertical ? 0 : v - min[i]), 10000);
  const size = Math.ceil(2 * extent / 1000) * 1000;
  return { position, size, divisions: Math.min(200, size / 1000), rotation: verticalAxis === 'Z' ? [Math.PI / 2, 0, 0] : verticalAxis === 'X' ? [0, 0, -Math.PI / 2] : [0, 0, 0] };
}

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
const MIN_HALF = 250; // mm: a single point still gives a sensible view

export function fitCamera({ points, pad = 0, direction, up, width, height, fovDeg = 50, ortho = false }) {
  const min = [0, 1, 2].map((i) => Math.min(...points.map((p) => p[i])));
  const max = [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i])));
  const mid = min.map((v, i) => (v + max[i]) / 2);
  const R = Math.max(Math.hypot(...sub(max, min)) / 2 + pad, 500); // for near, far and the zoom limits
  // Screen axes of this view: d points from the target to the camera, f is where the camera looks.
  const d = unit(direction), f = d.map((v) => -v);
  let r = cross(f, up);
  if (Math.hypot(...r) < 1e-9) r = cross(f, [1, 0, 0]);
  r = unit(r);
  const u = cross(r, f);
  const xs = points.map((p) => dot(sub(p, mid), r)), ys = points.map((p) => dot(sub(p, mid), u));
  const zs = points.map((p) => dot(sub(p, mid), d));
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const target = mid.map((v, i) => v + r[i] * cx + u[i] * cy);
  const halfW = Math.max((Math.max(...xs) - Math.min(...xs)) / 2 + pad, MIN_HALF);
  const halfH = Math.max((Math.max(...ys) - Math.min(...ys)) / 2 + pad, MIN_HALF);
  const at = (dist) => target.map((v, i) => v + d[i] * dist);
  if (ortho) {
    const zoom = 0.85 * Math.min(width / (2 * halfW), height / (2 * halfH)); // drei's ortho camera: 1 mm = zoom px
    return { target, position: at(4 * R), zoom, near: 0.1, far: 10 * R, maxDistance: Infinity, minZoom: zoom / 50, maxZoom: zoom * 500 };
  }
  const tv = Math.tan((fovDeg * Math.PI) / 360), th = tv * (width / height); // tan of half the vertical / horizontal view angle
  const dist = 1.05 * Math.max(halfW / th, halfH / tv) + Math.max(0, ...zs); // + the nearest point's depth
  return { target, position: at(dist), zoom: 1, near: Math.max(1, R / 500), far: dist + 200 * R, maxDistance: 50 * R, minZoom: 0, maxZoom: Infinity };
}
