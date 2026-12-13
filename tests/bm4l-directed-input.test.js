import test from 'node:test';
import assert from 'node:assert/strict';
import {previewSupportDecision} from '../src/sketcher/commands/supportMapper.js';
import {loadCaseInput,describeFailedPcdCase} from '../src/3d-analysis/solvers/pcdLoadCases.js';
import {bindDirectedReducer} from '../src/3d-analysis/solvers/pcdDirectedReducer.js';
import {elbowArcs} from '../src/3d-analysis/solvers/pcdArcs.js';

const rest={format:'uxml',live:true,manual:false,kind:'REST',sense:'two-way',upAxis:'Z',direction:[0,0,1],values:{},hosts:[]};
test('two-way rest retains both reaction senses; a legacy rest still lifts off',()=>{
  const assigned=previewSupportDecision(rest);
  const nodes={A:{point:{x_mm:0,y_mm:0,z_mm:0}},B:{point:{x_mm:1000,y_mm:0,z_mm:0}}};
  const segments=[{id:'P',type:'PIPE',startNode:'A',endNode:'B',length_mm:1000,pipe:{od_mm:100,wall_mm:5,materialDensity_kg_m3:7800}}];
  const make=s=>loadCaseInput({nodes,segments,supports:[{...s,type:'support',nodeId:'B',id:'S'}]},{elbows:'CHORDS'});
  const two=make(assigned);
  assert.equal(two.geometry.nodes.find(n=>n.id==='B').meta.sketcherSupport.restraint.z,true);
  assert.equal(two.contactSupports.size,0);
  const one=make(previewSupportDecision({...rest,sense:'one-way'}));
  assert.equal(one.geometry.nodes.find(n=>n.id==='B').meta.sketcherSupport.restraint.z,false);
  assert.equal(one.baseSettings.nodeOverrides.B.contact.sign,1);
  assert.throws(()=>previewSupportDecision({...rest,values:{friction:.3}}),/explicitly set Friction to 0/);
  assert.throws(()=>previewSupportDecision({...rest,values:{gap:1}}),/cannot apply a gap/);
  assert.equal(previewSupportDecision({...rest,values:{friction:.3}},{kind:'REST',sense:'two-way',axis:'Z',friction:0}).bilateralVerticalAxis,'Z');
});
test('only the supported ANC evidence label is accepted, not a coupled anchor',()=>{
  const anchor={...rest,kind:'ANCHOR',declared:{kind:'ANCHOR',frame:'GLOBAL',direction:null,sourceType:'ANC'}};
  assert.equal(Object.values(previewSupportDecision(anchor).restraint).filter(Boolean).length,6);
  assert.throws(()=>previewSupportDecision({...anchor,declared:{...anchor.declared,cnode:940}}),/explicit fixed global anchor/);
});
const process={format:'UXML',temperature_C:120,pressure_MPa:11.6,metalDensity_kg_m3:7800,fluidDensity_kg_m3:70,insulation_mm:10,insulationDensity_kg_m3:100};
const pipe={od_mm:88.9,wall_mm:7.62,material:'A106 Grade B'};
test('directed reducer keeps the larger outlet, uses tapered mass path, and refuses a stale section',()=>{
  const s={id:'E75',type:'PIPE',startNodeId:'A',endNodeId:'B',meta:{pipe,massKg:3.4,sourceProcess:process}};
  const m={id:'E75',startNode:'A',endNode:'B',type:'REDUCER-CONCENTRIC',length_mm:100,sourceProcess:process,
    sourceReducer:{version:1,source:'CAESAR_ACCDB',sourceId:'E75',startNode:'A',endNode:'B',spanMm:100,
      inletOdMm:88.9,inletWallMm:7.62,outletOdMm:168.3,outletWallMm:10.97,wallBasis:'UNIQUE_MATCHING_DOWNSTREAM'}};
  const a=bindDirectedReducer(s,m,[]);
  assert.equal(a.type,'REDUCER');
  assert.equal(a.meta.pipe.od_mm,88.9);
  assert.equal(a.meta.outletOdMm,168.3);
  assert.equal(a.meta.outletWallMm,10.97);
  assert.equal(a.meta.fluidDensityKgM3,70);
  assert.equal(Object.hasOwn(a.meta,'massKg'),false);
  assert.equal(bindDirectedReducer(s,{...m,length_mm:99},[]),s);
  assert.equal(bindDirectedReducer({...s,endNodeId:'C'},m,[]).type,'PIPE');
});
test('declared tangents keep a real 0.2 mm straight span, but not an overlap',()=>{
  const n=(id,x,y)=>({id,x,y,z:0,meta:{}});
  const span=(id,startNodeId,endNodeId)=>({id,startNodeId,endNodeId,type:'PIPE',meta:{pipe,massKg:1}});
  const sourceElbows=new Map([['B',[{sourceId:'source-bend',corner:[0,0,0],tangents:[[-200,0,0],[0,200,0]],pipe,process}]]]);
  const build=x=>elbowArcs({nodes:[n('A',x,0),n('B',0,0),n('C',0,1000)],segments:[span('P','A','B'),span('Q','B','C')]},{sourceElbows,installationF:69.8});
  assert.equal(build(-200.2).corners.size,1);
  assert.equal(build(-200).corners.size,0);
  assert.equal(build(-199.9).corners.size,0);
});

test('failed numerical equilibrium takes precedence over unrelated fitting advisories',()=>{
  const frame={results:{freeResidualMax:36.9605},warnings:['E75: local fitting stress factors unavailable']};
  assert.match(describeFailedPcdCase({frame},.08856),/36.96 N exceeds the 0.08856 N limit/);
  assert.match(describeFailedPcdCase({frame:{warnings:['Singular matrix']}},.08856),/Singular/);
});
