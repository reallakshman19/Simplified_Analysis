// Shared hash rule for every read-only vendor folder under src/vendors (S2 of
// docs/PLAN_3D_ONE_TAB_2026-12-10.md). Text is hashed with LF line ends, because a Windows
// checkout (core.autocrlf) writes CRLF. The tree hash runs over the files in walk order.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const CRLF = new RegExp(String.fromCharCode(13, 10), 'g');
const LF = String.fromCharCode(10);
export const VENDOR_META = new Set(['VENDOR-MANIFEST.json', 'README-VENDOR.md']);

export const lfBytes = (path) => Buffer.from(readFileSync(path, 'utf8').replace(CRLF, LF), 'utf8');

/** Files of a vendor folder (manifest and readme left out), '/' separated, in walk order. */
export function vendorFiles(dir, sub = dir) {
  const out = [];
  for (const name of readdirSync(sub).sort()) {
    const p = join(sub, name);
    if (statSync(p).isDirectory()) out.push(...vendorFiles(dir, p));
    else if (!(sub === dir && VENDOR_META.has(name))) out.push(relative(dir, p).split(sep).join('/'));
  }
  return out;
}

/** { fileHashes, treeSha256 } for the given files of a vendor folder. */
export function hashVendor(dir, files = vendorFiles(dir)) {
  const tree = createHash('sha256');
  const fileHashes = {};
  for (const rel of files) {
    // WebAssembly must be hashed as raw bytes, never decoded or LF-normalized.
    const bytes = rel.endsWith('.wasm') ? readFileSync(join(dir, rel)) : lfBytes(join(dir, rel));
    fileHashes[rel] = createHash('sha256').update(bytes).digest('hex');
    tree.update(rel).update('\0').update(bytes);
  }
  return { fileHashes, treeSha256: tree.digest('hex') };
}
