import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const VENDOR_DIR = join(dirname(fileURLToPath(import.meta.url)), '../src/vendors/pipe-component-data');
// Hash with LF line ends: a Windows checkout (core.autocrlf) writes CRLF.
// Same rule as scripts/loadcalc-vendor-check.mjs; the vendored files are all text (.js).
const CRLF = new RegExp(String.fromCharCode(13, 10), 'g');
const LF = String.fromCharCode(10);
const lfBytes = (path) => Buffer.from(readFileSync(path, 'utf8').replace(CRLF, LF), 'utf8');
const manifest = JSON.parse(readFileSync(join(VENDOR_DIR, 'VENDOR-MANIFEST.json'), 'utf8'));

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

test('vendored pipe-component-data matches manifest hashes (drift guard)', () => {
  const tree = createHash('sha256');
  const seen = {};
  for (const p of walk(join(VENDOR_DIR, 'src'))) {
    const rel = relative(VENDOR_DIR, p).split(sep).join('/'); // manifest keys use '/'
    const bytes = lfBytes(p);
    seen[rel] = createHash('sha256').update(bytes).digest('hex');
    tree.update(rel).update('\0').update(bytes);
  }
  assert.deepEqual(seen, manifest.fileHashes, 'vendored file set or contents drifted from manifest');
  assert.equal(tree.digest('hex'), manifest.treeSha256, 'treeSha256 drifted');
});

test('fromUxmlXml plain-attribute patch is present', () => {
  const text = readFileSync(join(VENDOR_DIR, 'src/parse/fromUxmlXml.js'), 'utf8');
  assert.ok(text.includes('readPlainAttributes'));
});

test('vendored package exports the sentinel API surface', async () => {
  const pcd = await import(pathToFileURL(join(VENDOR_DIR, 'src/index.js')).href);
  for (const name of [
    'createPipeDataDb', 'enrichWithPipeData', 'toCanonicalGeometry',
    'fromCsv', 'resolveConnectivity',
  ]) {
    assert.equal(typeof pcd[name], 'function', `missing export: ${name}`);
  }
});
