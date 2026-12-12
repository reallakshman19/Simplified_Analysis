import test from 'node:test';import assert from 'node:assert/strict';import {snapshot,createHistory,push,undo,redo,installHistory} from '../src/3d-analysis/store/history.js';
const s=n=>({nodes:{A:{pos:[n,0,0]}},segments:[],params:{},viewSupportLoads:{},selectedNodeId:'A'});
test('snapshot ignores view state and clones',()=>{const a=s(1),b=snapshot(a);a.nodes.A.pos[0]=2;assert.equal(b.nodes.A.pos[0],1);assert.ok(!('viewSupportLoads' in b));assert.ok(!('selectedNodeId' in b));});
test('undo then redo exact model',()=>{const a=snapshot(s(0)),b=snapshot(s(1)),h=push(createHistory(),a,b),u=undo(h,b);assert.deepEqual(u.state,a);assert.deepEqual(redo(u.history,u.state).state,b);});
test('no-op and invalid history state',()=>{const h=createHistory(),a=snapshot(s(0));assert.equal(push(h,a,a),h);assert.equal(undo(h,a),null);assert.equal(redo(h,a),null);});
test('new edit clears redo',()=>{const a=snapshot(s(0)),b=snapshot(s(1)),c=snapshot(s(2)),u=undo(push(createHistory(),a,b),b);assert.equal(push(u.history,a,c).future.length,0);});
test('limit 50 retains newest edits',()=>{let h=createHistory();for(let i=0;i<65;i++)h=push(h,snapshot(s(i)),snapshot(s(i+1)));assert.equal(h.past.length,50);assert.equal(h.past[0].nodes.A.pos[0],15);});
test('settings captured, results excluded',()=>{const v=snapshot({...s(0),loadCases:{elbows:'CHORDS'},verticalAxis:'Y',modes:{count:5},codeStress:{}});assert.equal(v.loadCases.elbows,'CHORDS');assert.equal(v.verticalAxis,'Y');assert.equal(v.modes.count,5);assert.ok(!('codeStress' in v));});
