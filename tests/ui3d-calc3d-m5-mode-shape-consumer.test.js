import test from 'node:test';import assert from 'node:assert/strict';import {modeMesh,modalLines} from '../src/3d-analysis/advanced/modeShape.js';import {modeAvailability} from '../src/3d-analysis/advanced/modeAvailability.js';
// Analytic fixture with normalized end translations; not a solved eigenpair.
const result={revision:4,modeMesh:{points:{A:[0,0,0],B:[500,0,0],C:[1000,0,0]},members:[{id:'S~0',startNodeId:'A',endNodeId:'B'},{id:'S~1',startNodeId:'B',endNodeId:'C'}]},modes:[{mode:1,frequencyHz:10,shape:{A:[0,0,0,0,0,0],B:[0,.5,0,0,0,0],C:[0,1,0,0,0,0]}}]};const m=result.modes[0];
test('actual solved mesh identity contract including intermediate node',()=>assert.deepEqual(modeMesh(m,result).map(r=>r.id),['S~0','S~1']));
test('fixed end unchanged and peak equals explicitly selected amplitude',()=>{const l=modalLines(modeMesh(m,result),30,Math.PI/2);assert.deepEqual(l[0].points[0],[0,0,0]);assert.deepEqual(l[1].points[1],[1000,30,0]);});
test('negative phase reverses movement',()=>assert.deepEqual(modalLines(modeMesh(m,result),20,Math.PI*1.5)[1].points[1],[1000,-20,0]));
test('missing or invalid eigenvector rejected, scalar results preserved',()=>{assert.equal(modeMesh({...m,shape:{A:m.shape.A}},result),null);assert.equal(modeMesh({...m,shape:{...m.shape,C:[0,2,0,0,0,0]}},result),null);});
test('stale or pending modes cannot be animated',()=>{assert.equal(modeAvailability(result,5).status,'stale');assert.equal(modeAvailability({...result,pending:true},4).status,'pending');});
test('zero or unspecified amplitude not fabricated',()=>{assert.deepEqual(modalLines(modeMesh(m,result),null,1),[]);assert.deepEqual(modalLines(modeMesh(m,result),0,1),[]);});
test('mode consumer does not mutate source, phase zero original geometry',()=>{const old=JSON.stringify(result);assert.deepEqual(modalLines(modeMesh(m,result),10,0)[0].points,[[0,0,0],[500,0,0]]);assert.equal(JSON.stringify(result),old);});
