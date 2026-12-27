import test from 'node:test';import assert from 'node:assert/strict';
import {browserTree} from '../src/3d-analysis/browser/browserTree.js';import {planElbows} from '../src/3d-analysis/view/elbowGeometry.js';
const nodes={A:{pos:[0,0,0],type:'anchor'},B:{pos:[6096,0,0],type:'elbow'},C:{pos:[6096,3048,0],type:'anchor'}},segments=[{id:'S1',startNode:'A',endNode:'B',compType:'ELBOW',od_mm:168.3,wall_mm:7.11},{id:'S2',startNode:'B',endNode:'C',compType:'ELBOW',od_mm:168.3,wall_mm:7.11}];
const input={nodes,segments,verticalAxis:'Z',elbowPlan:planElbows({nodes,segments,verticalAxis:'Z'})},section=(tree,key)=>tree.find(s=>s.key===key);
test('L bend correct counts',()=>{const t=browserTree(input);for(const [k,n] of [['nodes',3],['pipes',2],['elbows',1],['supports',2]])assert.equal(section(t,k).count,n);});
test('query filters all sections',()=>{const t=browserTree({...input,query:'S2'});assert.equal(section(t,'pipes').rows.length,1);assert.equal(section(t,'nodes').rows.length,0);});
test('empty result set does not fabricate results',()=>assert.equal(section(browserTree(input),'results').rows.length,0));
test('worst code stress identifies elbow node, preserves source ratio',()=>{const t=browserTree({...input,results:{codeStress:{status:'done',code:[{category:'SUS',rows:[{segmentId:'S1',ratio:.4},{segmentId:'elbow B',ratio:.75}]}]}}});const r=section(t,'results').rows[0];assert.equal(r.nodeId,'B');assert.ok(r.text.includes('0.750'));});
test('running support load result is not published',()=>{const t=browserTree({...input,results:{supportLoads:{pending:true,supportReactions:[{}]}}});assert.equal(section(t,'results').rows.length,0);});
test('case editor values carried unchanged',()=>{const t=browserTree({...input,caseRows:[{id:'OPE',loads:'Weight + pressure + temperature'}]});assert.equal(section(t,'cases').rows[0].id,'OPE');});
test('deleted node is not listed',()=>{const n={...nodes};delete n.C;const t=browserTree({...input,nodes:n,segments:[segments[0]],elbowPlan:{arcs:[],sharp:[]}});assert.equal(section(t,'nodes').count,2);assert.equal(section(t,'supports').count,1);});
test('source support family search remains visible without assigning a restraint',()=>{
 const make=kind=>({pos:[0,0,0],type:'free',rawProperties:{sketcherSourceMeta:{sourceSupportEvidence:[{classification:{kind}}]}}});
 const n={R:make('REST'),G:make('GUIDE'),L:make('LINESTOP'),U:make(null)};
 const before=JSON.stringify(n),fixture={nodes:n,segments:[],verticalAxis:'Z',elbowPlan:{arcs:[],sharp:[]}};
 for(const [name,id] of [['Rest','R'],['Guide','G'],['Line stop','L'],['Unclassified','U']]){
  const t=browserTree({...fixture,query:name+' (source)'});assert.deepEqual(section(t,'nodes').rows.map(r=>r.id),[id]);assert.equal(section(t,'supports').count,0);
 }
 assert.equal(JSON.stringify(n),before);
});
test('pipe browser preserves named physical component kind',()=>{
 const s={...segments[0],compType:'FLANGE'};
 const t=browserTree({...input,segments:[s],elbowPlan:{arcs:[],sharp:[]}});assert.match(section(t,'pipes').rows[0].text,/FLANGE/);
});
