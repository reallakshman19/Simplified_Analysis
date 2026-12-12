import {validateRevolvedProfile} from './authoredRevolvedProfile.js';
// Pappus/Green: volume = 2*pi * first radial area moment. The closed
// material section includes its own voids via the inner contour.
export function revolvedMaterialVolume(profile){
 if(!validateRevolvedProfile(profile))return null;
 let radialMoment=0;const q=profile.points;
 for(let i=0;i<q.length-1;i++){const [r,z]=q[i],[R,Z]=q[i+1];radialMoment+=(r+R)*(r*Z-R*z)/6;}
 const volume=Math.abs(2*Math.PI*radialMoment);
 return Number.isFinite(volume)&&volume>0?volume:null;
}
export function measuredBodyMass(profile,densityKgM3){
 const volumeMm3=revolvedMaterialVolume(profile);
 if(volumeMm3===null||!Number.isFinite(densityKgM3)||densityKgM3<=0)return null;
 return {volumeMm3,densityKgM3,massKg:volumeMm3*1e-9*densityKgM3,basis:'MEASURED_AXISYMMETRIC_MATERIAL_SECTION',source:profile.source};
}
