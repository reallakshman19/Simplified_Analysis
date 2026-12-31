import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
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
test('canonical compatibility host imports resolve against pinned runtime paths',()=>{
  const url=new URL('../vendor/iso-draw/pipetools/iso-host.js',import.meta.url);
  const host=readFileSync(url,'utf8');
  const imports=[...host.matchAll(/from ['"](\.[^'"]+)['"]/g)].map(m=>m[1]);
  assert.ok(imports.length>=2);
  for(const path of imports)assert.ok(existsSync(new URL(path,url)),path);
  assert.match(readFileSync(new URL('./index.html',url),'utf8'),/src="\.\/iso-host\.js"/);
});

test('four receipt-bound adaptations do not modify pinned donor source or expand solver authority',async()=>{
  const {isoDrawRuntimeFiles}=await import('../scripts/iso-draw-runtime.mjs');
  const map=isoDrawRuntimeFiles();
  assert.equal(map.size,662);
  assert.ok(map.get('pipetools/js/iso3d/isoProjectState.js').includes('iso-draw-adaptations'));
  assert.ok(map.get('pipetools/js/iso3d/isoSolveWorker.js').includes('vendor/iso-draw/'));
  assert.ok(map.get('pipetools/vendor/rust-pipe-stress/wasm-pkg-seq/fea_kernel_rs_bg.wasm').includes('vendor/iso-draw/'));
});
