// Long-radius elbow arcs in Load cases (PCD) (step S6c of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
// The gates are hand formulas: unit-load integration with the App D flexibility on the arc, the
// arc geometry, the arc weight and the App D factors. PCD solves; nothing is checked against PCD's
// own fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solvePcdLoadCases, loadCaseInput } from '../src/3d-analysis/solvers/pcdLoadCases.js';
import { appDElbow, longRadiusMm, npsOfOd } from '../src/3d-analysis/solvers/pcdArcs.js';
import { runPcdSolver } from '../src/core/pcd/pcdApi.js';
import { codeAllowables } from '../src/3d-analysis/model/codeAllowables.js';
import { applyLoadCaseEdit, normalizeLoadCases } from '../src/3d-analysis/model/loadCases.js';
import { supportLoadOptionsOf } from '../src/3d-analysis/store/supportLoadOptions.js';

const OD = 168.3, T = 7.11, MPA_PER_PSI = 0.006894757293168, R6 = 1.5 * 6 * 25.4;
const pipe = { od_mm: OD, wall_mm: T, materialDensity_kg_m3: 7850 };
const node = (id, x, y = 0, z = 0) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, startNode, endNode, length_mm, p = pipe) => ({ id, type: 'PIPE', startNode, endNode, length_mm, pipe: p, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const ALL = { x: true, y: true, z: true, rx: true, ry: true, rz: true };
const anchor = (nodeId) => ({ id: `SUP-${nodeId}`, nodeId, type: 'anchor', restraint: ALL });
const PARAMS = { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 0, Sc_psi: 20000, Sh_psi: 19400, f: 1, corrosionAllowance_in: 0 };
const E = PARAMS.E_psi * MPA_PER_PSI, G = E / 2.6, ro = OD / 2, ri = ro - T;
const I = (Math.PI / 4) * (ro ** 4 - ri ** 4), A = Math.PI * (ro ** 2 - ri ** 2);
const near = (actual, expected, label, tol = 1e-6 * Math.max(1, Math.abs(expected))) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected}`);
const L1 = 3000, L2 = 2000;
// Anchor A, corner B, free end C: an L in the horizontal X-Y plane (Z up).
const lCantilever = (extra = {}) => ({ nodes: Object.fromEntries([node('A', 0), node('B', L1), node('C', L1, L2)]), segments: [seg('S1', 'A', 'B', L1), seg('S2', 'B', 'C', L2)], supports: [anchor('A')], ...extra });

/** Tip movement of C under a unit load, solved by PCD with no gravity. */
function tipCompliance(load, arcMaxAngleDeg) {
  const input = loadCaseInput(lCantilever(), { params: PARAMS });
  const baseSettings = { ...input.baseSettings, accelerationMmS2: [0, 0, 0], ...(arcMaxAngleDeg ? { arcMaxAngleDeg } : {}), nodeOverrides: { C: { loads: load } } };
  return runPcdSolver('piping-load-cases', { geometry: input.geometry, cases: [input.cases[0]], ranges: [], baseSettings }).results.cases.SUS.frame.results.nodeResults.C.displacement;
}

/** Unit-load integral: sum of M m k / EI + T t / GJ + N n / EA over the line, midpoint rule. */
function integrate(pieces) {
  let d = 0;
  for (const { len, terms } of pieces) for (let j = 0; j < 20000; j += 1) {
    const s = (j + 0.5) / 20000, [mb, mt, n, k] = terms(s);
    d += ((mb ** 2 * k) / (E * I) + mt ** 2 / (G * 2 * I) + n ** 2 / (E * A)) * (len / 20000);
  }
  return d;
}

test('LR radius and App D factors by hand: R = 1.5 NPS; h = tR/r², k = 1.65/h, i = 0.9/h^⅔ and 0.75/h^⅔', () => {
  assert.equal(npsOfOd(168.3), 6); assert.equal(npsOfOd(21.3), 0.5); assert.equal(npsOfOd(406.4), 16); assert.equal(npsOfOd(170), null);
  near(longRadiusMm(6), 228.6, 'R 6"'); near(longRadiusMm(0.5), 38.1, 'R 1/2" (B16.9: 1.5 in)'); near(longRadiusMm(16), 609.6, 'R 16"');
  const r = (OD - T) / 2, h = (T * R6) / r ** 2, f = appDElbow(pipe, R6);
  near(f.h, h, 'h'); near(f.k, 1.65 / h, 'k'); near(f.i_i, 0.9 / h ** (2 / 3), 'i_i'); near(f.i_o, 0.75 / h ** (2 / 3), 'i_o');
});

test('arc geometry: each leg cut back by R tan(θ/2); the arc meets both legs at a tangent; 90° and 45°', () => {
  for (const deg of [90, 45]) {
    const th = (deg * Math.PI) / 180, c = [L1 + L2 * Math.cos(th), L2 * Math.sin(th)];
    const model = { nodes: Object.fromEntries([node('A', 0), node('B', L1), node('C', ...c)]), segments: [seg('S1', 'A', 'B', L1), seg('S2', 'B', 'C', L2)], supports: [anchor('A'), anchor('C')] };
    const g = loadCaseInput(model, { params: PARAMS }).geometry, at = (id) => g.nodes.find((n) => n.id === id);
    const elbow = g.segments.find((s) => s.type === 'ELBOW'), t = R6 * Math.tan(th / 2);
    near(at('B~e1').x, L1 - t, `${deg}° cut on S1`);
    near(Math.hypot(at('B~e2').x - L1, at('B~e2').y), t, `${deg}° cut on S2`);
    const { centerMm, sweepRad } = elbow.meta.arc;
    near(Math.hypot(at('B~e1').x - centerMm[0], at('B~e1').y - centerMm[1]), R6, 'radius at start');
    near(Math.hypot(at('B~e2').x - centerMm[0], at('B~e2').y - centerMm[1]), R6, 'radius at end');
    near(sweepRad, th, 'sweep');
    assert.ok(!g.nodes.some((n) => n.id === 'B'), 'the sharp corner is gone');
  }
});

test('hand case: cantilever round a 90° LR elbow, tip load in plane and out of plane, k on the arc (unit-load method)', () => {
  const f = appDElbow(pipe, R6), q = Math.PI / 2;
  const arcPoint = (s) => [L1 - R6 + R6 * Math.sin(q * s), R6 - R6 * Math.cos(q * s)], tangent = (s) => [Math.cos(q * s), Math.sin(q * s)];
  // In plane, unit load +X at C: bending about Z = -(L2 - y); axial = the X part of the tangent.
  const inPlane = integrate([
    { len: L1 - R6, terms: () => [L2, 0, 1, 1] },
    { len: R6 * q, terms: (s) => [L2 - arcPoint(s)[1], 0, tangent(s)[0], f.k] },
    { len: L2 - R6, terms: (s) => [(L2 - R6) * (1 - s), 0, 0, 1] },
  ]);
  // Out of plane, unit load +Z at C: the lever (L2 - y, -(L1 - x)) splits into bending and torsion.
  const lever = (s) => { const [x, y] = arcPoint(s); return [L2 - y, -(L1 - x)]; };
  const outPlane = integrate([
    { len: L1 - R6, terms: (s) => [L1 - s * (L1 - R6), L2, 0, 1] },
    { len: R6 * q, terms: (s) => { const [mx, my] = lever(s), [tx, ty] = tangent(s); return [mx * ty - my * tx, mx * tx + my * ty, 0, f.k]; } },
    { len: L2 - R6, terms: (s) => [(L2 - R6) * (1 - s), 0, 0, 1] },
  ]);
  near(tipCompliance({ x: 1 }, 0.5)[0], inPlane, 'in plane, fine arc', 1e-5 * inPlane);
  near(tipCompliance({ z: 1 }, 0.5)[2], outPlane, 'out of plane, fine arc', 2e-5 * outPlane);
  // PCD's default 5° pieces stay within 0.05 %.
  near(tipCompliance({ x: 1 })[0], inPlane, 'in plane, 5° pieces', 5e-4 * inPlane);
  near(tipCompliance({ z: 1 })[2], outPlane, 'out of plane, 5° pieces', 5e-4 * outPlane);
});

test('weight: the arc carries the two cut-back pieces (2 w T), so the total is the model\'s w (L1 + L2), as every method', () => {
  const run = solvePcdLoadCases(lCantilever(), { params: PARAMS });
  const w = ((A * 1e-6 * 7850) * 9.80665) / 1000; // N per mm
  const sus = run.cases.find((c) => c.id === 'SUS').rows[0];
  near(sus.F_N.Z, w * (L1 + L2), 'Fz', 1e-6 * w * L1);
  const input = loadCaseInput(lCantilever(), { params: PARAMS });
  near(input.geometry.segments.find((g) => g.type === 'ELBOW').meta.massKg * 9.80665, 2 * w * R6, 'arc weight = 2 w T (T = R at 90°)', 1e-6 * w * R6);
  const chord = solvePcdLoadCases(lCantilever(), { params: PARAMS, elbows: 'CHORDS' }).cases.find((c) => c.id === 'SUS').rows[0];
  near(chord.F_N.Z, w * (L1 + L2), 'chord Fz', 1e-6 * w * L1);
});

test('a corner stays sharp, with a note: support on it, pipe sizes differ, leg too short, tee; Sharp corners keeps all', () => {
  const notes = (model, opts = {}) => loadCaseInput(model, { params: PARAMS, ...opts });
  const onCorner = notes(lCantilever({ supports: [anchor('A'), { id: 'R-B', nodeId: 'B', type: 'rest', restraint: { z: true } }] }));
  assert.ok(onCorner.geometry.nodes.some((n) => n.id === 'B'));
  assert.match(onCorner.notes.join(' '), /Corner B: a support/u);
  const small = { od_mm: 114.3, wall_mm: 6.02, materialDensity_kg_m3: 7850 };
  const sizes = notes({ ...lCantilever(), segments: [seg('S1', 'A', 'B', L1), seg('S2', 'B', 'C', L2, small)] });
  assert.match(sizes.notes.join(' '), /differ in size/u);
  const short = notes({ nodes: Object.fromEntries([node('A', 0), node('B', 200), node('C', 200, L2)]), segments: [seg('S1', 'A', 'B', 200), seg('S2', 'B', 'C', L2)], supports: [anchor('A')] });
  assert.match(short.notes.join(' '), /too short/u);
  const tee = notes({ nodes: Object.fromEntries([node('A', 0), node('B', L1), node('C', L1, L2), node('D', L1 + 2000)]), segments: [seg('S1', 'A', 'B', L1), seg('S2', 'B', 'C', L2), seg('S3', 'B', 'D', 2000)], supports: [anchor('A'), anchor('C'), anchor('D')] });
  assert.ok(!tee.geometry.segments.some((s) => s.type === 'ELBOW'));
  assert.ok(!notes(lCantilever(), { elbows: 'CHORDS' }).geometry.segments.some((s) => s.type === 'ELBOW'));
});

test('L-bend with heat: the elbow lowers the anchor thrust; the elbow row carries App D i by plane; the corner moves', () => {
  const heat = { ...PARAMS, deltaT_F: 300 };
  const model = { ...lCantilever(), supports: [anchor('A'), anchor('C')] };
  const code = codeAllowables(heat, { source: 'Test basis' });
  const arcs = solvePcdLoadCases(model, { params: heat, code }), chords = solvePcdLoadCases(model, { params: heat, code, elbows: 'CHORDS' });
  const fx = (run) => Math.abs(run.cases.find((c) => c.id === 'OPE').rows[0].F_N.X);
  assert.ok(fx(arcs) < 0.95 * fx(chords), `${fx(arcs)} vs ${fx(chords)}`);
  const f = appDElbow(pipe, R6), exp = arcs.code.find((c) => c.id === 'EXP').rows.find((r) => r.segmentId === 'elbow B');
  assert.equal(exp.zone, 'elbow');
  near(exp.sif, f.i_i, 'range i = the larger, in plane');
  near(arcs.code.find((c) => c.id === 'SUS').rows.find((r) => r.segmentId === 'elbow B').sif, 0.75 * f.i_i, 'sustained 0.75 i');
  assert.match(exp.note, /LR elbow R 229 mm, 90°/u);
  assert.ok(Number.isFinite(arcs.cases.find((c) => c.id === 'OPE').nodeDisplacements.B?.dx_mm), 'the corner moves as its cut points');
});

test('the elbow choice is saved with the load cases and reaches Load cases (PCD) only', () => {
  assert.equal(normalizeLoadCases(null).elbows, 'ARCS');
  assert.equal(normalizeLoadCases({ elbows: 'CHORDS' }).elbows, 'CHORDS');
  assert.equal(normalizeLoadCases({ elbows: 'odd' }).elbows, 'ARCS');
  assert.equal(applyLoadCaseEdit({}, normalizeLoadCases(null), { elbows: 'CHORDS' }).loadCases.elbows, 'CHORDS');
  const state = { verticalAxis: 'Z', params: PARAMS, loadCases: { ...normalizeLoadCases(null), elbows: 'CHORDS' } };
  assert.equal(supportLoadOptionsOf({ ...state, supportLoadMethod: 'LOAD_CASES_PCD' }).cases.elbows, 'CHORDS');
  assert.equal(supportLoadOptionsOf({ ...state, supportLoadMethod: 'FRAME_PCD' }).cases, undefined);
});
test('ISO01B actual settled native arc mesh publishes exact interior DOFs without inferred stations',()=>{
 const model=lCantilever(),r=solvePcdLoadCases(model,{params:PARAMS}),c=r.cases.find(x=>x.id==='SUS'),a=c.reviewArcStations.rows[0];
 assert.equal(c.reviewArcStations.status,'COMPLETE');assert.equal(a.cornerId,'B');assert.equal(a.stations.length,19);near(a.lengthMm,Math.PI/2*R6,'physical arc length');
 for(const [i,s] of a.stations.entries()){near(s.mm,a.lengthMm*i/18,'station arc distance');near(Math.hypot(...s.point.map((v,j)=>v-a.center[j])),R6,'mesh radius');assert.equal(s.displacement.length,6);}
 const input=loadCaseInput(model,{params:PARAMS}),frame=runPcdSolver('piping-load-cases',{geometry:input.geometry,cases:[input.cases[0]],ranges:[],baseSettings:input.baseSettings}).results.cases.SUS.frame;
 for(const s of a.stations)assert.deepEqual(s.displacement,frame.results.nodeResults[s.id].displacement);
});
