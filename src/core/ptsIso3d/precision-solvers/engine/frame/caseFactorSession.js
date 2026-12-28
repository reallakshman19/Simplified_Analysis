import {createCaseRecordOwner} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/caseRecordOwner.js';
import {createMemberCaseReuse} from './memberCaseReuse.js';
import {createReusableFrameSolver} from './reusableFactor.js';
// Owned by one named case execution, never persisted or shared across projects.
// Compare actual assembled stiffness, not a guessed input-property fingerprint.
export function createCaseFactorSession(){
 let prior=null;const recordOwner=createCaseRecordOwner(),memberReuse=createMemberCaseReuse(recordOwner);
 return {recordOwner,memberReuse,acquire(K,options){
  const {sparse,pivotTolerance,cacheSize}=options;
  const same=cacheSize>0&&prior&&prior.sparse===sparse&&prior.pivotTolerance===pivotTolerance&&prior.cacheSize===cacheSize&&sameMatrix(K,prior.K,sparse);
  if(same)return {engine:prior.engine,matrixReused:true};
  const engine=createReusableFrameSolver(K,options);
  prior=cacheSize>0?{K,sparse,pivotTolerance,cacheSize,engine}:null;
  return {engine,matrixReused:false};
 }};
}
function sameMatrix(a,b,sparse){
 if(a.length!==b.length)return false;
 for(let i=0;i<a.length;i++){
  if(sparse){
   if(a[i].size!==b[i].size)return false;
   for(const [j,v] of a[i])if(b[i].get(j)!==v||(a.ddLow?.[i]?.get(j)??0)!==(b.ddLow?.[i]?.get(j)??0))return false;
  }else{
   if(a[i].length!==b[i].length)return false;
   for(let j=0;j<a[i].length;j++)if(a[i][j]!==b[i][j])return false;
  }
 }
 return true;
}
