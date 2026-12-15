import {test} from 'node:test';
import assert from 'node:assert/strict';
import {uxmlToCanonical} from '../src/core/geometry/adapters/uxmlToCanonical.js';

function graph(){
 const points={a:{x:0,y:0,z:0},b:{x:.5,y:0,z:0},c:{x:50,y:0,z:0}};
 const components=[],anchors=[];
 for(const [id,i,j] of [['E1','a','b'],['E2','b','c']]){
  const anchorIds=['EP1','EP2'].map((role,x)=>{
   const a=id+':'+role;
   anchors.push({id:a,componentId:id,role,point:{...points[x?j:i]}});
   return a;
  });
  components.push({id,type:'PIPE',anchorIds,rawAttributes:{'OUTSIDE-DIAMETER':100,'WALL-THICKNESS':5,
   'ENGINEERING-TOPOLOGY':JSON.stringify({schema:'uxml-source-node-ids/v1',kind:'SPAN',i,j})}});
 }
 const id='S-b',p='S-b:SUPPORT_POINT';
 anchors.push({id:p,componentId:id,role:'SUPPORT_POINT',point:{...points.b}});
 components.push({id,type:'SUPPORT',anchorIds:[p],rawAttributes:{
  'ENGINEERING-TOPOLOGY':JSON.stringify({schema:'uxml-source-node-ids/v1',kind:'SUPPORT',at:'b'}),
  'ENGINEERING-RESTRAINTS':JSON.stringify([{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:false}]),
 }});
 return {components,anchors,units:{coordinates:'MM'}};
}
const project=g=>uxmlToCanonical('',{graph:g});
test('explicit source topology keeps 0.5 mm spans and attaches restraints by identity',()=>{
 const g=graph(),q=project(g);
 assert.deepEqual(q.geometry.segments.map(s=>[s.id,s.startNodeId,s.endNodeId]),[['E1','N:a','N:b'],['E2','N:b','N:c']]);
 assert.equal(q.geometry.nodes.length,3);
 assert.equal(q.sourceRestraints[0].nodeId,'N:b');
 assert.equal(q.sourceRestraints[0].rows[0].unilateral,false);
 assert.equal(q.geometry.nodes.find(n=>n.id==='N:b').restraint,'FREE');
});
test('explicit topology refuses conflicting coordinates or incomplete endpoint declarations',()=>{
 const g=graph();
 g.anchors.find(p=>p.id==='E2:EP1').point.x+=.1;
 assert.throws(()=>project(g),/conflicting coordinates/);
 const h=graph();
 delete h.components[0].rawAttributes['ENGINEERING-TOPOLOGY'];
 assert.throws(()=>project(h),/missing explicit topology record/);
});
test('geometric UXML without declared source IDs retains its existing tolerance',()=>{
 const g=graph();
 for(const c of g.components)delete c.rawAttributes['ENGINEERING-TOPOLOGY'];
 assert.deepEqual(project(g).geometry.segments.map(s=>s.id),['E2']);
});
