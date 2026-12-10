// Write VENDOR-MANIFEST.json for a vendor folder after re-vendoring:
//   node scripts/vendor-manifest.mjs src/vendors/pcd <upstreamRepo> <upstreamCommit>
// Other keys already in the manifest (package, notes) are kept.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { hashVendor } from './vendor-tree.mjs';

const [dirArg, upstreamRepo, upstreamCommit] = process.argv.slice(2);
if (!dirArg || !upstreamRepo || !/^[0-9a-f]{40}$/.test(upstreamCommit || '')) {
  console.error('usage: node scripts/vendor-manifest.mjs <vendor dir> <owner/repo> <40-char commit>');
  process.exit(2);
}
const dir = resolve(dirArg);
const path = join(dir, 'VENDOR-MANIFEST.json');
const previous = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
const { fileHashes, treeSha256 } = hashVendor(dir);
const manifest = { ...previous, upstreamRepo, upstreamCommit, fileCount: Object.keys(fileHashes).length, fileHashes, treeSha256 };
writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`${path}: ${manifest.fileCount} files, tree ${treeSha256}`);
