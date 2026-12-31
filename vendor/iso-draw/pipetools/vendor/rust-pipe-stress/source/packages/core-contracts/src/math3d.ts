export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type Mat4 = [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
];

export type DisplayUnit = "mm" | "cm" | "m" | "in";

export interface Transform3D {
  position: Vec3; // Canonical meters (Y-up right-handed)
  rotation: Quat; // Unit quaternion [x, y, z, w]
  scale: Vec3;
}

export interface Workplane3D {
  id: string;
  name: string;
  origin: Vec3;
  normal: Vec3;
  xAxis: Vec3;
}

export interface WorkplaneBasis {
  origin: Vec3;
  xAxis: Vec3;
  yAxis: Vec3;
  zAxis: Vec3; // Unit normal
}

const UNIT_TO_METERS: Record<DisplayUnit, number> = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  in: 0.0254,
};

export const IDENTITY_TRANSFORM: Transform3D = {
  position: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
};

export function toMeters(value: number, unit: DisplayUnit): number {
  return value * UNIT_TO_METERS[unit];
}

export function fromMeters(meters: number, unit: DisplayUnit): number {
  return meters / UNIT_TO_METERS[unit];
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scaleVec3(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function lengthVec3(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

export function normalizeVec3(v: Vec3): Vec3 {
  const len = lengthVec3(v);
  if (len <= 1e-12) {
    throw new Error("Cannot normalize a near-zero vector.");
  }
  return [v[0] / len, v[1] / len, v[2] / len];
}

export function normalizeQuat(q: Quat): Quat {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (len <= 1e-12) return [0, 0, 0, 1];
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
}

export function composeTransformMat4(t: Transform3D): Mat4 {
  const [x, y, z, w] = normalizeQuat(t.rotation);
  const [sx, sy, sz] = t.scale;
  const [px, py, pz] = t.position;

  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;

  return [
    (1 - (yy + zz)) * sx,
    (xy + wz) * sx,
    (xz - wy) * sx,
    0,
    (xy - wz) * sy,
    (1 - (xx + zz)) * sy,
    (yz + wx) * sy,
    0,
    (xz + wy) * sz,
    (yz - wx) * sz,
    (1 - (xx + yy)) * sz,
    0,
    px,
    py,
    pz,
    1,
  ];
}

export function multiplyMat4(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0) as Mat4;
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

export function transformPointMat4(m: Mat4, p: Vec3): Vec3 {
  const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
  const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
  const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  if (Math.abs(w) > 1e-12 && w !== 1) {
    return [x / w, y / w, z / w];
  }
  return [x, y, z];
}

export function buildWorkplaneBasis(
  origin: Vec3,
  normal: Vec3,
  xAxisHint?: Vec3
): WorkplaneBasis {
  const zAxis = normalizeVec3(normal);
  let candidate: Vec3 = xAxisHint ?? (Math.abs(zAxis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  const proj = dotVec3(candidate, zAxis);
  let orthoX = subVec3(candidate, scaleVec3(zAxis, proj));
  if (lengthVec3(orthoX) <= 1e-9) {
    candidate = Math.abs(zAxis[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
    orthoX = subVec3(candidate, scaleVec3(zAxis, dotVec3(candidate, zAxis)));
  }
  const xAxis = normalizeVec3(orthoX);
  const yAxis = normalizeVec3(crossVec3(zAxis, xAxis));
  return { origin: [...origin] as Vec3, xAxis, yAxis, zAxis };
}

export function workplane2dToWorld3d(
  wp: Workplane3D,
  u: number,
  v: number,
  elevation = 0
): Vec3 {
  const basis = buildWorkplaneBasis(wp.origin, wp.normal, wp.xAxis);
  return [
    basis.origin[0] + basis.xAxis[0] * u + basis.yAxis[0] * v + basis.zAxis[0] * elevation,
    basis.origin[1] + basis.xAxis[1] * u + basis.yAxis[1] * v + basis.zAxis[1] * elevation,
    basis.origin[2] + basis.xAxis[2] * u + basis.yAxis[2] * v + basis.zAxis[2] * elevation,
  ];
}

/**
 * Exact right-handed Y-up (glTF/Three.js) to CAD Z-up rotation (+90 deg about X):
 * x' = x, y' = -z, z' = y
 */
export function yUpToCadZUpVec3(v: Vec3): Vec3 {
  return [v[0], -v[2], v[1]];
}

/**
 * Inverse of yUpToCadZUpVec3 (-90 deg about X):
 * x' = x, y' = z, z' = -y
 */
export function cadZUpToYUpVec3(v: Vec3): Vec3 {
  return [v[0], v[2], -v[1]];
}

export function yUpToCadZUpMat4(unitScale = 1): Mat4 {
  return [
    unitScale, 0, 0, 0,
    0, 0, unitScale, 0,
    0, -unitScale, 0, 0,
    0, 0, 0, 1,
  ];
}

export function cadZUpToYUpMat4(unitScale = 1): Mat4 {
  return [
    unitScale, 0, 0, 0,
    0, 0, -unitScale, 0,
    0, unitScale, 0, 0,
    0, 0, 0, 1,
  ];
}
