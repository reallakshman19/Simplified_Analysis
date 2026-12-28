import {dd,addDD,mulDD,addMatrixDD} from './ddFactor.js';
import {axesTransform3d,localStiffness3d,transpose,matMul} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/stiffness3d.js';
import {addSparse} from './sparseLdl.js';
import {sameCaseData} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/caseRecordOwner.js';
const numberKey=v=>Object.is(v,-0)?'-0':String(v);
function matrices(delta,normal,L,mech){
 const {R,T}=axesTransform3d(delta,normal),TT=transpose(T),kl=localStiffness3d(L,mech.EA,mech.EI,mech.GJ,mech.bending,mech.directional),kg=matMul(matMul(TT,kl),T),entries=[];
 for(let i=0;i<12;i++)for(let j=0;j<12;j++)if(kg[i][j]!==0)entries.push([i,j,kg[i][j]]);
 return {R,T,TT,kl,kg,entries};
}
export function createMemberCaseReuse(owner){
 let previousMatrices=new Map(),currentMatrices=new Map(),previousRecovery=new Map(),currentRecovery=new Map(),matrixHits=0,recoveryHits=0;
 return {
  begin(){previousMatrices=currentMatrices;currentMatrices=new Map();previousRecovery=currentRecovery;currentRecovery=new Map();matrixHits=0;recoveryHits=0;},
  matrices(delta,normal,L,mech,enabled){
   // Only the actual numerical inputs of the prismatic transform/stiffness
   // participate; tapered members take the original path.
   const values=[...delta,L,mech.EA,mech.EI,mech.GJ,mech.directional?.EIy??mech.EI,mech.directional?.EIz??mech.EI];
   if(!enabled||mech.bending||!values.every(Number.isFinite)||normal!=null&&(!Array.isArray(normal)||normal.length!==3||!normal.every(Number.isFinite)))return matrices(delta,normal,L,mech);
   const key=values.map(numberKey).join('|')+'|'+(normal==null?'AUTO':normal.map(numberKey).join('|'));
   const old=currentMatrices.get(key)??previousMatrices.get(key);
   if(old){matrixHits++;currentMatrices.set(key,old);return old;}
   const v=matrices(delta,normal,L,mech);currentMatrices.set(key,v);return v;
  },
  recover(id,input,compute,enabled){
   if(!enabled)return compute();
   const old=previousRecovery.get(id);
   if(old&&sameCaseData(input,old.input)){recoveryHits++;currentRecovery.set(id,old);return old.value;}
   const value=owner.share(compute());currentRecovery.set(id,{input,value});return value;
  },
  statistics(){return {memberMatrixHits:matrixHits,memberRecoveryHits:recoveryHits};}
 };
}
export function memberMatrices(delta,normal,L,mech,session,settings){
 return session?session.matrices(delta,normal,L,mech,settings.memberMatrixReuse!==false):matrices(delta,normal,L,mech);
}
export function assembleMemberContribution({K,rhs,mechanical,ix,pg,pm,mat,useSparse,delta}){
 for(let i=0;i<12;i++){rhs[ix[i]]+=pg[i];mechanical[ix[i]]+=pm[i];}
 if(useSparse&&delta&&delta.every(Number.isFinite)){
  // Actual beam relative end deformation B=[-I, rigid lever arm, I].
  // Reconstruct the original end-B stiffness block in exact arithmetic:
  // invariant translation and rotation modes, not edited reaction values.
  const [x,y,z]=delta,B=Array.from({length:6},(_,i)=>Array.from({length:12},(_,j)=>j===i?-1:j===i+6?1:0));
  B[0][4]=-z;B[0][5]=y;B[1][3]=z;B[1][5]=-x;B[2][3]=-y;B[2][4]=x;
  const k=Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>mulDD(addDD(dd(mat.kg[i+6][j+6]),dd(mat.kg[j+6][i+6])),dd(.5))));
  for(let i=0;i<12;i++)for(let j=0;j<12;j++){let v=dd(0);for(let a=0;a<6;a++)if(B[a][i])for(let b=0;b<6;b++)if(B[b][j])v=addDD(v,mulDD(mulDD(dd(B[a][i]),k[a][b]),dd(B[b][j])));if(v[0]||v[1])addMatrixDD(K,ix[i],ix[j],v);}
 }else if(useSparse){for(const [i,j,v] of mat.entries)addSparse(K,ix[i],ix[j],v);}
 else for(let i=0;i<12;i++)for(let j=0;j<12;j++)K[ix[i]][ix[j]]+=mat.kg[i][j];
}
