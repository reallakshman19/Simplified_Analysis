import test from 'node:test';
import A from 'node:assert/strict';
import {normalizeBm3ReviewProfile,bm3WhatIf} from '../src/3d-analysis/model/bm3ReviewSettings.js';
import {applyReviewedTee,bm3TeeForSelectedCode} from '../src/3d-analysis/model/teeReviewSettings.js';
import {branchEndGeometry,compileBranchEnd} from '../src/vendors/pcd/src/engine/frame/branchEndCondition.js';
import {localStiffness3d} from '../src/vendors/pcd/src/engine/frame/stiffness3d.js';
const digest='a'.repeat(64), tee={source:'TABLE_D300_WELDING_TEE / approved replay',nodeId:'N:120',branchId:'E18',end:'START',runIds:['E11','E12'],offsetMm:[100,0,0],referenceY:[0,1,0],spring_NmmPerRad:null,rotationalSprings_NmmPerRad:{RZ:8e8}};
const edit={identity:{digest,nodeId:tee.nodeId,branchId:tee.branchId,end:tee.end,runIds:tee.runIds},reason:'Reviewed centerline',geometry:{mode:'CENTERLINE'},rotationByAxis:{}};
const g=t=>branchEndGeometry({type:'PIPE',id:t.branchId,meta:{sourceTeeEnd:t}},[1000,0,0]);
test('review survives save normalization and suppresses source comparisons',()=>{const notes=[],x=normalizeBm3ReviewProfile(JSON.parse(JSON.stringify({digest,mechanics:{teeOverrides:[edit]}})),notes); A.deepEqual(notes,[]);A.deepEqual(x.mechanics.teeOverrides,[edit]);A.equal(bm3WhatIf(null,x.mechanics,1),true);A.equal(bm3WhatIf(null,{},1),false);});
test('zero offset needs explicit review, and preserves the spring for either branch end',()=>{A.throws(()=>g({...tee,offsetMm:[0,0,0]}),/does not fit/); for(const end of ['START','END']){
 const t={...tee,end,offsetMm:[end==='START'?100:-100,0,0]}, o={...edit,identity:{...edit.identity,end}};
 const c=applyReviewedTee(t,digest,o);A.deepEqual(c.rotationalSprings_NmmPerRad,{RZ:8e8});A.equal(Math.abs(g(c).offset),0);A.equal(g(c).length,1000);A.equal(Math.abs(g(t).offset),100);
 const k=localStiffness3d(1000,2e8,9e11,1e11),z=Array(12).fill(0), i=g(c).base+5;
 const k1=compileBranchEnd(g(c),k,z,z,0).kl[i][i];A(Math.abs(k1-k[i][i]*8e8/(k[i][i]+8e8))<1e-4);
 A.throws(()=>applyReviewedTee(t,'b'.repeat(64),o),/does not match/);
}});
test('axis-specific RIGID edit leaves the original stiffness and offset untouched',()=>{const c=applyReviewedTee(tee,digest,{...edit,geometry:undefined,rotationByAxis:{RZ:{mode:'RIGID'}}});A.deepEqual(c.offsetMm,tee.offsetMm);A.deepEqual(c.rotationalSprings_NmmPerRad,{});A.equal(tee.rotationalSprings_NmmPerRad.RZ,8e8);});

test('Appendix D suppresses only the generated arm; source evidence and review remain independent',()=>{
 const edition='B31_3_2018_APPENDIX_D';
 const assumed=bm3TeeForSelectedCode(tee,edition);
 A.deepEqual(assumed.offsetMm,[0,0,0]);
 A.deepEqual(assumed.rotationalSprings_NmmPerRad,{});
 A.deepEqual(tee.offsetMm,[100,0,0]);
 A.equal(g(assumed).length,1000);
 const b31j={...tee,source:'TABLE_1_1_SKETCH_2_1_WELDING_TEE / projected'};
 A.equal(bm3TeeForSelectedCode(b31j,'B31_3_2022_B31J_2017'),b31j);
 const explicit={...tee,source:'Explicit source geometry'};
 A.equal(bm3TeeForSelectedCode(explicit,edition),explicit);
 const manual=applyReviewedTee(assumed,digest,{...edit,geometry:{mode:'OFFSET',vectorMm:[57.15,0,0]}});
 A.equal(g(manual).offset,57.15);
 A.deepEqual(manual.rotationalSprings_NmmPerRad,{});
 const spring=applyReviewedTee(assumed,digest,{...edit,geometry:undefined,rotationByAxis:{RZ:{mode:'SPRING',stiffnessNmmPerRad:8e8}}});
 A.equal(g(spring).offset,0);
 A.equal(spring.rotationalSprings_NmmPerRad.RZ,8e8);
});
