import {runPcdSolver} from '../../core/pcd/pcdApi.js';
import {compareSignedRows} from './projectResults.js';
import {unrotate} from './adapter.js';

/** Execute the existing repository's kernel on the exact same supported cold physical input.
 * This is a differential, not an equivalence guarantee; no automatic fallback.
 */
export function compareLegacyCold(prepared,projected){
 const {spec,mapping,priorInput}=prepared;
 if(priorInput?.laws?.length)return {status:'HOLD',message:'This baseline legacy kernel does not represent the reviewed bilinear laws; the Rust result is kept separately.'};
 let geometry,baseSettings,outputAxis;
 if(priorInput){geometry=priorInput.geometry;baseSettings=priorInput.baseSettings??priorInput.settings;outputAxis='ORIGINAL';}
 else {
  if(spec.rigidBodies.length||spec.elements.some(e=>e.sourceChord||e.physicalTaper))return {status:'HOLD',message:'Legacy differential for rigid/chord/taper mapping not yet qualified. No substitute comparison.'};
  const restraints=spec.nodesM.map(()=>({})),contacts=[],nodeOverrides={};
  for(const [i,s] of spec.supports.entries()){
   const id=mapping.nodeIds[s.nodeIndex];
   if(s.kind==='anchor')for(const k of ['x','y','z','rx','ry','rz'])restraints[s.nodeIndex][k]=true;
   else if(s.kind==='fixed_dof')restraints[s.nodeIndex][['x','y','z','rx','ry','rz'][s.dof]]=true;
   else if(s.kind==='normal_constraint')contacts.push({id:mapping.supportIds[i],nodeId:id,normal:s.direction,gapMm:s.gapM*1000,frictionCoefficient:s.frictionMu,bilateral:s.bilateral});
   else if(s.kind==='spring_hanger'){
    if(s.coldLoadN!==0)return {status:'HOLD',message:'Legacy external H versus spring reaction ownership needs an explicit comparison receipt.'};
    nodeOverrides[id]={springs:{y:s.springRateNm/1000}};
   }else return {status:'HOLD',message:'Unsupported differential support law.'};
  }
  geometry={unit:'mm',nodes:spec.nodesM.map((p,i)=>({id:mapping.nodeIds[i],x:p[0]*1000,y:p[1]*1000,z:p[2]*1000,restraint:Object.keys(restraints[i]).length===6?'ANCHOR':'FREE',meta:{sketcherSupport:{restraint:restraints[i]}}})),segments:spec.elements.map(e=>{
    const m=spec.mechanicalReferenceMaterialByElement[e.id],d=e.outerDiameterMm;
    // Compare the exact candidate's mass by using metal/fluid and explicit distributed total mass.
    const area=Math.PI/4*(d*d-(d-2*e.wallThicknessMm)**2)/1e6,fluidArea=Math.PI/4*(d-2*e.wallThicknessMm)**2/1e6,L=Math.hypot(...spec.nodesM[e.startNode].map((x,i)=>x-spec.nodesM[e.endNode][i]));
    const mass=L*(m.metalDensityKgM3*area+e.fluidDensityKgM3*fluidArea+(e.insulationMassKgM??0));
    return {id:e.id,startNodeId:mapping.nodeIds[e.startNode],endNodeId:mapping.nodeIds[e.endNode],type:'PIPE',diameter:d,thickness:e.wallThicknessMm,material:'Carbon Steel',meta:{pipe:{od_mm:d,wall_mm:e.wallThicknessMm},massKg:mass,fluidDensityKgM3:0,insulationMm:0,explicitModulusOverride:true,modulusMPa:m.youngsModulusPa/1e6,poisson:m.poissonsRatio,densityKgM3:m.metalDensityKgM3}};
  })};
  baseSettings={linearSolver:'sparse',thermalEnabled:false,pressureMPa:0,accelerationMmS2:[0,-9806.65,0],contacts,nodeOverrides,arcFormulation:'chord'};
  outputAxis='Y';
 }
 const wrenchOk=w=>[['forceResidualN','forceScaleN',1e-4],['momentResidualNmm','momentScaleNmm',1e-2]].every(([risk,scale,abs])=>w?.[risk]?.length===3&&w?.[scale]?.length===3&&w[risk].every((x,i)=>Number.isFinite(x)&&Number.isFinite(w[scale][i])&&w[scale][i]>=0&&Math.abs(x)<=Math.max(abs,1e-6*w[scale][i])));
 const fractions=spec.referenceCase.loadFractions??projected.contactHistory.filter(h=>h.accepted).map(h=>h.fraction);
 const steps=fractions.map((f,i)=>({id:'COLD-'+(i+1),category:'SUSTAINED',settings:{caseMechanicalFactor:f,caseThermalFactor:0}}));
 let run;try{run=runPcdSolver('contact-history',{geometry,baseSettings,steps});}catch(e){return {status:'HOLD',message:'Existing solver failed: '+e.message};}
 const records=run.results?.steps??[],last=records.at(-1),r=last?.frame?.results;
 if(records.length!==steps.length||run.status!=='CALCULATED'||last?.status!=='CALCULATED'||r?.contactConverged!==true||r.caseMechanicalFactor!==1||!wrenchOk(r.equilibriumWrench)||!Number.isFinite(r.freeResidualMax)||Math.abs(r.freeResidualMax)>Math.max(.01,1e-6*prepared.massKg*9.80665))return {status:'HOLD',message:'Existing solver did not produce a complete converged, equilibrated reference; Rust result is not a fallback.',existingStatus:run.status,completedSteps:records.length,requestedSteps:steps.length,warnings:[...(run.warnings??[]),...(last?.warnings??[]),...(last?.frame?.warnings??[])].slice(-15)};
 const rot=v=>outputAxis==='ORIGINAL'?v:unrotate(v,mapping.axis);
 const nodes=Object.fromEntries(Object.entries(r.nodeResults??{}).map(([id,row])=>[id,{displacement_mm:rot(row.displacement.slice(0,3)),reaction_N:rot(row.reaction.slice(0,3)),moment_Nm:rot(row.reaction.slice(3)).map(v=>v/1000)}]));
 if(!Number.isFinite(r.totalMassKg)||Math.abs(r.totalMassKg-prepared.massKg)>1e-7*Math.max(1,prepared.massKg))return {status:'HOLD',message:'Existing solver resolved a different mass basis; a same-input differential cannot be asserted.',existingMassKg:r.totalMassKg,referenceMassKg:prepared.massKg};
 const stresses={};for(const [id,row] of Object.entries(r.elementResults??{})){
   const parent=row.sourceMemberId??id,stress=row.nominalMaxEquivalentStressMPa;
   if(Number.isFinite(stress))stresses[parent]=Math.max(stresses[parent]??0,stress);
 }
 return {...compareSignedRows(projected,nodes,stresses),existingStatus:run.status,existingMassKg:r.totalMassKg,completedSteps:records.length,requestedSteps:steps.length,equilibrium:r.equilibriumWrench};
}
