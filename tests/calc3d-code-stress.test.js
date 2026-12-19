// B31.3 code stress on Load cases (PCD) (step S6b of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
// Gates are hand formulas; PCD evaluates ASME B31.3-2022 eq. (17) and (23a–d).
import test from 'node:test';
import assert from 'node:assert/strict';
import { solvePcdLoadCases } from '../src/3d-analysis/solvers/pcdLoadCases.js';
import { codeAllowables, normalizeCodeBasis } from '../src/3d-analysis/model/codeAllowables.js';
import { supportLoadOptionsOf, pressureMPaOf } from '../src/3d-analysis/store/supportLoadOptions.js';
import * as calc3dSif from '../src/3d-analysis/GC3DSIFEngine.js';
import * as calc3dUnits from '../src/3d-analysis/GC3DUnitConverter.js';
import * as sharedSif from '../src/core/solvers/gc3d/GC3DSIFEngine.js';
import * as sharedUnits from '../src/core/solvers/gc3d/GC3DUnitConverter.js';
import { parseCalc3DProject, buildCalc3DProject } from '../src/3d-analysis/project/calc3DProject.js';

const { getSIFData } = calc3dSif;
const OD = 168.3, T = 7.11, MPA_PER_PSI = 0.006894757293168;
const pipe = { od_mm: OD, wall_mm: T, materialDensity_kg_m3: 7850 };
const node = (id, x, y = 0, z = 0) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, startNode, endNode, length_mm) => ({ id, type: 'PIPE', startNode, endNode, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const ALL = { x: true, y: true, z: true, rx: true, ry: true, rz: true };
const anchor = (nodeId) => ({ id: `SUP-${nodeId}`, nodeId, type: 'anchor', restraint: ALL });
const PARAMS = { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 0, Sc_psi: 20000, Sh_psi: 19400, f: 1, corrosionAllowance_in: 0 };
const E = PARAMS.E_psi * MPA_PER_PSI;
const code = (params = PARAMS, source = 'Test basis: B31.3-2022 Table A-1, A106 B') => codeAllowables(params, { source });
const near = (actual, expected, label, tol = 1e-6 * Math.max(1, Math.abs(expected))) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected}`);
const section = (od, di) => ({ I: (Math.PI * (od ** 4 - di ** 4)) / 64, Z: (Math.PI * (od ** 4 - di ** 4)) / (32 * od), Ai: (Math.PI * di ** 2) / 4, A: (Math.PI * (od ** 2 - di ** 2)) / 4 });
const row = (run, cat, id) => run.code.find((c) => c.id === cat).rows.find((r) => r.segmentId === id);

test('3D Calc uses the shared SIF formulas and unit conversions, not its own copies', () => {
  assert.deepEqual({ ...calc3dSif }, { ...sharedSif }); assert.equal(calc3dSif.getSIFData, sharedSif.getSIFData);
  assert.deepEqual({ ...calc3dUnits }, { ...sharedUnits }); assert.equal(calc3dUnits.UC, sharedUnits.UC);
});

test('allowables: Sh, S_A = f(1.25Sc + 0.25Sh), 1.33Sh; no ratio until a source is given', () => {
  const a = code();
  near(a.sustained_MPa, 19400 * MPA_PER_PSI, 'Sh');
  near(a.range_MPa, (1.25 * 20000 + 0.25 * 19400) * MPA_PER_PSI, 'S_A');
  near(a.occasional_MPa, 1.33 * 19400 * MPA_PER_PSI, '1.33 Sh');
  assert.equal(a.ready, true);
  const none = code(PARAMS, '  ');
  assert.equal(none.ready, false);
  assert.deepEqual(none.missing, ['a source for the allowables']);
  assert.deepEqual(normalizeCodeBasis(null), { source: '', sustainedSifMultiplier: 0.75 });
});

// Cantilever 3 m, anchored at A, free at B: weight + 2 MPa.
const cantilever = () => ({ nodes: Object.fromEntries([node('A', 0), node('B', 3000)]), segments: [seg('S1', 'A', 'B', 3000)], supports: [anchor('A')] });

test('S_L by hand: P·di²/(do²−di²) + M/Z at the anchor, M = wL²/2; ratio = S_L/Sh', () => {
  const run = solvePcdLoadCases(cantilever(), { params: PARAMS, pressure_MPa: 2, code: code() });
  const w = run.cases[0].rows.find((r) => r.nodeId === 'A').F_N.Z / 3000; // the anchor carries the whole weight
  const di = OD - 2 * T, s = section(OD, di);
  const SL = (2 * di ** 2) / (OD ** 2 - di ** 2) + (w * 3000 ** 2) / 2 / s.Z;
  const sus = row(run, 'SUS', 'S1');
  near(sus.stress_MPa, SL, 'S_L');
  near(sus.ratio, SL / (19400 * MPA_PER_PSI), 'ratio');
  assert.equal(sus.note, null);
  // Thin-wall PD/4t reads higher; the code uses the pressure area.
  assert.ok((2 * OD) / (4 * T) > (2 * di ** 2) / (OD ** 2 - di ** 2));
  // No source: the stress stays, the ratio goes.
  const held = row(solvePcdLoadCases(cantilever(), { params: PARAMS, pressure_MPa: 2, code: code(PARAMS, '') }), 'SUS', 'S1');
  near(held.stress_MPa, SL, 'S_L, no source');
  assert.equal(held.ratio, null);
});

test('S_L uses the section less the corrosion allowance (1.5 mm inside)', () => {
  const params = { ...PARAMS, corrosionAllowance_in: 1.5 / 25.4 };
  const run = solvePcdLoadCases(cantilever(), { params, pressure_MPa: 2, code: code(params) });
  const w = run.cases[0].rows.find((r) => r.nodeId === 'A').F_N.Z / 3000;
  const di = OD - 2 * T + 3, s = section(OD, di);
  near(row(run, 'SUS', 'S1').stress_MPa, (2 * di ** 2) / (OD ** 2 - di ** 2) + (w * 3000 ** 2) / 2 / s.Z, 'S_L corroded');
});

test('S_E by hand: guided cantilever moved 10 mm sideways gives 6EIΔ/L² / Z; ratio = S_E/S_A', () => {
  const model = { nodes: Object.fromEntries([node('A', 0), node('B', 3000)]), segments: [seg('S1', 'A', 'B', 3000)], supports: [anchor('A'), anchor('B')] };
  const run = solvePcdLoadCases(model, { params: PARAMS, movements_in: { B: { y: 10 / 25.4 } }, pressure_MPa: 2, code: code() });
  const s = section(OD, OD - 2 * T), SE = (6 * E * s.I * 10) / 3000 ** 2 / s.Z;
  const exp = row(run, 'EXP', 'S1');
  near(exp.stress_MPa, SE, 'S_E');
  near(exp.ratio, SE / code().range_MPa, 'ratio');
  assert.equal(exp.sif, 1);
});

test('sharp corners (chords): App D LR elbow matches hand; it acts on a 1.5 OD bend zone only; the straight rest has i = 1', () => {
  const D = OD / 25.4, t = T / 25.4, r2 = (D - t) / 2, h = (t * 1.5 * D) / r2 ** 2;
  const sif = getSIFData('ELBOW', D, t, true, 'LR');
  near(sif.i_i, 0.9 / h ** (2 / 3), 'i_i'); near(sif.i_o, 0.75 / h ** (2 / 3), 'i_o');
  const lBend = (fittingData) => ({
    nodes: Object.fromEntries([node('A', 0), node('B', 6000), node('C', 6000, 4000)]),
    segments: [seg('S1', 'A', 'B', 6000), seg('S2', 'B', 'C', 4000)], supports: [anchor('A'), anchor('C')], fittingData,
  });
  const heat = { ...PARAMS, deltaT_F: 300 };
  const own = solvePcdLoadCases(lBend({ S1: { ...sif, i_i: 2.5 } }), { params: heat, code: code(heat), elbows: 'CHORDS' });
  const bare = solvePcdLoadCases(lBend({}), { params: heat, code: code(heat), elbows: 'CHORDS' });
  const piece = (run, id, zone) => row(run, 'EXP', id).pieces.find((p) => p.zone === zone);
  near(piece(own, 'S1', 'bend').sif, 2.5, 'model row used');
  assert.match(piece(own, 'S1', 'bend').note, /model row/u);
  near(piece(bare, 'S1', 'bend').sif, sif.i_i, 'assumed LR elbow');
  assert.match(piece(bare, 'S2', 'bend').note, /assumed LR elbow/u);
  near(piece(bare, 'S1', 'straight').sif, 1, 'straight rest');
  // The zone is 1.5 OD long and sits at the bend (B is 6000 mm along S1).
  assert.ok(piece(bare, 'S1', 'bend').position_mm >= 6000 - 1.5 * OD - 1e-6);
  // At the bend the zone stress is about i x the straight stress next to it.
  // S1's straight part peaks at the zone edge (5748 mm): the bend zone is i x a slightly larger moment.
  const zb = piece(bare, 'S1', 'bend'), zs = piece(bare, 'S1', 'straight');
  near(zs.position_mm, 6000 - 1.5 * OD, 'straight peak at the zone edge', 1e-6);
  assert.ok(zb.stress_MPa / zb.sif > zs.stress_MPa && zb.stress_MPa / zb.sif < 1.1 * zs.stress_MPa, `${zb.stress_MPa} / ${zb.sif} vs ${zs.stress_MPa}`);
  near(row(bare, 'SUS', 'S1').pieces.find((p) => p.zone === 'bend').sif, 0.75 * sif.i_i, 'sustained 0.75 i');
  // Splitting a member does not change the loads.
  const plain = solvePcdLoadCases(lBend({}), { params: heat, elbows: 'CHORDS' });
  for (const c of ['SUS', 'OPE']) for (const r of plain.cases.find((x) => x.id === c).rows) {
    const q = bare.cases.find((x) => x.id === c).rows.find((x) => x.supportId === r.supportId);
    for (const k of ['X', 'Y', 'Z']) near(q.F_N[k], r.F_N[k], `${c} ${r.supportId} F${k}`, 1e-6 * Math.max(1, Math.abs(r.F_N[k])));
  }
});

test('OCC: checked against 1.33 Sh and includes the sustained load', () => {
  const run = solvePcdLoadCases(cantilever(), { params: PARAMS, pressure_MPa: 2, occasional: { enabled: true, gx: 0, gy: 0.5, gz: 0 }, code: code() });
  const occ = row(run, 'OCC', 'S1'), sus = row(run, 'SUS', 'S1');
  near(occ.allowable_MPa, 1.33 * 19400 * MPA_PER_PSI, 'allowable');
  assert.ok(occ.stress_MPa > sus.stress_MPa);
  assert.ok(Number.isFinite(occ.ratio));
});

test('pressure stretch: a pipe held at both ends pushes its anchors with (1 − 2ν)·P·Ai', () => {
  const model = { nodes: Object.fromEntries([node('A', 0), node('B', 6000)]), segments: [seg('S1', 'A', 'B', 6000)], supports: [anchor('A'), anchor('B')] };
  const run = solvePcdLoadCases(model, { params: PARAMS, pressure_MPa: 5 });
  const { Ai } = section(OD, OD - 2 * T);
  near(Math.abs(run.cases[0].rows.find((r) => r.nodeId === 'A').F_N.X), (1 - 2 * 0.3) * 5 * Ai, 'anchor axial', 1e-3);
  assert.equal(run.code, null, 'no code stress without allowables');
});

test('wiring: options carry pressure, allowables and the saved sustained SIF multiplier', () => {
  const options = supportLoadOptionsOf({ supportLoadMethod: 'LOAD_CASES_PCD', verticalAxis: 'Z', params: PARAMS, nodes: {}, loadCases: { pressure: { value: 10, unit: 'barg' } }, codeBasis: { source: 'Class A1' } });
  near(options.cases.pressure_MPa, 1, '10 barg = 1 MPa');
  assert.equal(options.cases.code.source, 'Class A1');
  assert.equal(options.cases.code.sustainedSifMultiplier, 0.75);
  near(pressureMPaOf({ pressure: { value: 145.0377, unit: 'psig' } }), 1, '145 psig', 1e-6);
  for (const sustainedSifMultiplier of [0.75, 1]) {
    const codeBasis = { source: 'Class A1', sustainedSifMultiplier };
    const saved = buildCalc3DProject({ nodes: {}, segments: [], params: PARAMS, codeBasis });
    assert.deepEqual(parseCalc3DProject(JSON.stringify(saved)).codeBasis, codeBasis);
  }
  const oldProject = buildCalc3DProject({ nodes: {}, segments: [], params: PARAMS });
  oldProject.codeBasis = { source: 'Class A1' };
  assert.deepEqual(parseCalc3DProject(oldProject).codeBasis, { source: 'Class A1', sustainedSifMultiplier: 0.75 });
  assert.equal(normalizeCodeBasis({ sustainedSifMultiplier: 0.9 }).sustainedSifMultiplier, 0.75);
});
