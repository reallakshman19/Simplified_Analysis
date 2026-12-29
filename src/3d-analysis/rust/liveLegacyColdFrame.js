// Shared existing-frame translation of reviewed live straight cold input; used by the unchanged legacy comparison and separate authored cyclic diagnostic.
export function liveLegacyColdFrame({spec,mapping}){
  if(spec.rigidBodies.length||spec.elements.some(e=>e.sourceChord||e.physicalTaper))throw Error('Legacy differential for rigid/chord/taper mapping not yet qualified. No substitute comparison.');
  const restraints=spec.nodesM.map(()=>({})),contacts=[],nodeOverrides={};
  for(const [i,s] of spec.supports.entries()){
   const id=mapping.nodeIds[s.nodeIndex];
   if(s.kind==='anchor')for(const k of ['x','y','z','rx','ry','rz'])restraints[s.nodeIndex][k]=true;
   else if(s.kind==='fixed_dof')restraints[s.nodeIndex][['x','y','z','rx','ry','rz'][s.dof]]=true;
   else if(s.kind==='normal_constraint')contacts.push({id:mapping.supportIds[i],nodeId:id,normal:s.direction,gapMm:s.gapM*1000,frictionCoefficient:s.frictionMu,bilateral:s.bilateral});
   else if(s.kind==='spring_hanger'){
    if(s.coldLoadN!==0)throw Error('Legacy external H versus spring reaction ownership needs an explicit comparison receipt.');
    nodeOverrides[id]={springs:{y:s.springRateNm/1000}};
   }else throw Error('Unsupported differential support law.');
  }
  const geometry={unit:'mm',nodes:spec.nodesM.map((p,i)=>({id:mapping.nodeIds[i],x:p[0]*1000,y:p[1]*1000,z:p[2]*1000,restraint:Object.keys(restraints[i]).length===6?'ANCHOR':'FREE',meta:{sketcherSupport:{restraint:restraints[i]}}})),segments:spec.elements.map(e=>{
    const m=spec.mechanicalReferenceMaterialByElement[e.id],d=e.outerDiameterMm;
    // Compare the exact candidate's mass by using metal/fluid and explicit distributed total mass.
    const area=Math.PI/4*(d*d-(d-2*e.wallThicknessMm)**2)/1e6,fluidArea=Math.PI/4*(d-2*e.wallThicknessMm)**2/1e6,L=Math.hypot(...spec.nodesM[e.startNode].map((x,i)=>x-spec.nodesM[e.endNode][i]));
    const mass=L*(m.metalDensityKgM3*area+e.fluidDensityKgM3*fluidArea+(e.insulationMassKgM??0));
    return {id:e.id,startNodeId:mapping.nodeIds[e.startNode],endNodeId:mapping.nodeIds[e.endNode],type:'PIPE',diameter:d,thickness:e.wallThicknessMm,material:'Carbon Steel',meta:{pipe:{od_mm:d,wall_mm:e.wallThicknessMm},massKg:mass,fluidDensityKgM3:0,insulationMm:0,explicitModulusOverride:true,modulusMPa:m.youngsModulusPa/1e6,poisson:m.poissonsRatio,densityKgM3:m.metalDensityKgM3}};
  })};
  const baseSettings={linearSolver:'sparse',thermalEnabled:false,pressureMPa:0,accelerationMmS2:[0,-9806.65,0],contacts,nodeOverrides,arcFormulation:'chord'};
  return {geometry,baseSettings,outputAxis:'Y'};
}
export function availableCyclicNodes(prepared){
 if(prepared?.mapping?.origin!=='LIVE_MODEL'||prepared.spec.referenceCase.formula!=='W')throw Error('Independent cyclic gravity reference uses a reviewed live W-only model.');
 liveLegacyColdFrame(prepared); // Same explicit geometry/mass/capability contract as comparison.
 const retained=new Set(prepared.spec.supports.map(s=>s.nodeIndex));
 return prepared.mapping.nodeIds.filter((id,i)=>!retained.has(i));
}
