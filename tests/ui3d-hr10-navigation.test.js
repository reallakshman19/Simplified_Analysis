import test from 'node:test';import assert from 'node:assert/strict';import {resultTabs,resultTarget,navigationFor,matchesTarget,diagnosticCounts} from '../src/3d-analysis/workspace/navigation.js';
const nodes={a:{},b:{}},segments=[{id:'P',startNode:'a',endNode:'b'}];
test('support identity resolves node ID rather than support tag',()=>assert.deepEqual(resultTarget({id:'SUP-A',nodeId:'a'},'supports',nodes,segments),{kind:'node',id:'a'}));
test('stress corner resolves original node',()=>assert.deepEqual(resultTarget({id:'elbow b'},'stress',nodes,segments),{kind:'node',id:'b'}));
test('flange identity maps segment and absent result never guesses',()=>{assert.deepEqual(resultTarget({segmentId:'P'},'flanges',nodes,segments),{kind:'pipe',id:'P'});assert.equal(resultTarget({segmentId:'bad'},'flanges',nodes,segments),null)});
test('case navigation retains exact case',()=>assert.deepEqual(navigationFor({kind:'case',id:'OCC'}),{tab:'supports',caseId:'OCC'}));
test('specialist tabs route independently',()=>{for(const [id,tab] of [['flange','flanges'],['nozzle','nozzles'],['modes','modes']])assert.equal(navigationFor({kind:'result',id}).tab,tab);assert.ok(resultTabs.some(([id,label])=>id==='equipment'&&label==='Equipment Loads'));});
test('selection only matches appropriate identity family',()=>{let s={selectedNodeId:'a',selectedSegmentIds:new Set(['P'])};assert.ok(matchesTarget({kind:'pipe',id:'P'},s));assert.ok(!matchesTarget({kind:'node',id:'P'},s));assert.ok(!matchesTarget(null,s))});
test('diagnostic counts and no false mode navigation',()=>{assert.deepEqual(diagnosticCounts([{level:'error'},{level:'info'}]),{error:1,warning:0,info:1});assert.equal(resultTarget({id:1},'modes',nodes,segments),null)});
