import { compareSupportLoadMethods } from '../../3d-analysis/solvers/supportLoadCompare.js';
import { GRAVITY_M_S2 } from '../../3d-analysis/solvers/segmentMass.js';

// BM-16: the shared LOADCALC ⇄ Simplified hand case. Two equal 6 m spans on three
// rest supports, 12 kN in all (6 kN per span, uniform). Textbook continuous beam:
// R = 3/8, 10/8, 3/8 × wL = 2,250 / 7,500 / 2,250 N. Equal share gives 3,000 / 6,000 / 3,000 N.
const SPAN_MM = 6000, SPAN_WEIGHT_N = 6000;
const rest = (id) => ({ supportType: 'support', supportTag: `rest-${id}`, restraint: { x: true, y: true, z: true }, frictionFactor: 0.3 });
const GEOMETRY = Object.freeze({
  id: 'BM-16', title: 'Two-span support loads (LOADCALC hand case)', unit: 'mm', material: 'Carbon Steel', tInstall: 70, tOperate: 70,
  basis: 'Textbook two-span continuous beam, uniform load; the same case is tested in LOADCALC.',
  nodes: ['A', 'B', 'C'].map((id, i) => ({ id, x: i * SPAN_MM, y: 0, z: 0, restraint: 'SUPPORT', meta: { sketcherType: 'support', sketcherSupport: rest(id) } })),
  segments: [['S1', 'A', 'B'], ['S2', 'B', 'C']].map(([id, a, b]) => ({ id, startNodeId: a, endNodeId: b, type: 'PIPE', diameter: 150, thickness: 7.11, material: 'CARBON STEEL', meta: { nps: 6, schedule: '40', od_mm: 168.3, wall_mm: 7.11, massKg: SPAN_WEIGHT_N / GRAVITY_M_S2 } })),
});
export const EXPECTED_N = Object.freeze({
  equalShare_N: { A: 3000, B: 6000, C: 3000 },
  threeMoment_N: { A: 2250, B: 7500, C: 2250 },
  frame_N: { A: 2250, B: 7500, C: 2250 },
});

export const loadTwoSpan = () => ({ geometry: structuredClone(GEOMETRY), settings: { tInstall: 70, tOperate: 70 } });

/** Canonical geometry → 3D Calc model. A segment's meta.massKg is its whole weight (no pipe, fluid or insulation on top). */
export function twoSpanModel(geometry) {
  const byId = new Map(geometry.nodes.map((n) => [n.id, n]));
  const length = (s) => { const a = byId.get(s.startNodeId), b = byId.get(s.endNodeId); return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); };
  return {
    nodes: Object.fromEntries(geometry.nodes.map((n) => [n.id, { id: n.id, point: { x_mm: n.x, y_mm: n.y, z_mm: n.z } }])),
    segments: geometry.segments.map((s) => ({
      id: s.id, type: s.type, startNode: s.startNodeId, endNode: s.endNodeId, length_mm: length(s),
      pipe: { od_mm: s.meta.od_mm, wall_mm: s.meta.wall_mm, materialDensity_kg_m3: 7850 },
      component: { componentWeight_kg: s.meta.massKg, weightIncludesBody: true },
      contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 },
    })),
    supports: geometry.nodes.filter((n) => n.meta?.sketcherSupport).map((n) => ({ id: n.meta.sketcherSupport.supportTag, nodeId: n.id, type: n.meta.sketcherSupport.supportType, restraint: n.meta.sketcherSupport.restraint })),
  };
}

export function compareTwoSpan(geometry) {
  const compare = compareSupportLoadMethods(twoSpanModel(geometry), { verticalAxis: 'Z' });
  const rows = [];
  for (const [key, byNode] of Object.entries(EXPECTED_N)) {
    for (const [nodeId, expected] of Object.entries(byNode)) {
      const actual = compare.rows.find((r) => r.nodeId === nodeId)?.[key] ?? null;
      const error = Number.isFinite(actual) ? Math.abs(actual - expected) : null;
      rows.push({ key: `${key.replace('_N', '')}.${nodeId}.reaction_N`, expected, actual, error, tolerance: 0.01, passed: error !== null && error <= 0.01 });
    }
  }
  const passed = rows.filter((r) => r.passed).length;
  return { id: 'BM-16', scope: 'Vertical support loads by equal share, three-moment and frame on the textbook two-span case; the frame and three-moment must give 3/8, 10/8, 3/8 × wL.', passed, total: rows.length, percent: 100 * passed / rows.length, rows, compare: { ...compare, results: undefined } };
}
