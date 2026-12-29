import test from 'node:test';import assert from 'node:assert/strict';import {ddSparseFactor,dotDD,dd,ddValue} from '../src/core/ptsIso3d/precision-solvers/engine/frame/ddFactor.js';import {solveLinearConstraints} from '../src/core/ptsIso3d/precision-solvers/engine/frame/constraintElimination.js';import {createPrecisionReferenceEngine} from '../src/core/ptsIso3d/precision-solvers/precisionReferenceEngine.js';import {createIso3dEngine} from '../src/vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js';import {withPrecisionBilinearReference,runBilinearWReference} from '../src/sketcher/adapters/cii14BilinearWReferenceRun.js';import {ptsIsoDiagnosticInputSha as ciiPeerInputSha} from '../src/core/ptsIso3d/ptsIso3dApi.js';
test('double-double sparse factor retains the low word and checks original ill-conditioned equations',()=>{
 const K=[new Map([[0,1e12],[1,1e12-1]]),new Map([[0,1e12-1],[1,1e12]])],b=[1,0],x=ddSparseFactor(K,1e-13).solve(b);
 const expected=[1e12/(2e12-1),-(1e12-1)/(2e12-1)];
 assert.ok(x.some(q=>q[1]!==0));for(let i=0;i<2;i++){assert.ok(Math.abs(ddValue(x[i])-expected[i])<1e-14);assert.ok(Math.abs(ddValue(dotDD(K[i],x,dd(-b[i]))))<1e-15);}
 const rounded=x.map(q=>dd(q[0]));assert.ok(Math.max(...K.map((r,i)=>Math.abs(ddValue(dotDD(r,rounded,dd(-b[i]))))))>1e-6);
});
test('large exact reduced constraint equations retain high precision and signed physical residual',()=>{
 const n=320,K=Array.from({length:n},(_,i)=>new Map([[i,1e12],[i^1,1e12-1]])),rhs=Array.from({length:n},(_,i)=>i%2?0:1),transform=Array.from({length:n},(_,i)=>[[i,1]]),z=Array(n).fill(0);
 const r=solveLinearConstraints({K,rhs,spring:z,useSparse:true,transform,dimension:n,constraints:[],factorCache:new Map()});assert.ok(r.uLo?.some(v=>v!==0));assert.ok(r.residual<1e-12,r.residual);assert.equal(r.statistics.algorithm,'private-double-double-sparse-LDL');
});
test('precision is explicitly optional, only two diagnostic methods, baseline unchanged',async()=>{
 const base=createIso3dEngine(),p=createPrecisionReferenceEngine();assert.equal(base.registry.listSolvers().length,13);assert.deepEqual(p.registry.listSolvers().map(x=>x.id),['spatial-frame-3d','contact-history']);
 const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:1000,y:0,z:0,restraint:'FREE'}],segments:[{id:'P',startNodeId:'A',endNodeId:'B',type:'PIPE',diameter:100,thickness:5,material:'Explicit',meta:{densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0}}]},input={geometry,settings:{modulusMPa:200000,poisson:.3,accelerationMmS2:[0,0,0],thermalEnabled:false,contacts:[],nodeOverrides:{B:{loads:{x:1000}}}},laws:[{id:'L',nodeId:'B',direction:'DOUBLE_ACTING',sourceCosines:[1,0,0],k1NPerMm:1000,k2NPerMm:100,fyN:500}]},ref={schema:'cii14-W-monotonic-source-reference/v1',scope:'ACTUAL_SOURCE_W_BILINEAR_MONOTONIC_REFERENCE',engineeringQualified:false,sourceRelease:'BLOCKED',input,inputSha256:await ciiPeerInputSha(input),sourceSha256:'synthetic'};
 const alt=await withPrecisionBilinearReference(ref);assert.equal(alt.solverVariant,'precision-cold-reference-v2');assert.notEqual(alt.inputSha256,ref.inputSha256);assert.equal(ref.input.settings.contactMaxIterations,undefined);assert.equal(alt.input.settings.contactMaxIterations,320);assert.equal(alt.input.settings.contactToleranceN,undefined);await assert.rejects(()=>withPrecisionBilinearReference(alt));
 const a=await runBilinearWReference(ref,base),b=await runBilinearWReference(alt,p);assert.equal(a.status,'REFERENCE_CALCULATED');assert.equal(b.status,'REFERENCE_CALCULATED');assert.equal(b.solverVariant,'precision-cold-reference-v2');assert.equal(b.engineeringQualified,false);assert.equal(b.sourceRelease,'BLOCKED');
});
import {memberMatrices,assembleMemberContribution} from '../src/core/ptsIso3d/precision-solvers/engine/frame/memberCaseReuse.js';import {matrixRowDD,getDD} from '../src/core/ptsIso3d/precision-solvers/engine/frame/ddFactor.js';
test('invariant high-precision assembly preserves straight, skew and tapered elastic stiffness and exact rigid-body mechanics',()=>{
 for(const delta of [[1000,0,0],[600,800,0],[300,400,1200]])for(const bending of [null,[[8e8,2e8],[2e8,6e8]]]){
  const L=Math.hypot(...delta),mat=memberMatrices(delta,null,L,{EA:2e8,EI:4e11,GJ:2e11,bending},null,{}),K=Array.from({length:12},()=>new Map()),rhs=Array(12).fill(0),ix=rhs.map((_,i)=>i);assembleMemberContribution({K,rhs,mechanical:[...rhs],ix,pg:rhs,pm:rhs,mat,useSparse:true,delta});
  const scale=Math.max(...mat.kg.flat().map(Math.abs));for(let i=0;i<12;i++)for(let j=0;j<12;j++)assert.ok(Math.abs(ddValue(getDD(K,i,j))-mat.kg[i][j])<=1e-12*scale);
  const T=[2,-4,8],w=[.125,-.25,.5],c=[w[1]*delta[2]-w[2]*delta[1],w[2]*delta[0]-w[0]*delta[2],w[0]*delta[1]-w[1]*delta[0]],rigid=[...T,...w,...T.map((v,i)=>v+c[i]),...w].map(dd);
  const residual=Math.max(...K.map((row,i)=>Math.abs(ddValue(matrixRowDD(K,i,rigid)))));assert.ok(residual<1e-10,residual);
 }
});
import {integratedCases,integratedComparisons} from './fixtures/pts-iso3d/eb20-multicontact-project.mjs';
test('optional precision reference preserves all six independent cold first-step curved multicontact fixtures',()=>{
 let n=0;for(const {b,expected} of integratedCases()){
  const run=createPrecisionReferenceEngine().runSolver('contact-history',{geometry:b.geometry,baseSettings:{...b.baseSettings,thermalEnabled:false,contactRecovery:true,contactMaxIterations:320},steps:[b.steps[0]]});
  const comparisons=integratedComparisons(run,[expected[0]]);assert.deepEqual(comparisons.filter(x=>!x.passed),[],b.id);n+=comparisons.length;
 }assert.equal(n,228);
});
import {fixtures} from './fixtures/pts-contact/contact-oracle.mjs';
test('precision cold reference preserves all six independent signed contact histories and both contact orderings',()=>{
 let count=0;const near=(a,b,t=1e-6)=>{assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(t,Math.abs(b)*1e-7),a+' vs '+b);count++;},eq=(a,b)=>{assert.equal(a,b);count++;};
 for(const fixture of fixtures)for(const reverse of [false,true]){
  const baseSettings={...fixture.baseSettings,contacts:reverse?[...fixture.contacts].reverse():fixture.contacts,contactRecovery:true,contactMaxIterations:320},run=createPrecisionReferenceEngine().runSolver('contact-history',{geometry:fixture.geometry,baseSettings,steps:fixture.steps});
  eq(run.status,'CALCULATED');eq(run.results.lastConvergedStep,fixture.expected.at(-1).id);
  for(const e of fixture.expected){const s=run.results.steps.find(s=>s.id===e.id),r=s.frame.results;eq(s.status,'CALCULATED');e.B.forEach((v,i)=>near(r.nodeResults.B.displacement[i],v,1e-8));e.root.forEach((v,i)=>near(r.nodeResults.A.reaction[i],v,1e-4));const by=new Map(r.contact.records.map(v=>[v.id,v]));
   if(e.faces)for(const x of e.faces){const q=by.get(x.id);eq(q.mode,x.mode);near(q.normalReactionN,x.normal);near(q.clearanceMm,x.clearance,1e-8);}
   else{const c=r.contact.records[0],t=s.transitions[0];eq(c.mode,e.mode);near(c.normalReactionN,e.normal);e.friction.forEach((v,i)=>near(c.frictionGlobalN[i],v));near(s.totalDissipationNmm,e.work,1e-7);near(t.incrementalDissipationNmm,e.increment,1e-7);near(t.tangentialSpringEnergyNmm,e.energy,1e-7);if(e.plastic&&e.mode!=='OPEN')near(t.plasticReferenceMm[0],e.plastic[0],1e-8);}
  }
 }assert.equal(count,1580);
});
