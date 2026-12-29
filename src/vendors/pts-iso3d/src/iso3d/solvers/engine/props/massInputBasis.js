// Explicit source/assumption tracking; unknown mass contributions are not known zero.
const present=v=>v!==undefined&&v!==null&&v!=='';
function pick(entries){for(const [basis,value] of entries)if(present(value))return {value,basis};return {value:null,basis:'UNKNOWN'};}
export function resolveMassInputs(meta={},settings={}){
 const density=pick([['MEMBER',meta.densityKgM3],['PROJECT',settings.densityKgM3]]);
 const fluid=pick([['CASE',settings.fluidDensityOverrideKgM3],['MEMBER',meta.fluidDensityKgM3],['PROJECT',settings.fluidDensityKgM3]]);
 const thickness=pick([['MEMBER',meta.insulationMm],['PROJECT',settings.insulationMm]]);
 const insulation=pick([['MEMBER',meta.insulationDensityKgM3],['PROJECT',settings.insulationDensityKgM3]]);
 if(fluid.basis==='MEMBER'&&meta.auxiliarySource?.fluid){fluid.basis='DECLARED_AUXILIARY_SOURCE';fluid.source=meta.auxiliarySource.fluid;}if(thickness.basis==='MEMBER'&&meta.auxiliarySource?.insulation){thickness.source=meta.auxiliarySource.insulation;}if(insulation.basis==='MEMBER'&&meta.auxiliarySource?.insulation){insulation.basis='DECLARED_AUXILIARY_SOURCE';insulation.source=meta.auxiliarySource.insulation;}
 return {density,fluid,thickness,insulation};
}
export function massInputIssues(inputs,{explicitDry=false,explicitFluid=false,explicitInsulation=false}={}){
 const issues=[];
 if(!explicitDry&&inputs.density.value===null)issues.push('DRY_DENSITY_UNKNOWN');
 if(!explicitFluid&&inputs.fluid.value===null)issues.push('FLUID_DENSITY_UNKNOWN');
 if(!explicitInsulation&&inputs.thickness.value===null)issues.push('INSULATION_THICKNESS_UNKNOWN');
 if(!explicitInsulation&&inputs.thickness.value>0&&inputs.insulation.value===null)issues.push('INSULATION_DENSITY_UNKNOWN');
 return issues;
}

// Opt in with an explicit bare component envelope OD. A pipe bore
// alone cannot establish the outside of a valve or other rigid body.
export function rigidInsulationKg(meta,inputs,lengthMm){
 const t=inputs.thickness.value,rho=inputs.insulation.value,D=meta.insulationOdMm;
 if(t===0)return 0;
 if(D==null||t==null||rho==null)return null;
 if(![t,rho,D,lengthMm].every(Number.isFinite)||D<=0||t<0||rho<0||lengthMm<0)
  throw Error('Invalid rigid insulation geometry or density');
 return Math.PI*t*(D+t)*lengthMm*rho*1e-9;
}

// One fluid-ownership rule for actual rigid components in both kernels.
// A case density change requires volume; a previously supplied mass is not
// automatically valid for a different fluid. Generated arms already own the
// case-resolved mass allocated by the physical member mesher.
export function resolveRigidFluidMass(meta={},inputs,settings={}){
 const density=inputs.fluid.value,volume=meta.fluidVolumeMm3,explicit=meta.fluidMassKg;
 for(const [k,v] of [['fluid density',density],['fluid volume',volume],['fluid mass',explicit]])if(present(v)&&(!Number.isFinite(v)||v<0))throw Error('Invalid rigid '+k);
 if(meta.generatedRigidArm&&present(explicit))return {kg:explicit,basis:'CASE_RESOLVED_ARM'};
 if(density===0&&inputs.fluid.basis==='CASE')return {kg:0,basis:'CASE_EMPTY'};
 if(present(volume)&&density!==null)return {kg:volume*1e-9*density,basis:'VOLUME_TIMES_'+inputs.fluid.basis};
 if(inputs.fluid.basis==='CASE')return {kg:null,basis:'CASE_VOLUME_UNAVAILABLE'};
 if(present(explicit))return {kg:explicit,basis:'EXPLICIT_MASS'};
 if(density===0||volume===0)return {kg:0,basis:'KNOWN_ZERO'};
 return {kg:null,basis:'UNAVAILABLE'};
}
