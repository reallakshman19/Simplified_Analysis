import {axesTransform3d,matMul,transpose,mv,dot,matrix} from './stiffness3d.js';
const finite=Number.isFinite,vec=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(finite);
const xyz=n=>[n.x,n.y,n.z];
// Six relative local DOFs at a common physical station. A symmetric positive-semidefinite
// stiffness is required; coupling terms retain their dimensional units.
export function validateJunctionStiffness(input){
 const K=Array.isArray(input)&&input.length===6&&input.every(finite)?input.map((v,i)=>input.map((_,j)=>i===j?v:0)):input;
 if(!Array.isArray(K)||K.length!==6||!K.every(r=>vec(r,6)))throw Error('Junction needs six diagonal stiffnesses or a 6x6 matrix.');
 if(K.some((r,i)=>r[i]<0))throw Error('Negative junction diagonal stiffness.');
 const scale=K.map((r,i)=>Math.sqrt(r[i])||1);
 const A=K.map((r,i)=>r.map((v,j)=>v/(scale[i]*scale[j])));
 for(let i=0;i<6;i++)for(let j=0;j<6;j++)if(Math.abs(A[i][j]-A[j][i])>1e-10)throw Error('Junction stiffness must be symmetric.');
 // LDL elimination with semidefinite zero pivots.
 for(let i=0;i<6;i++){
  const p=A[i][i];if(p< -1e-10)throw Error('Junction stiffness is not positive semidefinite.');
  if(p<=1e-12){if(A[i].slice(i+1).some(v=>Math.abs(v)>1e-10))throw Error('Junction zero stiffness couples a released DOF.');continue;}
  for(let j=i+1;j<6;j++)for(let k=i+1;k<6;k++)A[j][k]-=A[j][i]*A[i][k]/p;
 }
 return K.map(r=>[...r]);
}
export function assembleJunctions(geometry,index,K,useSparse,addSparse){
 const nodes=geometry.nodes??[],seen=new Set(),out=[],warnings=[];
 for(const j of geometry.junctions??[]){
  if(!j.id||seen.has(j.id))throw Error('Unique junction ID required.');seen.add(j.id);
  const ia=index.get(j.startNodeId),ib=index.get(j.endNodeId);
  if(ia==null||ib==null||ia===ib)throw Error('Invalid junction nodes '+j.id);
  if(Math.hypot(...xyz(nodes[ia]).map((v,k)=>v-xyz(nodes[ib])[k]))>1e-6)throw Error('Junction nodes must share a physical station '+j.id);
  const local=validateJunctionStiffness(j.stiffness);
  if(!vec(j.axis,3))throw Error('Explicit local axis required for '+j.id);
  const {R}=axesTransform3d(j.axis,j.planeNormal);
  const B=Array.from({length:6},(_,i)=>Array.from({length:12},(_,k)=>{const a=k%6;return Math.floor(i/3)===Math.floor(a/3)?(k<6?-1:1)*R[i%3][a%3]:0;}));
  const kg=matMul(matMul(transpose(B),local),B),ix=[...Array.from({length:6},(_,i)=>6*ia+i),...Array.from({length:6},(_,i)=>6*ib+i)];
  for(let i=0;i<12;i++)for(let k=0;k<12;k++)if(useSparse)addSparse(K,ix[i],ix[k],kg[i][k]);else K[ix[i]][ix[k]]+=kg[i][k];
  if(!j.source)warnings.push(j.id+': supplied junction stiffness has no source reference.');
  for(const h of j.hotspots??[])if(!h.id||!vec(h.stressCoefficients,6))throw Error('Invalid junction hotspot coefficients '+j.id);
  out.push({j,ix,B,local});
 }
 return {elements:out,warnings};
}
export function recoverJunctionState(j,relativeLocalDof,local=validateJunctionStiffness(j.stiffness)){
 const deformation=relativeLocalDof,wrench=mv(local,deformation),hotspots=(j.hotspots??[]).map(h=>{if(!h.id||!vec(h.stressCoefficients,6))throw Error('Invalid junction hotspot coefficients '+j.id);return {id:h.id,signedStressMPa:dot(h.stressCoefficients,wrench),source:h.source??j.source??null};});
 return {id:j.id,source:j.source??null,startNodeId:j.startNodeId,endNodeId:j.endNodeId,relativeLocalDof:deformation,localWrench:wrench,energyNmm:dot(deformation,wrench)/2,hotspots,peakAbsoluteHotspotMPa:hotspots.length?Math.max(...hotspots.map(h=>Math.abs(h.signedStressMPa))):null,basis:'SUPPLIED_LINEAR_6DOF_JUNCTION_AND_HOTSPOT_INFLUENCE'};
}
export function recoverJunctions(elements,u){
 return Object.fromEntries(elements.map(({j,ix,B,local})=>{
  return [j.id,recoverJunctionState(j,mv(B,ix.map(i=>u[i])),local)];
 }));
}
