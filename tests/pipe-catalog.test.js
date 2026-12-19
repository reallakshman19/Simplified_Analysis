// S5b: one pipe-size table for the app, PCD's pipes.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CATALOG_FILES } from '../scripts/build-pcd-catalog.mjs';
import { PIPE_CATALOG, PIPE_SECTIONS_IN, catalogDn, catalogNps, dnFromOd, findPipeRow, findPipeSectionIn, schedulesForDn } from '../src/core/pcd/pipeCatalog.js';
import { pipePropertyRows, resolvePipeProperty } from '../src/data/pipeProperties.js';
import { getAvailableSchedules, resolvePipeDimensions } from '../src/core/geometry/pipeSchedules.js';
import { getRackPipeProps } from '../src/core/solvers/piperack/dbUtils.js';
import { lumpedSettingsFrom3DCalc } from '../src/core/solvers/gc3d/calcMethods.js';

const near = (actual, expected, tol, label) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected}`);

test('the generated rows match the PCD files they came from', () => {
  for (const [file, build] of Object.entries(CATALOG_FILES)) {
    assert.equal(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), build(), `${file}: run node scripts/build-pcd-catalog.mjs`);
  }
});

test('381 pipe rows, one per size and schedule, each weighing what its OD and wall give', () => {
  assert.equal(PIPE_CATALOG.length, 381);
  assert.equal(new Set(PIPE_CATALOG.map((r) => `${r.nps}|${r.schedule}`)).size, 381);
  for (const r of PIPE_CATALOG.filter((row) => row.weight_kg_per_m)) {
    const steel = Math.PI * (r.od_mm - r.wall_mm) * r.wall_mm * 7850e-6;
    near(steel / r.weight_kg_per_m, 1, 0.03, `NPS ${r.nps} Sch ${r.schedule}, kg/m`);
  }
});

test('the inch view is B36.10M: exact inch OD, wall to 0.001 in, within rounding of the metric row', () => {
  PIPE_SECTIONS_IN.forEach((s, i) => {
    const r = PIPE_CATALOG[i];
    assert.equal(s.nominal_size, r.nps); assert.equal(s.schedule, r.schedule);
    near(s.OD * 25.4, r.od_mm, 0.41, `NPS ${r.nps} OD, mm`);
    near(s.t * 25.4, r.wall_mm, 0.013, `NPS ${r.nps} Sch ${r.schedule} wall, mm`);
  });
  const published = [[2, '40', 2.375, 0.154], [4, '80', 4.5, 0.337], [5, '40', 5.563, 0.258], [6, '40', 6.625, 0.28], [8, '160', 8.625, 0.906], [12, '40', 12.75, 0.406], [24, 'STD', 24, 0.375]];
  for (const [nps, schedule, OD, t] of published) {
    const s = findPipeSectionIn(nps, schedule);
    assert.equal(s.OD, OD); near(s.t, t, 1e-9, `NPS ${nps} Sch ${schedule} wall, in`);
  }
});

test('NPS 10 Sch 80 is 15.09 mm (0.594 in); 12.70 mm is XS. Both old inch tables had the XS wall', () => {
  assert.equal(findPipeRow(10, '80').wall_mm, 15.09); assert.equal(findPipeRow(10, 'XS').wall_mm, 12.7);
  near(resolvePipeProperty({ nps: 10, schedule: '80' }).value.wall_in, 0.594, 1e-9, 'resolver wall');
  near(resolvePipeDimensions(250, '80').wt, 15.09, 0.01, 'DN 250 wall');
  near(getRackPipeProps(10, '80').I, 245.19, 0.01, 'I, in4');
});

test('sizes by DN, NPS and OD agree', () => {
  assert.equal(catalogDn(6), 150); assert.equal(catalogNps(65), 2.5); assert.equal(catalogDn(7), null);
  assert.equal(dnFromOd(168.3), 150); assert.equal(dnFromOd(168.275), 150); assert.equal(dnFromOd(609.6), 600); assert.equal(dnFromOd(150), null);
  assert.ok(getAvailableSchedules(250).includes('120')); assert.deepEqual(getAvailableSchedules(251), []); assert.equal(schedulesForDn(150).join(' '), '5 10 40 80 120 160 STD XS XXS 5S 10S 40S 80S');
  assert.equal(findPipeRow('4', ' sch 40 ').od_mm, 114.3);
  for (const r of pipePropertyRows) assert.equal(resolvePipeProperty({ nps: r.nps, schedule: r.schedule }).status, 'PASSED');
});

test('a 24 in pipe drawn at 609.6 mm is found by the lumped methods; a missing rack size still falls back to 2 in Sch 40', () => {
  const seg = { od_mm: 609.6, wall_mm: 9.525, material: 'A106-B' };
  const out = lumpedSettingsFrom3DCalc({ segments: [seg], methodId: 'LUMPED_GUIDED_CANTILEVER' });
  assert.equal(out.settings.pipeSize, 24); assert.equal(out.settings.schedule, '20');
  const rack = getRackPipeProps(99, '40');
  assert.equal(rack.fallback, true); assert.equal(rack.nominal_size, 2); assert.equal(rack.schedule, '40');
  assert.equal(getRackPipeProps(99, '40', { allowFallback: false }).missing, true);
});
