import assert from 'node:assert/strict';
import test from 'node:test';
import { analysisToSketcher } from '../src/3d-analysis/project/analysisToSketcher.js';
import { sketcherToCanonicalGeometry, canonicalGeometryToSketcher } from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { canonicalToGC3D } from '../src/core/geometry/adapters/canonicalToGC3D.js';
import { exportSketchGraphToPCFX, importPCFXToSketchGraph } from '../src/core/pcfx/pcfxRoundtripAdapter.js';
import { exportEngineeringPcf, importEngineeringPcf } from '../src/core/pcfx/engineeringPcf.js';

const nodes = {
  A: { pos: [0, 0, 0], type: 'anchor', label: 'A', supportType: 'anchor', restraint: {} },
  B: { pos: [3000, 0, 0], type: 'elbow', label: 'B', supportType: '', restraint: {} },
  R: { pos: [3000, 2000, 0], type: 'rest', label: 'R', supportType: 'rest', restraint: { x: true }, gap_mm: 3, frictionFactor: 0.3 },
};
const segments = [
  { id: 'S1', startNode: 'A', endNode: 'B', compType: 'PIPE', od_in: 168.3 / 25.4, wt_in: 7.11 / 25.4, material: 'A106-B', fluidDensity_kg_m3: 1000 },
  { id: 'S2', startNode: 'B', endNode: 'R', compType: 'ELBOW', od_in: 168.3 / 25.4, wt_in: 7.11 / 25.4, material: 'A106-B' },
];

test('3D Calc model survives the trip through canonical geometry into the Sketcher', () => {
  const sketch = analysisToSketcher(nodes, segments);
  const back = canonicalGeometryToSketcher(sketcherToCanonicalGeometry(sketch.nodes, sketch.segments));
  assert.deepEqual(back.nodes.R.pos, [3000, 2000, 0]);
  assert.equal(back.nodes.A.type, 'anchor');
  assert.equal(back.nodes.B.type, 'elbow');
  assert.equal(back.nodes.R.supportType, 'rest');
  assert.equal(back.nodes.R.properties.gap_mm, 3);
  assert.equal(back.nodes.R.frictionFactor, 0.3);
  assert.deepEqual(back.nodes.R.restraint, { x: true });
  const s1 = back.segments.find((s) => s.id === 'S1');
  assert.ok(Math.abs(s1.properties.od_mm - 168.3) < 1e-9);
  assert.ok(Math.abs(s1.properties.wall_mm - 7.11) < 1e-9);
  assert.equal(s1.properties.material, 'A106-B');
  assert.equal(s1.properties.fluidDensity_kg_m3, 1000);
  assert.equal(back.segments.find((s) => s.id === 'S2').properties.type, 'ELBOW');
});

test('an edited section (od_in) wins over a stale catalog od_mm', () => {
  const sketch = analysisToSketcher(nodes, [{ ...segments[0], od_mm: 100, od_in: 4 }]);
  assert.equal(sketch.segments[0].properties.od_mm, 4 * 25.4);
});

test('geometry exchange retains explicit 3D Calc rigids without reinterpreting legacy catalog flags', () => {
  const graph = analysisToSketcher(nodes, segments.map((segment, i) => ({ ...segment, dn_mm: 150, ...(i === 0 ? { rigid: true } : {}) })));
  const pcfx = importPCFXToSketchGraph(exportSketchGraphToPCFX(graph));
  assert.equal(pcfx.segments.find(segment => segment.id === 'S1').properties.calc3dRigid, true);
  const geometry = sketcherToCanonicalGeometry(graph.nodes, graph.segments);
  geometry.segments.find(segment => segment.id === 'S2').meta.rigid = true;
  const restored = canonicalToGC3D(importEngineeringPcf(exportEngineeringPcf(geometry)).geometry);
  assert.equal(restored.segments.find(segment => segment.id === 'S1').rigid, true);
  assert.equal(restored.segments.find(segment => segment.id === 'S2').rigid, undefined);
});
