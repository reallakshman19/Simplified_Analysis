import test from 'node:test';import assert from 'node:assert/strict';
import {rowTarget} from '../src/3d-analysis/view/supportTool.js';
import {indexedResultTarget,resultIndex} from '../src/3d-analysis/workspace/navigation.js';
import {loadPrefs,savePrefs,clearPrefs} from '../src/3d-analysis/workspace/preferences.js';
const nodes={A:{},B:{}},segments=[{id:'S'},{id:'D'},{id:'D'},{id:'elbow B'},{id:'elbow X'}];
for(const [name,id,kind,expected] of [
 ['own node','A','node',{kind:'node',id:'A'}],['inherited node rejected','constructor','node',null],['duplicate pipe rejected','D','pipe',null],['elbow member collision rejected','elbow B','code',null],['literal elbow-like pipe with no corner','elbow X','code',{kind:'pipe',id:'elbow X'}],['real pipe','S','pipe',{kind:'pipe',id:'S'}],['unknown identity','not-found','node',null]
])test(name,()=>assert.deepEqual(rowTarget(id,kind,nodes,segments),expected));
test('indexed and legacy target agree on ambiguous code rows',()=>assert.equal(indexedResultTarget({id:'elbow B'},'stress',resultIndex(nodes,segments)),rowTarget('elbow B','code',nodes,segments)));
const denied=()=>{throw new DOMException('Storage not permitted','SecurityError')};
test('storage acquisition failure is contained on open',()=>assert.deepEqual(loadPrefs(denied),{}));
test('storage acquisition failure reports save unavailable',()=>assert.equal(savePrefs(denied,{leftWidth:300}),false));
test('storage acquisition failure reports clear unavailable',()=>assert.equal(clearPrefs(denied),false));
