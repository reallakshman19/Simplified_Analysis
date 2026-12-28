import {matrixRowDD,ddValue} from './ddFactor.js';
import {rigidInsulationKg,resolveMassInputs,massInputIssues,resolveRigidFluidMass} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/props/massInputBasis.js';
import {requiresGeneralContact,solveGeneralContact} from './generalContact.js';
import { addSparse,sparseMatrix,sparseMultiply } from './sparseLdl.js';
import { cross,dot,matrix,mv } from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/stiffness3d.js';
import { solveSpatialContact } from './spatialContact.js';
import {centerDefinition} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/physicalMemberMesh.js';
const xyz=n=>[n.x,n.y,n.z],sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i]);
const finite=Number.isFinite;
export const isRigid=s=>String(s.type??'').toUpperCase()==='RIGID'||s.meta?.rigid===true;
export function rigidWeight(s,a,b,g,settings){
 const meta=s.meta??{},warnings=[];
 const inputBasis=resolveMassInputs(meta,settings),mass=meta.massKg??(Number.isFinite(meta.massKgPerM)?meta.massKgPerM*Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/1000:null),fluidDensity=inputBasis.fluid.value??0;
 const arm=meta.computedArmMass,ins=arm?.insKg??rigidInsulationKg(meta,inputBasis,Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z))??0;
 const fluidState=resolveRigidFluidMass(meta,inputBasis,settings),fluid=fluidState.kg??0;
 if(mass==null)warnings.push(s.id+': rigid body mass unavailable; weight omitted.');
 if(fluidState.kg===null)warnings.push(s.id+': rigid body fluid mass unavailable ('+fluidState.basis+'); fluid weight omitted.');
 const suppliedCenter=centerDefinition(s,sub(xyz(b),xyz(a)),settings),fraction=suppliedCenter?.fraction??settings.rigidMassCenterFraction??.5,offset=suppliedCenter?.offset??[0,0,0];
 if(!suppliedCenter)warnings.push(s.id+': COG assumed on centreline at configurable fraction '+fraction+'.');
 if(!finite(fraction)||fraction<0||fraction>1||!Array.isArray(offset)||offset.length!==3||!offset.every(finite)||![fluid,mass??0].every(v=>finite(v)&&v>=0))throw Error('Invalid rigid mass/COG on '+s.id);
 const total=(mass??0)+fluid+ins,center=xyz(a).map((v,i)=>v+(xyz(b)[i]-v)*fraction+offset[i]),force=g.map(v=>v*total/1000),moment=cross(sub(center,xyz(b)),force);
 const inputIssues=arm?.inputIssues??massInputIssues(inputBasis,{explicitDry:true,explicitFluid:meta.fluidVolumeMm3===0||meta.fluidMassKg!=null&&meta.fluidVolumeMm3==null,explicitInsulation:false});
 if(!arm&&inputBasis.thickness.value>0&&meta.insulationOdMm==null)inputIssues.push('INSULATION_OD_UNKNOWN');
 if(fluidState.kg===null&&!inputIssues.includes('FLUID_VOLUME_UNKNOWN'))inputIssues.push('FLUID_VOLUME_UNKNOWN');
 return {inputBasis,inputIssues,fluidBasis:fluidState.basis,totalKg:total,steelKg:mass,fluidKg:fluid,insKg:ins,generatedRigidArm:meta.generatedRigidArm===true,centerMm:center,force,moment,basis:meta.massBasis??'UNAVAILABLE',source:meta.massSource??null,sourceRow:meta.massSourceRow??null,weightKey:meta.massWeightKey??null,catalogRowId:meta.catalogRowId??null,warnings};
}
// Standalone kinematic connectors carry no added physical mass. Keep actual
// member rigid arms; reject only the offending optional duplicate/cycle.
export function appendExplicitRigidLinks(existing,nodes,definitions=[]){
 const links=[...existing],warnings=[],nodeIds=new Set(nodes.map(n=>n.id)),parents=new Map(existing.map(s=>[s.endNodeId,s.startNodeId])),ids=new Set(existing.map(s=>s.id));
 if(!Array.isArray(definitions))return {links,warnings:['Invalid rigid link list; physical members retained.']};
 for(const d of definitions){
  if(d?.enabled===false)continue;
  const a=d?.masterNodeId,b=d?.slaveNodeId,id=d?.id??('rigid:'+a+':'+b);
  let reason;
  if(!nodeIds.has(a)||!nodeIds.has(b)||a===b)reason='missing or identical endpoints';
  else if(ids.has(id)||parents.has(b))reason='duplicate ID or dependent-node owner';
  else {const visited=new Set([b]);let p=a;while(p!=null){if(visited.has(p)){reason='cyclic dependency';break;}visited.add(p);p=parents.get(p);}}
  if(reason){warnings.push(id+': optional rigid link omitted ('+reason+'); remaining model retained.');continue;}
  parents.set(b,a);ids.add(id);links.push({id,startNodeId:a,endNodeId:b,meta:{explicitKinematicLink:true}});
 }
 return {links,warnings};
}
export function solveRigidReduced({K,rhs,fixed,spring,nodes,settings,useSparse,rigids,mechanical,factorSession}){
 if(!rigids.length)return (requiresGeneralContact(nodes,settings)?solveGeneralContact:solveSpatialContact)({K,rhs,fixed,spring,nodes,settings,useSparse,mechanical,factorSession});
 const idx=new Map(nodes.map((n,i)=>[n.id,i])),parents=new Map(),children=new Map();
 for(const s of rigids){const a=idx.get(s.startNodeId),b=idx.get(s.endNodeId);if(a===b||parents.has(b))throw Error('Rigid links must form a directed acyclic tree with one parent per dependent node.');parents.set(b,a);if(!children.has(a))children.set(a,[]);children.get(a).push(b);}
 const rootOf=i=>{const visited=new Set();while(parents.has(i)){if(visited.has(i))throw Error('Cyclic rigid link ownership.');visited.add(i);i=parents.get(i);}return i;};
 const roots=nodes.map((_,i)=>i).filter(i=>!parents.has(i)),rootIndex=new Map(roots.map((i,k)=>[i,k]));
 const rowMap=nodes.flatMap((node,i)=>{
   const root=rootOf(i),k=rootIndex.get(root)*6,r=sub(xyz(node),xyz(nodes[root]));
   return [[[k,1],[k+4,r[2]],[k+5,-r[1]]],[[k+1,1],[k+3,-r[2]],[k+5,r[0]]],[[k+2,1],[k+3,r[1]],[k+4,-r[0]]],[[k+3,1]],[[k+4,1]],[[k+5,1]]].map(row=>row.filter(([,v])=>v!==0));
 });
 const nr=roots.length*6;
 const sol=solveGeneralContact({K,rhs,fixed,spring,nodes,settings,useSparse,mechanical,transform:rowMap,dimension:nr});
 const {u,reactions,fixed:fullFixed}=sol;
 const hm=sol.contact.history?.mechanicalFactor??1,ht=sol.contact.history?.thermalFactor??1,mech=mechanical??rhs;
 const ux=useSparse&&K.ddLow&&sol.uLo?u.map((v,j)=>[v,sol.uLo[j]]):null;const physical=ux?K.map((r,i)=>ddValue(matrixRowDD(K,i,ux))):useSparse?sparseMultiply(K,u):mv(K,u),unbalanced=rhs.map((v,i)=>hm*mech[i]+ht*(v-mech[i])-physical[i]+reactions[i]),rigidResults={};
 for(const s of rigids){
  const a=idx.get(s.startNodeId),b=idx.get(s.endNodeId),queue=[b];let force=[0,0,0],moment=[0,0,0];
  while(queue.length){const i=queue.pop(),f=unbalanced.slice(6*i,6*i+3),m=unbalanced.slice(6*i+3,6*i+6);force=add(force,f);moment=add(moment,add(m,cross(sub(xyz(nodes[i]),xyz(nodes[a])),f)));queue.push(...(children.get(i)??[]));}
  rigidResults[s.id]={startNodeId:s.startNodeId,endNodeId:s.endNodeId,startPointMm:xyz(nodes[a]),endPointMm:xyz(nodes[b]),forceAtRootN:force,momentAtRootNmm:moment,nominalMaxEquivalentStressMPa:null,basis:'RIGID_SUBTREE_RESULTANT_AT_START'};
 }
 return {...sol,u,reactions,fixed:fullFixed,free:sol.free,rigidResults,statistics:{...sol.statistics,physicalDof:rhs.length,reducedDof:nr}};
}
