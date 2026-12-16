import assert from 'node:assert/strict';
import test from 'node:test';
import {reviewedCaseExport} from '../src/3d-analysis/reviewedCaseExport.js';
import {createHash} from 'node:crypto';
import {reviewedSustainedProfile} from '../scripts/bm3-accdb-projection.mjs';
import {recoverBm3SustainedSection,bm3SustainedBendBasis,bm3SustainedReview} from '../src/3d-analysis/solvers/bm3SustainedReview.js';

const t=Math.PI/24;
const r=[Math.cos(t),Math.sin(t),0], s=[-Math.sin(t),Math.cos(t),0];
const force=[9864,500,83], moment=[4171753,2135500,433200];
const rotate=(v,axes)=>axes.map(a=>a.reduce((sum,x,j)=>sum+x*v[j],0));
const evaluate=(angleAxes,end='END',extra={})=>{
 const signed=[...rotate(force,angleAxes),...rotate(moment,angleAxes)].map(v=>end==='END'?v:-v);
 const localEndForces=end==='END'?[0,0,0,0,0,0,...signed]:[...signed,0,0,0,0,0,0];
 return recoverBm3SustainedSection({pipe:{od_mm:273.05,wall_mm:9.271},corrosion:1.6002,pressure:1,pressureBasis:'MEMBRANE_ONLY',
  indices:[1.906486,1.588738,1,1],tangent:[1,0,0],plane:[0,0,1],
  element:{localAxes:angleAxes,localEndForces},end,...extra});
};
const global=[[1,0,0],[0,1,0],[0,0,1]], skewed=[r,s,[0,0,1]];
test('Sustained stress is invariant to chord basis or the sign of the opposite end action',()=>{
 const a=evaluate(global),b=evaluate(skewed,'START');
 assert.ok(Math.abs(a.stressMPa-b.stressMPa)<1e-10);
 assert.ok(Math.abs(b.axialN-force[0])<1e-8);
 assert.ok(Math.abs(b.outOfPlaneNmm-moment[1])<1e-8);
 const bore=273.05-2*(9.271-1.6002), aRef=Math.PI/4*(273.05**2-bore**2), zRef=Math.PI/32*(273.05**4-bore**4)/273.05;
 const expected=Math.hypot((Math.PI*bore**2/4+force[0])/aRef+Math.hypot(1.906486*moment[2],1.588738*moment[1])/zRef,moment[0]/zRef);
 assert.ok(Math.abs(b.stressMPa-expected)<1e-10);
 assert.ok(Math.abs(b.stressMPa-evaluate(skewed,'START',{tangent:r}).stressMPa)>1);
 assert.ok(Math.abs(b.stressMPa-evaluate(skewed,'START',{corrosion:0}).stressMPa)>1);
});
test('Unsupported conditions remain explicitly unscored, not defaulted',()=>{
 for(const patch of [{corrosion:null},{corrosion:10},{pressure:null},{pressureBasis:'ALREADY_IN_FRAME'},
   {indices:null},{tangent:[0,0,1]},{end:null},{surface:true}]){
  const res=evaluate(skewed,'START',patch);
  assert.equal(typeof res.reason,'string');
  assert.equal(res.stressMPa,undefined);
 }
});

test('Unflanged B31J uses its P1 factors, not the Appendix D multiplier or chord estimates',()=>{
 const edition='B31_3_2022_B31J_2017', f={category:'Sustained',pressureMPa:.2,slot:1,multiplier:1,inPlane:1.954069,outOfPlane:1.628391,torsional:1};
 const b={caseSif:f,flangedEnds:{count:0},hasSourceInletStation:false,sifInPlane:9,sifOutOfPlane:9};
 assert.deepEqual(bm3SustainedBendBasis(edition,b,.2).indices,[1.954069,1.628391,1,1]);
 for(const patch of [{flangedEnds:null},{flangedEnds:{count:1}},{hasSourceInletStation:null},{caseSif:{...f,torsional:null}},{caseSif:{...f,category:'Operating'}},{caseSif:{...f,multiplier:.75}}])
  assert.equal(bm3SustainedBendBasis(edition,{...b,...patch},.2),null);
 assert.equal(bm3SustainedBendBasis(edition,b,2),null);
});


test('Source-bound sustained replay checks the actual report and execution settings',()=>{
 const bytes=Buffer.from('input sentinel for custody test');
 const report=Buffer.from('B31.3 (2022) B31J\r\n2 (SUS) W+P1\r\nAmbient Temperature ........ 17.997 C\r\nBourdon Option ........ 1.000\r\n');
 const hash=b=>createHash('sha256').update(b).digest('hex');
 const profile={schema:'lfea-accdb-job-profile/v1',sourceSha256:hash(bytes),evidence:'Reviewed execution report',
   sustainedReplay:{name:'User-selected case',reportSha256:hash(report),edition:'B31_3_2022_B31J_2017',
     caseNumber:2,expression:'W+P1',ambientC:17.997,bourdon:'TRANSLATION',smooth90:true}};
 assert.equal(reviewedSustainedProfile(bytes,JSON.stringify(profile),report).bourdon,'TRANSLATION');
 for(const patch of [{caseNumber:3},{expression:'W+P2'},{ambientC:21},{bourdon:'NONE'},{edition:'B31_3_2018_APPENDIX_D'}])
   assert.throws(()=>reviewedSustainedProfile(bytes,JSON.stringify({...profile,sustainedReplay:{...profile.sustainedReplay,...patch}}),report));
 assert.throws(()=>reviewedSustainedProfile(bytes,JSON.stringify(profile),Buffer.concat([report,Buffer.from('modified')])));
 assert.throws(()=>reviewedSustainedProfile(Buffer.from('different ACCDB'),JSON.stringify(profile),report));
});

test('Sustained recovery accepts the closed-end extension membrane exactly once',()=>{
 const a=evaluate(global),b=evaluate(global,'END',{pressureBasis:'CLOSED_END_EXTENSION'});
 assert.equal(a.stressMPa,b.stressMPa);
 const base={hasSourceInletStation:true,caseSif:{category:'Sustained',pressureMPa:.2,slot:1,
   multiplier:1,inPlane:1.60914952,outOfPlane:1.34095793,torsional:1}};
 const correction={rule:'B31J_SINGLE_FLANGED_H_1_6',coefficient:.82348663};
 assert.equal(bm3SustainedBendBasis('B31_3_2022_B31J_2017',{...base,flangedEnds:{count:1,correction}},.2).indices[0],base.caseSif.inPlane);
 assert.equal(bm3SustainedBendBasis('B31_3_2022_B31J_2017',{...base,flangedEnds:{count:2,correction}},.2),null);
});

test('Reviewed result export separates what-if results and straight references from scored bends',()=>{
 const job={expectedDigest:'source-hash',uxmlSha256:'uxml-hash',payload:'do not export',sourceFiles:{model:'case.accdb',report:'case.out'},
  project:{name:'Reviewed case',edition:'B31_3_2022_B31J_2017',bourdon:'TRANSLATION',
   sustainedReplay:{caseNumber:2,expression:'W+P1',reportSha256:'report-hash',ambientC:18}},
  reference:[{id:'bend-end',stressMPa:60,sourceRow:{table:'OUTPUT_COMPONENT_STRESSES',from:168,to:170,column:'CODE_STRESST'}},
   {id:'bend-start',stressMPa:52},{id:'straight',stressMPa:40,straight:true}]};
 const result={caseId:'BM3-L2',residual:0,rows:[],bendFactors:[],
  sustainedStress:{declared:[{id:'bend-end',stressMPa:62}]}};
 const source=reviewedCaseExport(job,result);
 assert.equal(source.source.uxmlSha256,'uxml-hash');
 assert.equal(source.caesar.bendComparison[0].deltaMPa,2);
 assert.equal(source.caesar.bendComparison[1].saMPa,null);
 assert.equal(source.caesar.straightReferenceOnly.length,1);
 assert.equal(source.case.sourceBourdon,'TRANSLATION');
 assert.ok(!JSON.stringify(source).includes(job.payload));
 const whatIf=reviewedCaseExport(job,result,{bourdon:'NONE'});
 assert.equal(whatIf.caesar.status,'excluded-for-what-if');
 assert.deepEqual(whatIf.caesar.bendComparison,[]);
 assert.deepEqual(whatIf.caesar.straightReferenceOnly,[]);
 assert.equal(whatIf.case.appliedBourdon,'NONE');
 assert.equal(reviewedCaseExport(job,{...result,caseId:'BM3-L9'}),null);
});

test('Thermal sustained review only admits the qualified Appendix D scope',()=>{
 const options={input:{role:'THERMAL_SUS_LABEL',geometry:{segments:[]}},frame:{results:{elementResults:{}}},
  project:{edition:'B31_3_2018_APPENDIX_D',mechanicalInputs:{members:[]}},
  bendFactors:[{owner:'BEND-1',node:'10'}]};
 assert.equal(bm3SustainedReview(options)[0].id,'BEND-1');
 assert.deepEqual(bm3SustainedReview({...options,input:{...options.input,role:'OPE'}}),[]);
 assert.deepEqual(bm3SustainedReview({...options,project:{...options.project,edition:'B31_3_2022_B31J_2017'}}),[]);
});
test('Sustained override changes only the requested bend stress index on the same recovered actions',()=>{
 const b={owner:'BEND-4',caseSif:{category:'Sustained',inPlane:2,outOfPlane:1.5,slot:1}};
 const bend={id:'arc',startNodeId:'a',endNodeId:'b',meta:{elbow:{sourceElbowId:b.owner},pipe:{od_mm:100,wall_mm:5},sourceCorrosionMm:0,
  pressure:{internalMPa:1,axialBasis:'MEMBRANE_ONLY'}}};
 const ctx={input:{role:'SUS',geometry:{segments:[bend]}},
  frame:{results:{elementResults:{first:{sourceMemberId:'arc',startNodeId:'a',endNodeId:'b',localAxes:global,
   localEndForces:[0,0,0,0,0,0,0,0,0,0,0,500000]}}}},
  project:{edition:'B31_3_2018_APPENDIX_D',mechanicalInputs:{members:[
   {id:'E4',from:'n1',to:'n2',startMm:[0,0,0],endMm:[100,0,0]},{id:'E5',from:'n2',to:'n3',startMm:[100,0,0],endMm:[100,100,0]}]}}};
 const run=bendFactors=>bm3SustainedReview({...ctx,bendFactors}).find(row=>row.id==='BEND-4-end');
 const source=run([b]), edit=run([{...b,requestedSustainedIndices:{inPlane:3}}]);
 assert.deepEqual(edit.indices,[3,1.5,1,1]);
 assert.equal(edit.inPlaneNmm,source.inPlaneNmm);
 assert.equal(edit.bendingMPa,source.bendingMPa*1.5);
 assert.match(edit.factorBasis,/explicit/);
 assert.deepEqual(b.caseSif,{category:'Sustained',inPlane:2,outOfPlane:1.5,slot:1});
});
