import assert from 'node:assert/strict';
import test from 'node:test';
import {reviewedCaseCoverage} from '../src/3d-analysis/reviewedCaseCoverage.js';
import {reviewedCaseExport} from '../src/3d-analysis/reviewedCaseExport.js';

const job={project:{sustainedReplay:{caseNumber:2}},reference:[
 {id:'b1',stressMPa:100},{id:'b2',stressMPa:100},{id:'b3',stressMPa:0},{id:'straight',straight:true,stressMPa:100}],
 referenceOutputs:{
  force:{state:'available',count:4,rows:[{id:'10',value:[0,0,0]},{id:'20',value:[100,0,0]},{id:'30',value:[1,0,0]},{id:'30',value:[2,0,0]}]},
  moment:{state:'missing-table',count:0,rows:[]},
  displacement:{state:'available',count:2,rows:[{id:'10',value:[0,0,0]},{id:'40',value:[1,0,0]}]},
  nozzle:{state:'available',count:1}
 }};
const output={caseId:'BM3-L2',residual:0,bendFactors:[],rows:[
 {station:'10',force:[99.9,0,0],moment:[0,0,0]},
 {station:'20',force:[200,0,0],moment:[1,0,0]},
 {station:'30',force:[1,0,0],moment:[1,0,0]}],
 translations:[{id:'10',value:[0,0,0.3]}],sustainedStress:{declared:[{id:'b1',stressMPa:105},{id:'b2',stressMPa:106},{id:'b3',stressMPa:1}]}};
const coverage=(j=job,o=output)=>Object.fromEntries(reviewedCaseCoverage(j,o).rows.map(r=>[r.key,r]));
test('Reviewed coverage scores only exact unique matches and preserves missing reasons',()=>{
 const c=coverage();
 assert.deepEqual([c.force.matched,c.force.within,c.force.outside,c.force.unusableReference,c.force.missingReference],[2,1,1,2,1]);
 assert.deepEqual([c.stress.referenceCount,c.stress.matched,c.stress.within,c.stress.outside,c.stress.pairedUnscored],[3,3,1,1,1]);
 assert.equal(c.moment.status,'missing-table');
 assert.deepEqual([c.displacement.matched,c.displacement.pairedUnscored,c.displacement.maxDifference,c.displacement.missingCalculation],[1,1,.3,1]);
 assert.equal(c.nozzle.status,'not-recovered'); assert.equal(c.nozzle.matched,0);
 assert.deepEqual(reviewedCaseExport(job,output).coverage.rows,Object.values(c));
});
test('A what-if never borrows reference values or counts from the original run',()=>{
 const x=reviewedCaseCoverage(job,output,{ambientC:28});
 assert.equal(x.mode,'what-if');
 assert.ok(x.rows.every(r=>r.status==='excluded-for-what-if'&&r.referenceCount===null&&r.matched===0));
 assert.equal(reviewedCaseCoverage(job,{...output,caseId:'BM3-L9'}),null);
 assert.equal(coverage({...job,referenceOutputs:{nozzle:{state:'no-case-rows',count:0}}}).nozzle.status,'no-case-rows');
});
