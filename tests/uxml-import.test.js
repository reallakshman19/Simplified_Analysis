// UXML import (GLB-PCF-2.5-Editor "Export UXML") into 3D Calc. The two fixtures were written by the
// editor's own export code (reallakshman19/GLB-PCF-2.5-Editor at c9b0020):
// - glb-pcf-route-z.uxml: a drafted route (Export UXML of the route engine): 6" Sch 40,
//   (0,0,0) -> (6000,0,0) -> (6000,4000,0) -> (6000,4000,3000), anchors at both ends, a rest at
//   3000 mm and a rest+guide at mid second run. Pipes run corner to corner, elbows over the corners.
// - glb-pcf-pcf-scene.uxml: a PCF-style scene: 4" Sch 40, flange-valve-flange between pipe ends,
//   a tee with a branch, an elbow whose pipes stop short of the corner, five supports.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { uxmlToCanonical } from '../src/core/geometry/adapters/uxmlToCanonical.js';
import { uxmlSupport } from '../src/core/geometry/adapters/uxmlSupports.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { build3DSimplifiedModelContract } from '../src/3d-analysis/model/3dSimplifiedModelContract.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/uxml/${name}`, import.meta.url), 'utf8');
const lengthOf = (g, s) => { const a = g.nodes.find((n) => n.id === s.startNodeId), b = g.nodes.find((n) => n.id === s.endNodeId); return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); };
const at = (g, x, y, z) => g.nodes.find((n) => Math.hypot(n.x - x, n.y - y, n.z - z) < 1e-6);
const near = (a, b, label, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);

test('drafted route: one connected route, corners kept sharp, supports cut the pipe', () => {
  const { geometry: g, notes } = uxmlToCanonical(fixture('glb-pcf-route-z.uxml'));
  assert.equal(g.segments.length, 5);
  assert.equal(g.nodes.length, 6);
  near(g.segments.reduce((s, x) => s + lengthOf(g, x), 0), 13000, 'route length'); // 6000 + 4000 + 3000
  // 6" Sch 40 (ASME B36.10): OD 6.625 in = 168.275 mm, wall 0.280 in = 7.112 mm.
  for (const s of g.segments) { near(s.meta.od_mm, 168.275, 'OD', 1e-9); near(s.meta.wall_mm, 7.112, 'wall', 1e-9); assert.equal(s.meta.schedule, '40'); }
  assert.equal(at(g, 0, 0, 0).restraint, 'ANCHOR');
  assert.equal(at(g, 3000, 0, 0).restraint, 'SUPPORT');
  assert.equal(at(g, 6000, 2000, 0).restraint, 'GUIDE');
  assert.equal(at(g, 6000, 4000, 3000).restraint, 'ANCHOR');
  assert.equal(at(g, 6000, 0, 0).restraint, 'FREE');
  assert.deepEqual(notes, ['2 elbow(s) drawn over a pipe corner: 3D Calc makes its own bend at each corner.']);
});

test('PCF-style scene: inline parts, tee branch, elbow legs, line stop, rest gap', () => {
  const { geometry: g, supportExtras, notes } = uxmlToCanonical(fixture('glb-pcf-pcf-scene.uxml'));
  const types = g.segments.map((s) => s.type).sort();
  assert.deepEqual(types.filter((t) => t !== 'PIPE'), ['ELBOW', 'ELBOW', 'FLANGE', 'FLANGE', 'VALVE']);
  assert.equal(g.nodes.length, 16);
  // 4" Sch 40: OD 4.500 in = 114.3 mm, wall 0.237 in = 6.0198 mm.
  for (const s of g.segments) { near(s.meta.od_mm, 114.3, 'OD', 1e-9); near(s.meta.wall_mm, 6.0198, 'wall', 1e-9); }
  const tee = at(g, 4150, 0, 0);
  assert.deepEqual(tee.meta.sourceRoles, ['tee-origin']);
  assert.equal(g.segments.filter((s) => s.startNodeId === tee.id || s.endNodeId === tee.id).length, 3);
  assert.deepEqual(at(g, 6152.4, 0, 0).meta.sourceRoles, ['centre-point']);
  assert.equal(at(g, 2100, 0, 0).restraint, 'FREE'); // flange-valve joint
  const stop = at(g, 5000, 0, 0);
  assert.equal(stop.restraint, 'SUPPORT');
  assert.deepEqual(stop.meta.sketcherSupport.restraint, { x: true }); // the pipe axis
  assert.deepEqual(supportExtras, { [at(g, 1000, 0, 0).id]: { gap_mm: 2 } });
  assert.deepEqual(notes, []);
  // Everything is one connected piece.
  const adj = new Map(g.nodes.map((n) => [n.id, []]));
  for (const s of g.segments) { adj.get(s.startNodeId).push(s.endNodeId); adj.get(s.endNodeId).push(s.startNodeId); }
  const seen = new Set(['U1']), stack = ['U1'];
  while (stack.length) for (const m of adj.get(stack.pop())) if (!seen.has(m)) { seen.add(m); stack.push(m); }
  assert.equal(seen.size, g.nodes.length);
});

test('support kinds: editor tokens to 3D Calc kinds; unknown kept free with a note', () => {
  const s = (kind) => uxmlSupport({ id: 'S', rawAttributes: { 'SUPPORT-KIND': kind } }, null, 'y', 'z');
  assert.equal(s('ANCHOR').sketcherType, 'anchor');
  assert.equal(s('REST').sketcherType, 'support');
  assert.equal(s('REST+GUIDE').sketcherType, 'guide');
  assert.equal(s('GUIDE').sketcherType, 'guide');
  assert.equal(s('SPRING').sketcherType, 'spring');
  assert.match(s('SPRING').note, /enter its rate/);
  assert.deepEqual(s('REST+LINESTOP').flags, { y: true });
  assert.deepEqual(s('LINESTOP').flags, { y: true, z: false });
  assert.equal(s('HANGER').sketcherType, 'free');
  assert.match(s('HANGER').note, /does not know/);
});

test('file guards: XML prolog read, unknown units and non-UXML refused', () => {
  const text = fixture('glb-pcf-route-z.uxml');
  assert.equal(uxmlToCanonical(`<?xml version="1.0" encoding="UTF-8"?>\n${text}`).geometry.segments.length, 5);
  assert.throws(() => uxmlToCanonical(text.replace('&quot;coordinates&quot;:&quot;MM&quot;', '&quot;coordinates&quot;:&quot;FURLONG&quot;')), /does not read/);
  assert.throws(() => uxmlToCanonical('<PCF/>'), /UXML root element not found/);
});

test('3D Calc: the drafted route imports with its supports, gap and section, and runs', () => {
  const store = useAnalysisStore;
  const result = uxmlToCanonical(fixture('glb-pcf-pcf-scene.uxml'), { verticalAxis: store.getState().verticalAxis });
  assert.equal(store.getState().importFromUxmlResult(result), true);
  const s = store.getState();
  assert.equal(s.segments.length, 15);
  const model = build3DSimplifiedModelContract({ nodes: s.nodes, segments: s.segments, fittingData: s.fittingData, params: s.params, verticalAxis: s.verticalAxis, source: 'test' });
  const byPoint = (x) => model.supports.find((p) => Math.abs(model.nodes[p.nodeId].point.x_mm - x) < 1e-6 && Math.abs(model.nodes[p.nodeId].point.y_mm) < 1e-6);
  assert.deepEqual(model.supports.map((p) => p.type).sort(), ['anchor', 'anchor', 'guide', 'support', 'support']);
  assert.equal(byPoint(1000).gap_mm, 2);
  assert.equal(byPoint(5000).restraint.x, true); // line stop: pipe axis held
  assert.equal(byPoint(5000).restraint.z, true); // and the rest holds the vertical
  near(s.segments[0].od_mm, 114.3, 'OD in the store', 1e-9);
  assert.equal(s.overallResult, 'BRANCH_SCREENING_ONLY'); // a tee routes 3D Calc to branch screening
  // The drafted Z-route has no branch: GC3D runs on its legs.
  assert.equal(store.getState().importFromUxmlResult(uxmlToCanonical(fixture('glb-pcf-route-z.uxml'))), true);
  assert.ok(store.getState().legResults.length > 0, 'GC3D legs');
});
