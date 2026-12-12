import test from 'node:test';import assert from 'node:assert/strict';import {modelIndex,segmentById,segmentsAt} from '../src/3d-analysis/advanced/modelIndex.js';
const build=n=>Array.from({length:n},(_,i)=>({id:`S${i}`,startNode:`N${i}`,endNode:`N${i+1}`}));
test('indexed lookup matches linear baseline on 500/2000/5000 members',()=>{for(const n of [500,2000,5000]){const s=build(n);for(let i=0;i<=n;i++){assert.deepEqual(segmentsAt(s,`N${i}`),s.filter(x=>x.startNode===`N${i}`||x.endNode===`N${i}`));if(i<n)assert.equal(segmentById(s,`S${i}`),s[i]);}}});
test('same immutable array reuses index',()=>{const s=build(2);assert.equal(modelIndex(s),modelIndex(s));});
test('edited model array rebuilds membership',()=>{const s=build(2),t=[...s,{id:'new',startNode:'N1',endNode:'N3'}];assert.equal(segmentsAt(t,'N1').length,3);assert.equal(segmentsAt(s,'N1').length,2);});
test('same node at both ends does not double count',()=>assert.equal(segmentsAt([{id:'a',startNode:'N',endNode:'N'}],'N').length,1));
test('duplicate id follows prior first-match behavior',()=>{const s=[{id:'a',startNode:'N',endNode:'M'},{id:'a',startNode:'X',endNode:'Y'}];assert.equal(segmentById(s,'a'),s[0]);});
test('empty/missing returns no member',()=>{assert.deepEqual(segmentsAt([],'x'),[]);assert.equal(segmentById([],'x'),undefined);});
test('index does not mutate source',()=>{const s=build(10),old=JSON.stringify(s);modelIndex(s);assert.equal(JSON.stringify(s),old);});
