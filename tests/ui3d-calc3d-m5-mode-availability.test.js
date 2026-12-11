import test from 'node:test';import assert from 'node:assert/strict';import {modeAvailability} from '../src/3d-analysis/advanced/modeAvailability.js';
const r={revision:3,modes:[{mode:1,frequencyHz:10,periodSec:.1,effectiveMassKg:{X:1,Y:0,Z:0}}]};
test('modal scalar summary never claims shape',()=>assert.equal(modeAvailability(r,3).status,'summary-only'));
test('stale result cannot claim shape',()=>assert.equal(modeAvailability(r,4).status,'stale'));
test('pending result cannot claim shape',()=>assert.equal(modeAvailability({...r,pending:true},3).status,'pending'));
test('empty mode result unavailable',()=>assert.equal(modeAvailability({...r,modes:[]},3).status,'unavailable'));
test('even effective mass and arbitrary unverified vectors cannot imply custody',()=>assert.equal(modeAvailability({...r,modes:[{...r.modes[0],shape:[1,2,3]}]},3).status,'summary-only'));
test('not run accurately identified',()=>assert.equal(modeAvailability(null,3).status,'not-run'));
test('original modal scalar data preserved',()=>{const old=JSON.stringify(r);modeAvailability(r,3);assert.equal(JSON.stringify(r),old);});
