// Drift guard for every read-only vendor folder under src/vendors (S2 of
// docs/PLAN_3D_ONE_TAB_2026-12-10.md): each has a manifest, every file in it is listed with
// its LF sha256, nothing extra or missing, and the tree hash matches when the manifest has one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashVendor, vendorFiles } from './vendor-tree.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../src/vendors');
const folders = readdirSync(ROOT).filter((name) => statSync(join(ROOT, name)).isDirectory()).sort();

test('the vendor folders are the ones expected', () => {
  assert.deepEqual(folders, ['accdb-reader', 'cfdei-rust-v13', 'graphic-mapping', 'loadcalc-empirical-span', 'loadcalc-master-data', 'pcd', 'pts-iso3d', 'uxml-axes']);
});

for (const name of folders) {
  test(`${name} matches its manifest`, () => {
    const dir = join(ROOT, name);
    const manifest = JSON.parse(readFileSync(join(dir, 'VENDOR-MANIFEST.json'), 'utf8'));
    // A copy taken from a zip that is not committed upstream records the zip's hash instead.
    if (manifest.upstreamPackages) for (const p of Object.values(manifest.upstreamPackages)) assert.match(p.integrity || '', /^sha512-/, 'npm package hash recorded');
    else if (manifest.upstreamArchive) assert.match(manifest.upstreamArchive.sha256 || '', /^[0-9a-f]{64}$/, 'upstream archive hash recorded');
    else assert.match(manifest.upstreamCommit || '', /^[0-9a-f]{40}$/, 'upstream commit recorded');
    const files = vendorFiles(dir);
    assert.deepEqual(files.slice().sort(), Object.keys(manifest.fileHashes).sort(), 'file set');
    const { fileHashes, treeSha256 } = hashVendor(dir, files);
    assert.deepEqual(fileHashes, manifest.fileHashes, 'file contents');
    if (manifest.treeSha256) assert.equal(treeSha256, manifest.treeSha256, 'tree hash');
  });
}
