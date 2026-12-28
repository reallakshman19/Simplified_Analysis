import test from 'node:test';import assert from 'node:assert/strict';import {nativeAnchorGroup} from '../src/sketcher/adapters/cii14AnchorGroupReview.js';import {createIso3dEngine} from '../src/vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js';
const row=(line,node,cnode)=>({line,node,cnode,type:1,raw:[String(node),'1','1751200000000','0','0',String(cnode)],cosines:[0,0,0]});
const native={status:'VERIFIED_ORIGINAL_BYTES',sourceSha256:'synthetic',stiffnessUnits:{label:'N/cm'},rows:[row(1,1,0),row(2,3,2)],geometry:{cnodeLinks:[{line:2,node:3,cnode:2,type:1,sourceOffset:'NOT_DECLARED_IN_RESTRAINT_SLOT'}]}};
const nodes=[{id:'A',station:1,point:[0,0,0]},{id:'B',station:2,point:[1000,0,0]},{id:'C',station:3,point:[1000,0,0]},{id:'D',station:4,point:[2000,0,0]}],options={confirmed:true,idealNativeRigidSentinel:true};
test('native absolute and exact relative anchor evidence is unique, explicit, and refuses finite marker/shift/cycle',()=>{
 const p=nativeAnchorGroup(native,nodes,options);assert.ok(p.ok,p.reason);assert.deepEqual(p.absoluteNodes,['A']);assert.deepEqual(p.rigidLinks,[{id:'native-anchor:2',masterNodeId:'B',slaveNodeId:'C',enabled:true}]);assert.equal(p.receipt.analysisRelease,'BLOCKED');
 assert.equal(nativeAnchorGroup(native,nodes,{...options,confirmed:false}).ok,false);assert.equal(nativeAnchorGroup(native,nodes.map(x=>x.id==='C'?{...x,point:[1000.001,0,0]}:x),options).ok,false);
 assert.equal(nativeAnchorGroup({...native,rows:[native.rows[0],{...native.rows[1],raw:['3','1','100','0','0','2']}]},nodes,options).ok,false);
 assert.equal(nativeAnchorGroup({...native,rows:[...native.rows,row(3,2,3)],geometry:{cnodeLinks:[...native.geometry.cnodeLinks,{line:3,node:2,cnode:3,type:1,sourceOffset:'NOT_DECLARED_IN_RESTRAINT_SLOT'}]}},nodes,options).ok,false);
});
test('unchanged solver: co-located relative anchor transmits signed axial load and preserves two independent node IDs',()=>{
 const p=nativeAnchorGroup(native,nodes,options),D=100,t=5,E=200000,A=Math.PI/4*(D*D-(D-2*t)**2),F=1000,L=1000;
 const geometry={unit:'mm',nodes:nodes.map(n=>({id:n.id,x:n.point[0],y:n.point[1],z:n.point[2],restraint:p.absoluteNodes.includes(n.id)?'ANCHOR':'FREE'})),segments:[['P','A','B'],['Q','C','D']].map(([id,startNodeId,endNodeId])=>({id,startNodeId,endNodeId,type:'PIPE',diameter:D,thickness:t,material:'Explicit',meta:{densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0}}))};
 const result=createIso3dEngine().runSolver('spatial-frame-3d',{geometry,settings:{modulusMPa:E,poisson:.3,thermalEnabled:false,accelerationMmS2:[0,0,0],rigidLinks:p.rigidLinks,nodeOverrides:{D:{loads:{x:F}}}}});
 assert.equal(result.status,'CALCULATED',JSON.stringify(result.diagnostics));const r=result.results,near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b)),a+' vs '+b);
 near(r.nodeResults.B.displacement[0],F*L/(E*A));near(r.nodeResults.C.displacement[0],F*L/(E*A));near(r.nodeResults.D.displacement[0],2*F*L/(E*A));near(r.nodeResults.A.reaction[0],-F);
 for(let k=0;k<6;k++)near(r.nodeResults.B.displacement[k],r.nodeResults.C.displacement[k]);
 const link=r.rigidResults['native-anchor:2'];assert.ok(link.kinematicOnly);near(Math.abs(link.forceAtRootN[0]),F);assert.equal(link.mass,null);
});
