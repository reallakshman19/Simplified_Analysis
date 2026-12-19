// What a support holds, written as GraphicMappingProtocol.v1 support records.
// The symbol follows the directions the solver holds, not the support's name alone:
//   vertical  REST (one way up), HOLDDOWN (both ways), SPRING_CAN or SPRING_HANGER
//   sideways  GUIDE when the held axis is square to the pipe
//   along     LINE_STOP when the held axis is the pipe's
//   other     one signed arrow from each side, on the global axis that is held
// A guide's vertical is a REST: the load cases treat it as a one-way contact, and the Sketcher
// calls the same support "Rest + Guide". The gap is the clearance under the pipe, so it goes on
// the vertical record only.
import { compileSupportGraphicIR } from '../../vendors/graphic-mapping/supports.js';

const KEYS = ['x', 'y', 'z'];
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const ALIGNED = Math.cos(Math.PI / 18); // within 10 degrees
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const n = v ? Math.hypot(...v) : 0; return n > 1e-9 ? v.map((x) => x / n) : null; };

export const upOf = (verticalAxis) => AXES[String(verticalAxis || 'Z').toLowerCase()] ?? AXES.z;

export function supportRecords({ kind, held, verticalAxis = 'Z', pipeAxis = null, gap_mm = 0, hanger = false, springRate = null, twoWayVertical = false }) {
  if (!kind || !held) return { records: [], rotations: [] };
  const rotations = ['rx', 'ry', 'rz'].filter((k) => held[k]).map((k) => k[1]);
  if (kind === 'anchor' && KEYS.every((k) => held[k]) && rotations.length === 3) return { records: [{ family: 'ANCHOR' }], rotations: [] };

  const v = String(verticalAxis).toLowerCase(), up = upOf(verticalAxis), along = unit(pipeAxis);
  const riser = Boolean(along) && Math.abs(dot(along, up)) >= ALIGNED;
  const across = along && !riser ? unit(cross(along, up)) : null;
  const records = [];

  if (held[v]) {
    const gapMm = gap_mm > 0 ? gap_mm : 0;
    if (kind === 'spring') records.push({ family: hanger ? 'SPRING_HANGER' : 'SPRING_CAN', springResolved: springRate > 0 });
    else if (kind === 'anchor' || twoWayVertical) records.push({ family: riser ? 'LINE_STOP' : 'HOLDDOWN', gapMm });
    else records.push({ family: 'REST', gapMm });
  }
  const flat = KEYS.filter((k) => k !== v && held[k]);
  if (riser && flat.length === 2) records.push({ family: 'GUIDE' });
  else {
    const stops = [];
    for (const k of flat) {
      if (across && Math.abs(dot(AXES[k], across)) >= ALIGNED) records.push({ family: 'GUIDE' });
      else if (along && Math.abs(dot(AXES[k], along)) >= ALIGNED) stops.push({ family: 'LINE_STOP' });
      else for (const sign of ['+', '-']) stops.push({ family: 'AXIS_RESTRAINT', axis: sign + k.toUpperCase() });
    }
    records.push(...stops);
  }
  return { records, rotations };
}

// Directions a drawn record already uses, so a line stop at the same node takes a free lane.
const taken = (family, up, lateral) => {
  const flip = (d) => d.map((x) => -x);
  if (family === 'REST' || family === 'SPRING_CAN') return [flip(up)];
  if (family === 'SPRING_HANGER') return [up];
  if (family === 'HOLDDOWN') return [up, flip(up)];
  if (family === 'GUIDE') return lateral.flatMap((d) => [d, flip(d)]);
  return [];
};

/** One support as protocol IR items, with the node at the origin (mm). Nothing without a pipe OD. */
export function supportSymbol({ od_mm, scale = 1, pipeAxis = null, verticalAxis = 'Z', ...support }) {
  const { records, rotations } = supportRecords({ ...support, pipeAxis, verticalAxis });
  if (!(od_mm > 0) || !records.length && !rotations.length) return { items: [], records };
  const up = upOf(verticalAxis), occupied = [];
  const items = records.map((record, slot) => {
    const ir = compileSupportGraphicIR({ id: `${record.family}-${slot}`, ...record }, {
      point: [0, 0, 0], tangent: pipeAxis ?? undefined, odMm: od_mm, worldUp: up, supportScale: scale,
      occupiedDirs: [...occupied],
    });
    occupied.push(...taken(record.family, up, ir.frame.isVertical ? ir.frame.horizontalAxes : [ir.frame.lateralH]));
    return ir;
  });
  // The protocol has no symbol for a held rotation; a ring about the axis is this app's addition.
  if (rotations.length) items.push({ kind: 'SUPPORT', id: 'ROTATIONS', family: 'ROTATION', primitives: rotations.map((k) => ({
    kind: 'torus_ring', role: `ROTATION_${k.toUpperCase()}`, centerMm: [0, 0, 0], normalDir: AXES[k],
    majorRadiusMm: od_mm * 0.9, tubeRadiusMm: od_mm * 0.04 * scale, colorRole: 'axial',
  })) });
  return { items, records };
}

/** Highest point of the symbol above the node (mm), for the tag. */
export function symbolTop(items, up) {
  let top = 0;
  for (const p of items.flatMap((i) => i.primitives)) {
    for (const q of [p.tipMm, p.baseMm, p.bracketStartMm, p.bracketEndMm]) if (q) top = Math.max(top, dot(q, up));
    if (p.kind === 'coil') top = Math.max(top, dot(p.centerMm, up) + p.lengthMm / 2);
    if (p.kind === 'torus_ring') top = Math.max(top, p.majorRadiusMm);
  }
  return top;
}
