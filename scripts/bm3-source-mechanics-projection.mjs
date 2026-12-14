import assert from 'node:assert/strict';
const vector=(x,k=1)=>[x[0]*k,-x[2]*k,x[1]*k];
const id=x=>x.replace(/^ACCDB\./u,'');
const xyz=(p,k=1)=>vector([p.x,p.y,p.z],k);

/** Only effective inputs are exported. Neither a solve nor CAESAR output tables are used. */
export async function compileBm3MechanicalInputs(load,pre){
 const base='core/linear-piping-analysis-consumer/';
 const [
  {compileInputXmlProductionBendComponents},{compileInputXmlProductionBranchModifiers},
  {inputXmlStiffnessFrameElementProfile},{productionCapabilityProfileForHash},
 ]=await Promise.all([
  load(base+'inputxml-production-bend-components.js'),load(base+'inputxml-production-branch-modifiers.js'),
  load(base+'inputxml-linear-stiffness-profile.js'),load(base+'production-capability-profile.js'),
 ]);
 const {sourcePreparation,structuralPreparation,stiffnessPreflight}=pre.preparation;
 const {normalizedGeometry,segmentBindings,materialResolutions}=sourcePreparation;
 const mat=new Map(materialResolutions.map(m=>[m.semanticHash,m.materialState]));
 const bindings=new Map(segmentBindings.map(s=>[s.segmentId,s]));
 const nodes=new Map(normalizedGeometry.nodes.map(n=>[n.id,xyz(n,1000)]));
 const members=normalizedGeometry.segments.map(s=>{
  const m=mat.get(bindings.get(s.id)?.materialResolutionSemanticHash);
  assert.ok(m?.elasticModulus>0&&m?.shearModulus>0&&Number.isFinite(m?.poissonRatio),'Missing section material on '+s.id);
  const a=s.meta.analysis;
  return { id:id(s.id),from:'N:'+s.startNodeId,to:'N:'+s.endNodeId,startMm:nodes.get(s.startNodeId),endMm:nodes.get(s.endNodeId),
   materialNumber:String(s.meta.materialNumber),E_MPa:m.elasticModulus/1e6,G_MPa:m.shearModulus/1e6,poisson:m.poissonRatio,
   temperaturesK:[a.operatingTemperature,a.operatingTemperature2,a.operatingTemperature3].map(v=>v??null),
   pressuresMPa:[a.pressure,a.pressure2].map(v=>Number.isFinite(v)?v/1e6:null)};
 });
 const capability=productionCapabilityProfileForHash(stiffnessPreflight.productionCapabilityProfileHash);
 const segmentByBendOwner=new Map(normalizedGeometry.segments.map(s=>[id(s.id).replace(/^E(?=\d+$)/u,"BEND-"),s]));
 const bend=compileInputXmlProductionBendComponents({sourcePreparation,structuralPreparation,
  frameElementProfile:inputXmlStiffnessFrameElementProfile(),
  capabilityProfile:capability,
  factorAuthority:stiffnessPreflight.bendFactorAuthority});
 const bends=bend.pipingComponents.map(c=>{
  const element=c.elements[0],m=element.frameElement.material,p=element.frameElement.section;
  const k=element.stiffnessCorrection.factor;
  assert.ok(k>0&&element.frameElement.shearCorrection?.y.value>0,'Missing bend stiffness evidence '+c.componentId);
  const ordinal=c.componentId.match(/\.E(\d+)\.BEND$/u)?.[1];
  assert.ok(ordinal,'Unknown bend identity '+c.componentId);
  const owner='BEND-'+ordinal, segment=segmentByBendOwner.get(owner);
  assert.ok(segment,'Missing recorded stiffness source for '+owner);
  const recordedPressureMPa=capability.pressureStiffening===true?(segment.meta.analysis.pressure??0)/1e6:0;
  return {owner,k,chordCount:c.elements.length,recordedElbowStiffness:{pressureMPa:recordedPressureMPa,modulusMPa:m.elasticModulus/1e6},
   rigidity:{EA_N:m.elasticModulus*p.area,GJ_Nmm2:m.shearModulus*p.polarMoment*1e6,
    EIy_Nmm2:m.elasticModulus*p.secondMomentY*1e6/k,EIz_Nmm2:m.elasticModulus*p.secondMomentZ*1e6/k,
    GAy_N:m.shearModulus*p.area*element.frameElement.shearCorrection.y.value,
    GAz_N:m.shearModulus*p.area*element.frameElement.shearCorrection.z.value}};
 });
 let tees=[];
 if(stiffnessPreflight.branchFactorAuthority){
  const mods=[...compileInputXmlProductionBranchModifiers({sourcePreparation,structuralPreparation,
    factorAuthority:stiffnessPreflight.branchFactorAuthority}).modifierByElementId.values()];
  tees=mods.filter(m=>m.role==='BRANCH').map(m=>{
   const springs=m.rotationalSprings;
   assert.ok(springs.every(s=>['RX','RY','RZ'].includes(s.dof)&&s.end===m.junctionEnd&&s.stiffness>0)
     &&new Set(springs.map(s=>s.dof)).size===springs.length,'Unsupported source tee spring '+m.sourceSegmentId);
   return {nodeId:'N:'+m.junctionNodeId,branchId:id(m.sourceSegmentId),end:m.junctionEnd==='I'?'START':'END',
    offsetMm:vector(m.rigidOffset,1000),referenceY:vector(m.referenceVector),spring_NmmPerRad:null,rotationalSprings_NmmPerRad:Object.fromEntries(springs.map(s=>[s.dof,s.stiffness*1000])),
    runIds:mods.filter(n=>n.role==='RUN'&&n.junctionNodeId===m.junctionNodeId).map(n=>id(n.sourceSegmentId)),
    source:m.factorSourceIdentity.ruleId+' / '+m.factorResultSemanticHash};
  });
 }
 const conditionedNodes=new Map(structuralPreparation.conditionedTopology.geometry.nodes.map(n=>[String(n.id),xyz(n,1000)]));
 const boundaries=structuralPreparation.constraintBindings.flatMap(row=>{
  const pos=conditionedNodes.get(String(row.targetNodeId));
  return row.sourceNodeId!=null&&pos?[{sourceNode:String(row.sourceNodeId),targetNode:String(row.targetNodeId),positionMm:pos}]:[];
 });
 return {schema:'sa-bm3-mechanical-inputs/v1',members,bends,tees,boundaries};
}
