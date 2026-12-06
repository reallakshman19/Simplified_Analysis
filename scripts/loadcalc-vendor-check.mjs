import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Drift guard for the read-only copy of LOADCALC's continuous-span solver,
// plus the textbook cases LOADCALC pins in its own tests.
const VENDOR_DIR = join(dirname(fileURLToPath(import.meta.url)), '../src/vendors/loadcalc-empirical-span');
const manifest = JSON.parse(readFileSync(join(VENDOR_DIR, 'VENDOR-MANIFEST.json'), 'utf8'));
const { solveContinuousSpan } = await import(pathToFileURL(join(VENDOR_DIR, 'src/index.js')).href);
const CRLF = new RegExp(String.fromCharCode(13, 10), 'g');
const LF = String.fromCharCode(10);

test('vendored LOADCALC span solver matches its manifest (drift guard)', () => {
  // Hash with LF line ends: a Windows checkout (core.autocrlf) writes CRLF.
  const bytes = Buffer.from(readFileSync(join(VENDOR_DIR, 'src/index.js'), 'utf8').replace(CRLF, LF), 'utf8');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.fileHashes['src/index.js']);
  const tree = createHash('sha256').update('src/index.js').update('\0').update(bytes).digest('hex');
  assert.equal(tree, manifest.treeSha256);
});

test('vendored LOADCALC weight master matches its manifest (drift guard)', () => {
  const dir = join(VENDOR_DIR, '../loadcalc-master-data');
  const m = JSON.parse(readFileSync(join(dir, 'VENDOR-MANIFEST.json'), 'utf8'));
  const text = readFileSync(join(dir, 'wtValveweights.json'), 'utf8').replace(CRLF, LF);
  assert.equal(createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex'), m.fileHashes['wtValveweights.json']);
  assert.equal(JSON.parse(text).length, m.rows);
});

const supports = (...mm) => mm.map((chainageMm, i) => ({ siteId: `S${i}`, chainageMm }));
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} vs ${expected}`);

test('two equal 6 m spans, 12 kN uniform: 3/8, 10/8, 3/8 of wL (2,250 / 7,500 / 2,250 N)', () => {
  const r = solveContinuousSpan({ supports: supports(0, 6000, 12000), loads: [{ startMm: 0, endMm: 12000, forceN: 12000 }] });
  assert.equal(r.status, 'RESOLVED');
  near(r.reactionsBySiteId.S0, 2250, 'end'); near(r.reactionsBySiteId.S1, 7500, 'middle'); near(r.reactionsBySiteId.S2, 2250, 'end');
});

test('three equal spans, uniform: 0.4, 1.1, 1.1, 0.4 of wL', () => {
  const r = solveContinuousSpan({ supports: supports(0, 1000, 2000, 3000), loads: [{ startMm: 0, endMm: 3000, forceN: 3000 }] });
  [400, 1100, 1100, 400].forEach((v, i) => near(r.reactionsBySiteId[`S${i}`], v, `S${i}`));
});

test('a support that would pull down is released (lift-off), total still balances', () => {
  // Point load mid-span 1 of two spans: elastic result is 13/32, 22/32, -3/32 of P.
  const r = solveContinuousSpan({ supports: supports(0, 1000, 2000), loads: [{ chainageMm: 500, forceN: 3200 }] });
  assert.deepEqual(r.releasedSiteIds, ['S2']);
  near(r.reactionsBySiteId.S0 + r.reactionsBySiteId.S1 + (r.reactionsBySiteId.S2 ?? 0), 3200, 'sum');
  near(r.reactionsBySiteId.S2 ?? 0, 0, 'released');
});
