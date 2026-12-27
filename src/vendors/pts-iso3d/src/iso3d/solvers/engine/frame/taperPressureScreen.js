import {integrate01} from './taperedMember.js';
const finite=Number.isFinite;
// Local circular-cylinder approximation integrated along the physical taper.
// The shell cone, junction stresses and pressure thrust ownership are not inferred.
export function taperPressureScreen(seg,sec,E,nu,settings,cylinder){
 const p={...settings.pressure,...seg.meta?.pressure,...settings.pressureOverrides?.[seg.meta?.sourceMemberId??seg.id],...settings.pressureOverrides?.[seg.id],...settings.casePressure};
 const mode=p.axialBasis??'UNSPECIFIED',pi=p.internalMPa,po=p.externalMPa??0;
 if(![pi,po].every(v=>finite(v)&&v>=0))throw Error('Valid internal/external pressure required for tapered member');
 if(!['UNSPECIFIED','MEMBRANE_ONLY','CLOSED_END_EXTENSION','OPEN_END','AXIAL_INCLUDED_IN_FRAME'].includes(mode))throw Error('Unknown pressure axial basis on '+seg.id);
 const extend=['CLOSED_END_EXTENSION','OPEN_END','AXIAL_INCLUDED_IN_FRAME'].includes(mode);
 if(extend&&(!(E>0)||!finite(nu)||nu<=-1||nu>=.5))throw Error('Positive modulus and valid Poisson ratio required for taper pressure extension.');
 const {start:a,end:b}=sec.taper,at=t=>cylinder({odMm:a.od+(b.od-a.od)*t,wallMm:a.effectiveWall+(b.effectiveWall-a.effectiveWall)*t,internalMPa:pi,externalMPa:po});
 const mean=integrate01(t=>at(t).closedEndAxialMPa),strain=extend?((mode==='CLOSED_END_EXTENSION'?1:0)-2*nu)*mean/E:0;
 const warnings=['Local-cylinder tapered pressure extension screen; conical shell stresses and junction loads not established.'];
 if(mode==='AXIAL_INCLUDED_IN_FRAME')warnings.push('Explicit frame pressure thrusts supply axial force; only transverse Poisson strain imposed.');
 if(po>pi)warnings.push('External-pressure collapse not evaluated.');
 if(mode==='UNSPECIFIED'||mode==='MEMBRANE_ONLY')warnings.push('Pressure extension not requested.');
 return {...p,internalMPa:pi,externalMPa:po,axialBasis:mode,stress:at(0),axialMembraneMPa:null,extensionStrain:strain,taperBasis:'LOCAL_CYLINDER_TAPER_SCREEN',meanClosedEndAxialMPa:mean,warnings};
}
