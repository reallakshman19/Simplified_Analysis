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
