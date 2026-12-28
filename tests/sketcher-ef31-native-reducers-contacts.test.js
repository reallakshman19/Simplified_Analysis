import test from 'node:test';import assert from 'node:assert/strict';
import {decodeCii14NativeReducers} from '../src/core/geometry/adapters/cii14NativeReducerReview.js';
import {nativeReducerRows} from '../src/sketcher/adapters/cii14ReducerReview.js';
import {nativeContactLawEvidence} from '../src/sketcher/adapters/cii14ContactLawReview.js';
import {normalizeRigidForestReference} from '../src/sketcher/adapters/cii14RigidForestReference.js';
test('EF31 v14 native reducer pointer and two-row outlet annulus; expanding direction is explicitly restored',()=>{
 const records=Array.from({length:15},()=>[0,0,0]);records[0]=[10,20];records[14]=[1,0,0];const s=new Map([['ELEMENTS',{rows:records}],['REDUCERS',{line:100,rows:[[219.1,8.1788,15,0,0],[0,0,0,0,0]]}]]),fields=(v,n)=>({values:v.slice(0,n)});
 const d=decodeCii14NativeReducers(s,fields,1,1);assert.equal(d.status,'NATIVE_FIELDS_REVIEWED');assert.equal(d.rows[0].outletOdMm,219.1);
 const n={status:'VERIFIED_ORIGINAL_BYTES',sourceSha256:'synthetic',reducers:d,memberInputs:{status:'NATIVE_FIELDS_REVIEWED',rows:[{element:1,odMm:168.3,wallMm:7.11}]}},o={id:'r',element:1,sourceRecordId:'x',type:'REDUCER',from:20,to:10,od:219.1,wall:8.1788};
 const p=nativeReducerRows(n,[o]);assert.ok(p.ok,p.reason);assert.equal(p.rows[0].reverse,true);assert.equal(p.rows[0].inletOdMm,168.3);assert.equal(p.rows[0].outletOdMm,219.1);assert.equal(nativeReducerRows(n,[{...o,od:1}]).ok,false);
});
test('EF31 guide and line-stop directions follow exact source carrier rather than identical raw cosine fields',()=>{
 const r=(type,line,gap,mu,cos)=>({type,line,node:10,cnode:0,field3:1751200000000,field4:gap,field5:mu,cosines:cos}),rows=[r(8,1,5,0,[1,0,0]),r(9,2,10,0,[1,0,0]),r(14,3,0,.3,[0,1,0])],
 n={status:'VERIFIED_ORIGINAL_BYTES',upAxis:'Y',sourceSha256:'synthetic',stiffnessUnits:{toNPerMm:.1},rows,geometry:{elements:[{element:1,from:10,to:20,deltaMm:[0,0,100]}]}};
 const l=(code,kind,frame,direction,gap,frictionCoefficient,unilateral)=>({ciiRestraintCode:code,kind,frame,direction,gap,frictionCoefficient,unilateral,ciiRigidStiffnessNPerCm:1751270000000});
 const o=[{id:'s',station:10,element:1,laws:[l(8,'GUIDE','PIPE','LATERAL',5,0,false),l(9,'LINESTOP','PIPE','AXIAL',10,0,false),l(14,'REST','GLOBAL','Z',null,.3,true)]}],p=nativeContactLawEvidence(n,o);
 assert.ok(p.ok,p.reason);assert.deepEqual(p.receipt.rows.map(x=>x.axis),[[1,0,0],[0,1,0],[0,0,1]]);assert.equal(p.receipt.rows[2].normalStiffnessNPerMm,175120000000);assert.equal(p.receipt.rows[2].frictionCoefficient,.3);assert.equal(nativeContactLawEvidence(n,[{...o[0],element:99}]).ok,false);
});
test('EF31 rigid parent normalization reverses one numerical edge, preserves geometry and COG, rejects rigid cycles',()=>{
 const nodes=['A','B','C'].map(id=>({id})),segments=[{id:'a',startNodeId:'A',endNodeId:'B',type:'RIGID',meta:{massCenterFraction:.25}},{id:'b',startNodeId:'C',endNodeId:'B',type:'RIGID',meta:{massCenterFraction:.4}}],g={nodes,segments},before=JSON.stringify(g),p=normalizeRigidForestReference(g);
 assert.equal(p.changes.length,1);assert.equal(p.changes[0].newCogFraction,1-p.changes[0].oldCogFraction);assert.equal(JSON.stringify(g),before);assert.throws(()=>normalizeRigidForestReference({...g,segments:[...segments,{id:'c',startNodeId:'A',endNodeId:'C',type:'RIGID',meta:{}}]}),/cycle/);
});
