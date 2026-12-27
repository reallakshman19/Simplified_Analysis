// New host-side explicit fixture derived from the PTS coupled-friction test
// topology (fixed anchor, four rests, guided second node). Physical inputs are
// explicit; these are synthetic test values, not material/source assumptions.
export function historyFixture({strain=0.00018,stiffness=100,guide=true,size=4}={}){
 const nodes=[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'}],contacts=[];
 for(let i=1;i<=size;i++){
  const id='N'+i;
  nodes.push({id,x:i*1500,y:i>2?800:0,z:0,restraint:'FREE',...(guide&&i===2?{meta:{sketcherSupport:{restraint:{y:true}}}}:{})});
  contacts.push({id:id+':rest',nodeId:id,axis:'z',sign:1,gapMm:0,frictionCoefficient:.3,...(stiffness===null?{}:{tangentialStiffnessNPerMm:stiffness})});
 }
 const segments=nodes.slice(1).map((n,i)=>({id:'S'+i,startNodeId:nodes[i].id,endNodeId:n.id,type:'PIPE',diameter:219.1,thickness:8.18,material:'Carbon Steel',meta:{modulusMPa:200000,poisson:.3,densityKgM3:7850,fluidDensityKgM3:1000,insulationMm:0,thermalStrain:strain,explicitModulusOverride:true,explicitStrainOverride:true}}));
 const geometry={unit:'mm',nodes,segments};
 const settings={accelerationMmS2:[0,0,-9806.65],pressureMPa:1.5,pressure:{internalMPa:1.5,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'},contacts,includeMovements:false,linearSolver:'auto',thermalEnabled:true};
 return {scope:{kind:'REFERENCE_FIXTURE',id:'SM04-4REST'},geometry,baseSettings:structuredClone(settings),
   cold:{id:'SUS',category:'SUSTAINED',settingsBasis:'RESOLVED',settings:{...structuredClone(settings),thermalEnabled:false}},
   hot:{id:'OPE',category:'OPERATING',settingsBasis:'RESOLVED',settings:structuredClone(settings)}};
}
export const historyControls=(overrides={})=>({operatingIncrements:null,rampSustained:true,warmStart:true,maxIterations:80,forceToleranceN:1e-6,gapToleranceMm:1e-7,thermalSubsteps:1,refine:false,reverseThermalFactor:null,sustainedFriction:true,...overrides});
