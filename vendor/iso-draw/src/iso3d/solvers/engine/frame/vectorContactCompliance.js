import {dot3,sub3,add3,scale3,norm3,tangent3,near3,mix3,finite3,validContactFrame,nodeDisplacement} from './affineContactCompliance.js';
const axes=['x','y','z'];
const unit=i=>axes.map((_,j)=>i===j?1:0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const round=(...v)=>4096*Number.EPSILON*Math.max(Number.MIN_VALUE,...v.flat(Infinity).map(Math.abs));
const project=(basis,v)=>basis.map(b=>dot3(b,v));
const fromBasis=(basis,v)=>basis.reduce((sum,b,i)=>add3(sum,scale3(b,v[i])),[0,0,0]);
const matrixVector=(columns,v)=>columns.reduce((sum,c,i)=>add3(sum,scale3(c,v[i])),[0,0,0]);
const positiveMatrix=H=>H[0][0]>0&&H[1][1]>0&&H[0][0]*H[1][1]>H[0][1]*H[1][0];
/** Actual frame-derived single-contact flexibility. The frozen linear
 * structure must respond affinely to actions, satisfy reciprocal flexibility
 * and have no normal↔tangent coupling to floating-point assembly precision.
 * Thus on a finite positive normal branch the Coulomb cap is an affine
 * scalar; two-dimensional tangent evolution is independent of that branch.
 * This is not a claim for an opening face or arbitrary coupled 3D contact. */
export function recoverVectorContactCompliance({contact:c,previous,interpolate,inspect,tolN,tolU}){
 const n=c.normal,p0=c.referenceDisplacementMm,old=previous.results.contact.records;
 if(old.length!==1||old[0].id!==c.id||!old[0].active||!(old[0].normalReactionN>tolN)||!finite3(old[0].frictionGlobalN)||!finite3(p0))return null;
 const us=[0,.5,1].map(t=>{
  const f=inspect(interpolate(t),[]);
  return validContactFrame(f)&&!f.results.contact.records.length?nodeDisplacement(f,c):null;
 });
 if(!us.every(finite3)||!near3(us[1],mix3(us[0],us[2],.5),round(us)))return null;
 const viable=[0,.5,1].filter(t=>(interpolate(t).caseMechanicalFactor??1)>0);
 if(viable.length<2)return null;
 const load=Math.max(1024,Math.abs(old[0].normalReactionN)+norm3(old[0].frictionGlobalN));
 const columnsAt=t=>{
  const at=interpolate(t),factor=at.caseMechanicalFactor??1,base=us[t===0?0:t===.5?1:2],out=[];
  for(const dof of axes){
   const f=inspect({...at,nodeLoadTerms:[...(at.nodeLoadTerms??[]),{nodeId:c.nodeId,dof,value:load/factor,mode:'ADD'}]},[]);
   if(!validContactFrame(f)||f.results.contact.records.length)return null;
   const u=nodeDisplacement(f,c);if(!finite3(u))return null;
   out.push(scale3(sub3(u,base),1/load));
  }
  return out;
 };
 const C=columnsAt(viable[0]),C1=columnsAt(viable.at(-1));
 if(!C||!C1)return null;
 const cRound=round(C,C1,...us.map(u=>scale3(u,1/load)));
 for(let k=0;k<3;k++){
  if(!near3(C[k],C1[k],cRound))return null;
  for(let l=0;l<3;l++)if(Math.abs(C[k][l]-C[l][k])>cRound)return null;
 }
 const axis=unit([0,1,2].reduce((i,j)=>Math.abs(n[i])<=Math.abs(n[j])?i:j)),u=tangent3(axis,n),t0=scale3(u,1/norm3(u));
 const basis=[t0,cross(n,t0)],Cn=matrixVector(C,n),cNN=dot3(Cn,n),ct=basis.map(b=>matrixVector(C,b));
 if(!Number.isFinite(cNN)||cNN<0)return null;
 // Do not silently disregard a finite normal/tangent coupling, even when
 // the user's convergence tolerance is much looser than that perturbation.
 if(project(basis,Cn).some(v=>Math.abs(v)>cRound)||ct.some(v=>Math.abs(dot3(v,n))>cRound))return null;
 const H=basis.map((b,i)=>basis.map((_,j)=>dot3(b,ct[j])+(i===j?1/c.tangentialStiffnessNPerMm:0)));
 H[0][1]=H[1][0]=(H[0][1]+H[1][0])/2;
 if(!positiveMatrix(H)||!H.flat().every(Number.isFinite))return null;
 const free=t=>mix3(us[0],us[2],t),tFree=t=>project(basis,free(t)),plane=c.settlementMm-c.gapMm;
 const R=t=>(plane-dot3(n,free(t)))/(cNN+1/c.normalStiffnessNPerMm);
 if(!(Math.min(R(0),R(1))>tolN))return null; // linear bearing, strictly positive throughout
 const prevU=nodeDisplacement(previous,c),p=project(basis,p0),f=project(basis,old[0].frictionGlobalN);
 const globalF=v=>fromBasis(basis,v),globalP=v=>fromBasis(basis,v);
 const fullDisplacement=(t,f)=>add3(free(t),matrixVector(C,add3(scale3(n,R(t)),globalF(f))));
 if(!finite3(prevU)||!near3(prevU,fullDisplacement(0,f),tolU)||Math.abs(R(0)-old[0].normalReactionN)>tolN||
    !near3(old[0].frictionGlobalN,globalF(f),tolN))return null;
 // Ensure the carried reference agrees with the actual elastic law at the
 // start; a stale/foreign plastic reference cannot seed integration.
 if(!near3(tangent3(p0,n),add3(tangent3(prevU,n),scale3(globalF(f),1/c.tangentialStiffnessNPerMm)),tolU))return null;
 // Reserve this estimate for a genuine two-axis path. A prior scalar branch
 // remains owned by the more specific piecewise affine certifier.
 const delta=tFree(1).map((x,i)=>x-tFree(0)[i]);
 const elasticDirection=H.map(row=>row[0]*f[0]+row[1]*f[1]);
 const parallel=(a,b)=>Math.abs(a[0]*b[1]-a[1]*b[0])<=round(a,b)*Math.max(Math.hypot(...a),Math.hypot(...b));
 if(parallel(delta,elasticDirection)){
  const hd=H.map(row=>row[0]*delta[0]+row[1]*delta[1]);
  if(parallel(hd,delta))return null;
 }
 return {H,basis,p,f,free:tFree,normal:R,cap:t=>c.frictionCoefficient*R(t),globalF,globalP,fullDisplacement};
}
