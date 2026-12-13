import assert from 'node:assert/strict';
import test from 'node:test';
import {bm3RestraintEvidence,identifyBm3} from '../scripts/bm3-accdb-projection.mjs';
import {uxmlProcessProperties} from '../src/core/geometry/adapters/uxmlProcess.js';
import {bm3CaseNumbers,bm3NativeEquilibriumLimit,prepareBm3NativeCase} from '../src/3d-analysis/solvers/bm3NativeCase.js';
import {elbowArcs} from '../src/3d-analysis/solvers/pcdArcs.js';
import {runTaskInline} from '../src/3d-analysis/run/tasks.js';

const units={length:.001,translationalStiffness:100,force:1};
const sentinel=v=>v===-1.0101;
const raw={XCOSINE:0,YCOSINE:0,ZCOSINE:1,GAP:-1.0101,FRIC_COEF:-1.0101,STIFFNESS:-1.0101,CNODE:-1.0101};
test('BM3 +Z becomes a negative project-Y contact, not a two-way guide',()=>{
 const a=bm3RestraintEvidence('+Z',raw,units,sentinel);
 assert.equal(a.direction,'Y');assert.equal(a.unilateral,true);assert.equal(a.unilateralSign,-1);
 assert.equal('gap' in a,false);
 assert.throws(()=>bm3RestraintEvidence('+Y',raw,units,sentinel),/disagree/);
 assert.throws(()=>bm3RestraintEvidence('+Z',{...raw,CNODE:40},units,sentinel),/Connected/);
});
test('source process values keep P1, P2 and T2 distinct without inheriting missing slots',()=>{
 const attrs={'PRESSURE-1':'1000 KPA','PRESSURE-2':'3000 KPA','TEMPERATURE-1':'350 C','TEMPERATURE-2':'450 C'};
 const result=uxmlProcessProperties({id:'E1',type:'PIPE',rawAttributes:attrs},true);
 assert.deepEqual(result.properties.sourceProcess,{format:'UXML',sourceComponentId:'E1',caseIndex:1,temperature_C:350,temperature2_C:450,pressure_MPa:1,pressure2_MPa:3});
 assert.equal(uxmlProcessProperties({id:'E1',rawAttributes:{'TEMPERATURE-2':'-400 C'}},true).bad.length,1);
 assert.equal(identifyBm3(new Uint8Array(2908160)),null);
});
test('reviewed tangent can preserve a positive remnant, never overlap',()=>{
 const p={od_mm:114.3,wall_mm:6,material:'A106 Grade B'};
 const a=(id,x,y)=>({id,x,y,z:0,meta:{}}),m=(id,startNodeId,endNodeId)=>({id,startNodeId,endNodeId,type:'PIPE',meta:{pipe:p,massKg:1}});
 const sourceElbows=new Map([['B',[{sourceId:'BEND-1',corner:[0,0,0],tangents:[[-152.4,0,0],[0,152.4,0]],pipe:p,process:{format:'UXML',temperature_C:350,pressure_MPa:.2,metalDensity_kg_m3:7800,fluidDensity_kg_m3:0,insulation_mm:0}}]]]);
 const g=x=>({nodes:[a('A',x,0),a('B',0,0),a('C',0,400)],segments:[m('E1','A','B'),m('E2','B','C')]});
 assert.equal(elbowArcs(g(-152.4004),{sourceElbows,installationF:70}).corners.size,0);
 const fine=elbowArcs(g(-152.4004),{sourceElbows,installationF:70,preserveVerifiedSubMillimetreSpans:true});
 assert.equal(fine.corners.size,1);assert.equal(fine.geometry.segments.length,3);
 assert.equal(elbowArcs(g(-152.3996),{sourceElbows,installationF:70,preserveVerifiedSubMillimetreSpans:true}).corners.size,0);
});
test('native benchmark worker rejects unbound selections without running a substitute',async()=>{
 assert.deepEqual(bm3CaseNumbers('1001-P'),[6,4,5]);
 assert.deepEqual(bm3CaseNumbers('RELIEF-FLANGED'),[4,3,6,7]);
 assert.equal(bm3NativeEquilibriumLimit({results:{totalMassKg:1000}}),.01);
 assert.throws(()=>prepareBm3NativeCase({}, {name:'1001-P'},6,'bad'),/Unknown BM3/);
 await assert.rejects(runTaskInline('bm3-accdb-source-case',{payload:'',project:{name:'1001-P'},caseNumber:6}),/empty/);
});
