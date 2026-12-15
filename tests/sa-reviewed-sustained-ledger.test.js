import test from 'node:test';
import assert from 'node:assert/strict';
import {buildReviewedSustainedLedger,readCaesarBendRanges} from '../scripts/reviewed-sustained-ledger.mjs';

const header='CAESAR II  MISC. BEND REPORT\n BEND FLANGE h SIFi SIFo SIFt FLEXi FLEXo';
const row='42 1-Single 0.312 1.609-> 1.612 1.341-> 1.343 1.000-> 1.000 3.427-> 3.433 3.427-> 3.433';
const fixture=()=>({source:{edition:'edition',bourdon:'TRANSLATION',ambientC:17.997,pressureCase:'W+P1'},
 project:{edition:'edition',bourdon:'TRANSLATION',sustainedReplay:{caseNumber:2,expression:'W+P1',ambientC:17.997}},
 result:{caseId:'BM3-L2',residual:0,bendFactors:[{owner:'BEND-9',node:'42',pressureMPa:.2,flangedEnds:{count:1,pointer:3},
  flexibilityInPlane:3.428,flexibilityOutOfPlane:4,caseSif:{slot:1,category:'Sustained',pressureMPa:.2,inPlane:1.61,outOfPlane:1.340958,torsional:1}}],
 sustainedStress:{declared:[{id:'BEND-9-end',station:'Outlet tangent',stressMPa:61},{id:'BEND-9-start',station:'Inlet tangent',stressMPa:50},
  {id:'BEND-9-mid-in',reason:'Not recovered'}]}},
 reference:[{id:'BEND-9-end',owner:'BEND-9',node:42,stressMPa:60,sourceRow:{table:'OUTPUT_COMPONENT_STRESSES',caseNumber:2,from:41,to:42,column:'CODE_STRESST'}},
  {id:'BEND-9-straight-out',owner:'BEND-9',node:42,straight:true,stressMPa:40}],report:header+'\n'+row});

test('OUT factors retain line, range and printed precision rather than pretending to be point data',()=>{
 const [r]=readCaesarBendRanges(fixture().report);
 assert.deepEqual([r.line,r.node,r.flangedEnds],[3,42,1]);
 assert.deepEqual(r.factors.kInPlane,{min:3.427,max:3.433,printed:['3.427','3.433']});
 const f=buildReviewedSustainedLedger(fixture()).bends[0].factors;
 assert.equal(f.sifOutOfPlane.withinPrintedPrecision,true);
 assert.equal(f.kOutOfPlane.withinPrintedPrecision,false);
});

test('report separates physical section, solved-only and reference-only results',()=>{
 const r=buildReviewedSustainedLedger(fixture()), b=r.bends[0];
 assert.deepEqual(r.summary,{compared:1,diagnostic:1,unavailable:1,'reference-only':1});
 assert.equal(b.physicalFlangeSide,null);
 assert.deepEqual(b.points[0].sourceRow,fixture().reference[0].sourceRow);
 assert.equal(b.points[0].deltaMPa,1);
});

test('wrong run, conflicting or duplicate bend rows and missing end evidence never score',()=>{
 for(const modify of [f=>{f.result.caseId='BM3-L4';},f=>{f.report=f.report.replace('1-Single','None');},
  f=>{f.report+='\n'+row;},f=>{f.result.bendFactors[0].flangedEnds.count=null;},
  f=>{f.result.bendFactors[0].caseSif.pressureMPa=.3;}]){
  const f=fixture();modify(f);const ledger=buildReviewedSustainedLedger(f);
  assert.equal(ledger.summary.compared,0);
  assert.ok(Object.values(ledger.bends[0].factors).every(x=>x.status!=='compared'));
 }
});

test('duplicate reference sections do not turn into a scored match',()=>{
 const f=fixture();f.reference.push({...f.reference[0]});
 assert.equal(buildReviewedSustainedLedger(f).summary.compared,0);
});

