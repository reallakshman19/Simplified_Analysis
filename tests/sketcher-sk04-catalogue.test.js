import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import crypto from 'node:crypto';
import {APPROVED_FAMILIES,approvedCatalogueManifest as manifest,unpackApproved,resolveApprovedRows} from '../src/sketcher/masterDb/approvedCatalogue.js';
const root=new URL('../src/sketcher/masterDb/data/extended/',import.meta.url),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const all=Object.fromEntries(Object.entries(manifest.families).map(([type,d])=>[type,unpackApproved(d.chunks.map(c=>{const b=fs.readFileSync(new URL(c.file,root));assert.equal(sha(b),c.sha256);return JSON.parse(b);}))]));
test('approved normalized catalog checksums and immutable row counts',()=>{for(const [k,v] of Object.entries(all))assert.equal(v.length,manifest.families[k].count);assert.equal(Object.values(all).reduce((s,a)=>s+a.length,0),4017);assert.equal(APPROVED_FAMILIES.includes('REDUCER_UNKNOWN'),false);});
test('exact sourced elbow, reducing tee, reducer and valve query variants',()=>{
 for(const family of ['ELBOW_45','TEE_REDUCING','REDUCER_CONCENTRIC','REDUCER_ECCENTRIC','VALVE_SWING_CHECK','OLET_WELDOLET']){
  const rows=all[family];let witness=null;for(const row of rows){const q={componentType:family,nps:row.nps,branchNps:row.branchNps,schedule:row.schedule,branchSchedule:row.smallSchedule,rating:row.rating,facing:row.facing};const hit=resolveApprovedRows(q,rows);if(hit){witness={row,hit,q};break;}}
  assert.ok(witness,family);assert.equal(witness.hit.row.id,witness.row.id);assert.equal(witness.hit.row.upstreamCommit,manifest.referenceCommit);assert.equal(resolveApprovedRows({...witness.q,nps:99.999},rows),null);assert.equal(resolveApprovedRows(witness.q,[witness.row,witness.row]),null);
 }
});
