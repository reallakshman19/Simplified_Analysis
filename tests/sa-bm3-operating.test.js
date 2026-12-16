import assert from 'node:assert/strict';
import test from 'node:test';
import {bm3OperatingReview,bm3SustainedReview} from '../src/3d-analysis/solvers/bm3SustainedReview.js';

const fixture=(stressRole='OPE',role='CONTROL',edition='B31_3_2018_APPENDIX_D')=>{
 const od=323.85,wall=12.7,d=od-2*wall,z=Math.PI*(od**4-d**4)/(32*od);
 return {input:{role,stressRole,geometry:{segments:[{id:'arc',startNodeId:'entry',endNodeId:'exit',
  meta:{elbow:{sourceElbowId:'BEND-3'},pipe:{od_mm:od,wall_mm:wall},sourceCorrosionMm:1.6,
   pressure:{internalMPa:3,axialBasis:'MEMBRANE_ONLY'}}}]}},
  project:{edition,mechanicalInputs:{members:[{id:'E3',from:'N:10',to:'N:15',startMm:[0,0,0],endMm:[0,1,0]},
   {id:'E4',from:'N:15',to:'N:20',startMm:[0,1,0],endMm:[1,1,0]}]}},
  frame:{results:{elementResults:{arc:{sourceMemberId:'arc',startNodeId:'entry',endNodeId:'exit',localAxes:[[1,0,0],[0,1,0],[0,0,1]],
   localEndForces:[0,0,0,0,0,0,0,0,0,2*z*5.263620853424072,0,z*13.897795677185059/2.2162013053894043]}}}},
  bendFactors:[{owner:'BEND-3',node:'15',flangedEnds:{count:0},requestedSustainedIndices:{inPlane:9},
   caseSif:{category:'Operating',pressureBasis:'Highest declared',slot:1,multiplier:1,inPlane:2.2162013053894043,outOfPlane:1.846834421157837,torsional:1}}]};
};
test('Appendix D operating outlet uses nominal wall and separate longitudinal grouping',()=>{
 const source=fixture(), result=bm3OperatingReview(source);
 const [row]=result.rows;
 assert.equal(row.id,'BEND-3-end');assert.equal(row.station,'Outlet tangent');
 assert.ok(Math.abs(row.stressMPa-34.34039306640625)<.00001);
 assert.equal(row.sourceCorrosionMm,1.6); assert.equal(row.corrosion,0);
 assert.equal(row.indices[0],2.2162013053894043);
 for(const property of ['allowableMPa','ratio','pass'])assert.ok(!(property in row));
 assert.deepEqual(bm3SustainedReview(source),[]);
});
test('Operating results only follow an explicit OPE stress role and verified edition',()=>{
 assert.equal(bm3OperatingReview(fixture('CONTROL')),null);
 assert.equal(bm3OperatingReview(fixture('THERMAL_SUS_LABEL','THERMAL_SUS_LABEL')),null);
 assert.match(bm3OperatingReview(fixture('OPE','OPE','B31_3_2022_B31J_2017')).reason,/not verified/);
 const source=fixture(); source.bendFactors[0].flangedEnds.count=1;
 assert.match(bm3OperatingReview(source).rows[0].reason,/not been verified/);
 source.frame.results.contactConverged=false;
 assert.deepEqual(bm3OperatingReview(source).rows,[]);
});
