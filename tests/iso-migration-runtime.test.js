import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { verifyIsoDrawSnapshot } from '../scripts/iso-draw-runtime.mjs';

test('all pinned Iso Draw source assets verify before enabling preview',()=>{
  const files=verifyIsoDrawSnapshot();
  assert.equal(files.size,661);
  assert.ok(files.has('pipetools/data/samples/WT01_C2.uxml'));
  assert.ok(files.has('pipetools/js/iso3d/isoSolveWorker.js'));
  assert.ok(files.has('pipetools/vendor/rust-pipe-stress/wasm-pkg-seq/fea_kernel_rs_bg.wasm'));
  assert.ok(files.has('pipetools/vendor/rust-pipe-stress/LICENSE-GPL-3.0.txt'));
  assert.ok(files.has('data/normalized/fittings.json'));
});
test('compatibility host files are identical to reviewed source',()=>{
  for(const file of ['index.html','iso-host.js']){
    assert.deepEqual(readFileSync(new URL('../vendor/iso-draw/pipetools/'+file,import.meta.url)),
      readFileSync(new URL('../src/iso-migration/host/'+file,import.meta.url)));
  }
});
