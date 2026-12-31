import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isoDrawRuntimeFiles, verifyIsoDrawPackagedRuntime } from './iso-draw-runtime.mjs';

const sha = data => createHash('sha256').update(data).digest('hex');

function fileList(dir, root = dir) {
  return readdirSync(dir, {withFileTypes:true}).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return fileList(path, root);
    if (!entry.isFile()) throw Error('Unexpected packaged runtime entry: ' + path);
    return [relative(root, path).split('\\').join('/')];
  });
}

export function verifyIsoDrawRelease(directory) {
  const receiptPath = join(directory,'iso-draw-release.json');
  rmSync(receiptPath,{force:true});
  const runtime = join(directory, 'iso-draw-runtime');
  const expected = isoDrawRuntimeFiles();
  const count = verifyIsoDrawPackagedRuntime(runtime);
  const actual = fileList(runtime).sort();
  if (JSON.stringify(actual) !== JSON.stringify([...expected.keys()].sort())) {
    throw Error('Production Iso Draw artifact membership differs from the qualified allowlist.');
  }
  const verified = actual.map(path => [path, sha(readFileSync(join(runtime,path)))]);
  const sourceCommit = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  if (!/^[a-f0-9]{40}$/.test(sourceCommit)) throw Error('Missing release source identity.');
  const receipt = {
    schema: 'sa-iso-draw-release/v1', sourceCommit, runtimeFiles: count,
    runtimeSha256: sha(JSON.stringify(verified)),
    parentHtmlSha256: sha(readFileSync(join(directory,'index.html'))),
    donorManifestSha256: sha(readFileSync(join(runtime,'source-manifest.json'))),
    adaptationsSha256: sha(readFileSync(join(runtime,'sa-runtime-overrides.json'))),
  };
  writeFileSync(receiptPath,JSON.stringify(receipt,null,2)+'\n');
  return receipt;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(JSON.stringify(verifyIsoDrawRelease(resolve(process.argv[2] || 'dist')),null,2));
}
