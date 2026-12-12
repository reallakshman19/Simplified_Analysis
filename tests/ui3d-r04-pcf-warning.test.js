import test from 'node:test';import assert from 'node:assert/strict';import {exportWarnings} from '../src/3d-analysis/advanced/pcfExport.js';
test('null raw node does not crash warning',()=>assert.doesNotThrow(()=>exportWarnings({nodes:{A:null},segments:[]})));
test('null raw member does not crash warning',()=>assert.doesNotThrow(()=>exportWarnings({nodes:{},segments:[null]})));
test('specialist source warning survives null node',()=>assert.ok(exportWarnings({nodes:{A:null,B:{nozzle:{}}}}).some(x=>x.includes('Nozzle checks'))));
test('movement warning survives missing node',()=>assert.ok(exportWarnings({nodes:{A:undefined,B:{imposedMovement_in:{x:1}}}}).some(x=>x.includes('imposed'))));
test('fitting warning survives malformed segment',()=>assert.ok(exportWarnings({segments:[null,{compType:'ELBOW'}]}).some(x=>x.includes('Junction'))));
test('ordinary model still has baseline warning',()=>assert.equal(exportWarnings({nodes:{},segments:[]}).length,1));
test('source is unchanged by warning',()=>{const s={nodes:{A:null},segments:[null,{type:'TEE'}]},b=JSON.stringify(s);exportWarnings(s);assert.equal(JSON.stringify(s),b);});
