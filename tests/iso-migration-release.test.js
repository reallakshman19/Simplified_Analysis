import assert from 'node:assert/strict';
import test from 'node:test';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { isoDrawRuntimeFiles } from '../scripts/iso-draw-runtime.mjs';
import { verifyIsoDrawRelease } from '../scripts/iso-draw-release-verify.mjs';

test('release gate requires exact runtime membership and every qualified byte', () => {
  const directory = mkdtempSync(join(tmpdir(),'sa-iso-release-'));
  const runtime = join(directory,'iso-draw-runtime');
  try {
    writeFileSync(join(directory,'index.html'),'<html>Parent test fixture</html>');
    assert.throws(()=>verifyIsoDrawRelease(directory),/ENOENT/);
    const files = isoDrawRuntimeFiles();
    for (const [path,source] of files) {
      const target=join(runtime,path);
      mkdirSync(dirname(target),{recursive:true});
      cpSync(source,target);
    }
    const receipt=verifyIsoDrawRelease(directory);
    assert.equal(receipt.runtimeFiles,663);
    assert.match(receipt.sourceCommit,/^[a-f0-9]{40}$/);
    assert.match(receipt.runtimeSha256,/^[a-f0-9]{64}$/);
    assert.deepEqual(JSON.parse(readFileSync(join(directory,'iso-draw-release.json'),'utf8')),receipt);
    const path='pipetools/js/iso3d/isoSolveWorker.js';
    writeFileSync(join(runtime,path),'tampered worker');
    assert.throws(()=>verifyIsoDrawRelease(directory),/runtime drift/);
    cpSync(files.get(path),join(runtime,path));
    writeFileSync(join(runtime,'unapproved.js'),'unknown');
    assert.throws(()=>verifyIsoDrawRelease(directory),/membership differs/);
  } finally {rmSync(directory,{recursive:true,force:true});}
});
