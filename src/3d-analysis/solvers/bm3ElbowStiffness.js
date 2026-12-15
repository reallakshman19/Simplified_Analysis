import {validBm3BendFactor} from '../model/bm3ReviewSettings.js';

// A manual K supersedes the pressure-derived choice on this bend only.
// Use the recorded flexural rigidity as the reference; do not alter EA/GJ.
export function bm3ExplicitBendK(bend,k){
 if(!validBm3BendFactor(k))throw Error('Enter an explicit bend K of at least 1.');
 const b=bend.rigidity, ratio=bend.k/k;
 const EIy_Nmm2=b?.EIy_Nmm2*ratio,EIz_Nmm2=b?.EIz_Nmm2*ratio;
 if(![bend.k,EIy_Nmm2,EIz_Nmm2].every(v=>Number.isFinite(v)&&v>0))
  throw Error('Source bending rigidity is unavailable for '+bend.owner+'.');
 return {bend:{...bend,k,rigidity:{...b,EIy_Nmm2,EIz_Nmm2}},
  receipt:{source:'Explicit bend K',requestedK:k,recordedK:bend.k}};
}

// Rebase the recorded Appendix D flexibility using explicit source and case inputs.
export function bm3ElbowStiffness({project,settings,bend,member,meta}){
 if(!settings||settings.pressure==='RECORDED')return {bend};
 const pressure=settings.pressure;
 const modulus=pressure==='OFF'?'EC':settings.modulus;
 const unavailable=(reasonCode,reason)=>({bend,receipt:{pressureBasis:pressure,modulusBasis:modulus,retained:true,reasonCode,reason}});
 if(!['PMAX','OFF','HYDRO'].includes(pressure)&&!/^P[1-9]$/u.test(pressure??''))return unavailable('INVALID_PRESSURE','Unrecognized pressure selection.');
 if(modulus!=='EC'&&!/^EH[1-9]$/u.test(modulus??''))return unavailable('INVALID_MODULUS','Unrecognized modulus selection.');
 if(project.edition!=='B31_3_2018_APPENDIX_D')return unavailable('UNSUPPORTED_EDITION','Case-specific stiffness is not supported for this code edition.');
 if(bend.declaredK!=null)return unavailable('SOURCE_K_OVERRIDE','An explicit source K override is already in use.');
 if(bend.flangedEnds?.count==null)return unavailable('MISSING_FLANGE_CLASSIFICATION','The imported bend does not record its flange-end classification.');
 if(bend.flangedEnds.count!==0)return unavailable('FLANGED_BEND','Case-specific stiffness recalculation is not supported for flanged bends.');
 const valid=v=>Number.isFinite(v)&&v>=0;
 const slots=bend.elbowPressureInputs?.slotsMPa;
 const {pressureMPa:p0,modulusMPa:E0}=bend.recordedElbowStiffness??{};
 const available=(slots??[]).slice(0,9).flatMap((p,i)=>valid(p)?[[p,i+1]]:[]);
 let entry=pressure==='PMAX'?available.reduce((max,j)=>!max||j[0]>max[0]?j:max,null)
  :pressure==='OFF'?[0,null]:pressure==='HYDRO'?[bend.elbowPressureInputs?.hydroMPa,null]
  :[slots?.[Number(pressure.slice(1))-1],Number(pressure.slice(1))];
 if(pressure==='PMAX'&&slots?.length!==9)return unavailable('INCOMPLETE_PRESSURE_SLOTS','PMax requires all nine source pressure slots to be inspected.');
 const E=modulus==='EC'?member.E_MPa:bend.elbowHotModuliMPa?.[Number(modulus.slice(2))-1];
 const t=meta.pipe?.wall_mm,od=meta.pipe?.od_mm,R=meta.elbow?.radius_mm;
 if(!entry||!valid(entry[0]))return unavailable('PRESSURE_NOT_AVAILABLE','Selected pressure is unavailable in the original source.');
 if(!valid(p0))return unavailable('MISSING_RECORDED_BASIS','Recorded stiffness pressure is unavailable.');
 if(![E,E0,t,od,R,bend.k].every(Number.isFinite)||!(E>0&&E0>0&&t>0&&od>2*t&&R>od/2&&bend.k>1))return unavailable('MISSING_MODULUS_OR_GEOMETRY','Selected modulus or bend geometry is unavailable.');
 const r=(od-t)/2,C=6*(r/t)**(7/3)*(R/r)**(1/3);
 const p=entry[0], k=p===p0&&E===E0?bend.k:Math.max(1,bend.k*(1+C*p0/E0)/(1+C*p/E));
 const ratio=bend.k/k, b=bend.rigidity;
 if(![b?.EIy_Nmm2,b?.EIz_Nmm2,k].every(x=>Number.isFinite(x)&&x>0))return unavailable('MISSING_RIGIDITY','Bend rigidity is unavailable.');
 return {bend:{...bend,k,rigidity:{...b,EIy_Nmm2:b.EIy_Nmm2*ratio,EIz_Nmm2:b.EIz_Nmm2*ratio}},
  receipt:{pressureBasis:pressure,slot:entry[1],pressureMPa:p,modulusBasis:modulus,modulusMPa:E,source:'Explicit load-case setting'}};
}

