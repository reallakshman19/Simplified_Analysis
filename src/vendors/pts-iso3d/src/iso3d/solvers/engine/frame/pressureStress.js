import {taperPressureScreen} from './taperPressureScreen.js';
import {recoverMemberSections} from './memberRecovery.js';
import {straightPipePressureDesign} from '../props/pressureDesign.js';
import { circularSection } from '../props/sectionProps.js';
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const positive=v=>finite(v)&&v>0;
// Lamé solution, tensile positive. Internal/external pressures are gauge relative
// to the same datum. This is a circular-cylinder solution, not collapse analysis.
export function cylinderPressureStress({odMm,wallMm,internalMPa,externalMPa=0}={}){
  const s=circularSection({od:odMm,wall:wallMm});
  if(!s||![internalMPa,externalMPa].every(v=>finite(v)&&v>=0))return null;
  const a=s.id/2,b=s.od/2,pi=internalMPa,po=externalMPa;
  const A=(pi*a*a-po*b*b)/(b*b-a*a),B=(pi-po)*a*a*b*b/(b*b-a*a);
  const at=r=>({radiusMm:r,radialMPa:A-B/r**2,hoopMPa:A+B/r**2,closedEndAxialMPa:A});
  return {inner:at(a),outer:at(b),closedEndAxialMPa:A,closedEndForceN:A*s.area,metalAreaMm2:s.area,
    netPressureMPa:pi-po,basis:'LAME_CIRCULAR_CYLINDER'};
}
// Compatibility alias: one pressure-design equation implementation, not two.
export function pressureDesignThickness(input={}){
 const {weldEfficiency,weldReduction,y,...other}=input;
 const r=straightPipePressureDesign({...other,qualityFactor:weldEfficiency??other.qualityFactor,weldStrengthFactor:weldReduction??other.weldStrengthFactor,coefficientY:y??other.coefficientY});
 if(r.requiredNominalMm==null)return null;
 return {...r,pressureWallMm:r.pressureThicknessMm,ratio:r.utilization,status:r.status==='FAILED'?'EXCEEDS':r.status==='PASSED'?'WITHIN':'PARTIAL',basis:'STRAIGHT_PIPE_INTERNAL_PRESSURE_EQUATION'};
}
export function resolvePressureState(seg,sec,E,poisson,settings={}){
  const p={...settings.pressure,...seg.meta?.pressure,...settings.pressureOverrides?.[seg.meta?.sourceMemberId??seg.id],...settings.pressureOverrides?.[seg.id],...settings.casePressure};
  if(p.internalMPa==null&&p.externalMPa==null)return null;
  const mode=p.axialBasis??'UNSPECIFIED';
  if(!['UNSPECIFIED','MEMBRANE_ONLY','CLOSED_END_EXTENSION','AXIAL_INCLUDED_IN_FRAME','OPEN_END'].includes(mode))throw Error('Unknown pressure axial basis on '+seg.id);
  const pi=p.internalMPa??null,po=p.externalMPa??0;
  const stress=cylinderPressureStress({odMm:sec.nominalOD,wallMm:sec.effectiveWall,internalMPa:pi,externalMPa:po});
  if(!stress)throw Error('Invalid pressure or effective section on '+seg.id);
  const warnings=[];
  if(po>pi)warnings.push('External pressure exceeds internal; buckling/collapse not evaluated.');
  if(mode==='UNSPECIFIED'&&(pi!==0||po!==0))warnings.push('Longitudinal pressure basis unspecified; no membrane axial stress or pressure extension inferred.');
  if(mode==='MEMBRANE_ONLY'&&(pi!==0||po!==0))warnings.push('Pressure membrane stress only; pressure extension and pressure-induced moments not solved.');
  const solvesExtension=['CLOSED_END_EXTENSION','OPEN_END','AXIAL_INCLUDED_IN_FRAME'].includes(mode);
  if(solvesExtension&&(!(finite(E)&&E>0)||!finite(poisson)||poisson<=-1||poisson>=0.5))throw Error('Pressure extension requires positive elastic modulus and -1 < Poisson ratio < 0.5 on '+seg.id);
  // Lamé hoop + radial stress = 2A everywhere. Hooke's law gives
  // epsilon_z = (sigma_z - 2nu A)/E. In frame-owned axial mode the
  // external loads supply sigma_z; only the transverse term is imposed here.
  const extensionStrain=solvesExtension?((mode==='CLOSED_END_EXTENSION'?1:0)-2*poisson)*stress.closedEndAxialMPa/E:0;
  if(mode==='AXIAL_INCLUDED_IN_FRAME'&&(pi!==0||po!==0))warnings.push('Pressure axial force must be represented by the supplied frame loads; only the transverse Poisson strain is added automatically.');
  if(solvesExtension&&!['PIPE','ELBOW','BEND','ARC'].includes(seg.type))warnings.push('Cylinder pressure strain is a member approximation, not local fitting/joint deformation.');
  if(solvesExtension&&seg.meta?.rigidEndOffsetsMm?.some(v=>v>0))warnings.push('Pressure extension acts on elastic core only.');
  return {...p,internalMPa:pi,externalMPa:po,axialBasis:mode,stress,
    axialMembraneMPa:pi===0&&po===0?0:['MEMBRANE_ONLY','CLOSED_END_EXTENSION'].includes(mode)?stress.closedEndAxialMPa:mode==='UNSPECIFIED'?null:0,
    extensionStrain,warnings};
}
export function pressureAtLoadFactor(p,factor){
  if(!p)return null;
  const scale=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,k==='radiusMm'?v:v*factor]));
  return {...p,internalMPa:p.internalMPa*factor,externalMPa:p.externalMPa*factor,axialMembraneMPa:p.axialMembraneMPa===null?null:p.axialMembraneMPa*factor,extensionStrain:p.extensionStrain*factor,...(finite(p.meanClosedEndAxialMPa)?{meanClosedEndAxialMPa:p.meanClosedEndAxialMPa*factor}:{}),
    stress:{...p.stress,inner:scale(p.stress.inner),outer:scale(p.stress.outer),closedEndAxialMPa:p.stress.closedEndAxialMPa*factor,closedEndForceN:p.stress.closedEndForceN*factor,netPressureMPa:p.stress.netPressureMPa*factor}};
}
export function pressureCombinedStress(section,load,pressure){
  if(!pressure||pressure.axialMembraneMPa===null)return null;
  const a=section.A,z=section.Z,t=load.torsionNmm/(2*z),axial=load.axialN/a+pressure.axialMembraneMPa,bending=load.bendingResultantNmm/z;
  const vm=(x,h,r,s)=>Math.sqrt(((x-h)**2+(h-r)**2+(r-x)**2)/2+3*s*s);
  const fibers=[];
  for(const [surface,p] of [['INNER',pressure.stress.inner],['OUTER',pressure.stress.outer]])for(const sign of [-1,1]){
    const factor=surface==='INNER'?2*p.radiusMm/section.nominalOD:1;
    const axialMPa=axial+sign*bending*factor,torsionMPa=t*factor;
    fibers.push({surface,fiber:sign,axialMPa,hoopMPa:p.hoopMPa,radialMPa:p.radialMPa,torsionMPa,vonMisesMPa:vm(axialMPa,p.hoopMPa,p.radialMPa,torsionMPa)});
  }
  return {fibers,governing:fibers.reduce((a,b)=>a.vonMisesMPa>=b.vonMisesMPa?a:b),basis:'CIRCULAR_CYLINDER_PLUS_FRAME_AXIAL_BENDING_TORSION'};
}


// Optional pressure data never stops the mechanical solve. Preserve the requested basis and diagnostic.
export function memberPressure(seg,sec,E,poisson,settings){
 const scalar=settings.pressureMPa??seg.meta?.pressureMPa,mode=settings.pressureAxialBasis??seg.meta?.pressureAxialBasis;
 if(scalar!=null&&scalar!==''&&!settings.pressure&&!settings.casePressure&&!seg.meta?.pressure)settings={...settings,pressure:{internalMPa:scalar,axialBasis:mode==='MEMBRANE'?'MEMBRANE_ONLY':mode==='ALREADY_IN_FRAME'?'AXIAL_INCLUDED_IN_FRAME':mode??'UNSPECIFIED'}};
 else if(scalar!=null&&scalar!==''||mode!=null&&mode!=='')settings={...settings,pressure:{...(scalar!=null&&scalar!==''?{internalMPa:scalar}:{}),...(mode!=null&&mode!==''?{axialBasis:mode==='MEMBRANE'?'MEMBRANE_ONLY':mode==='ALREADY_IN_FRAME'?'AXIAL_INCLUDED_IN_FRAME':mode}:{}),...settings.pressure}};
 try{
  const requested=settings.pressure||settings.casePressure||seg.meta?.pressure||settings.pressureOverrides?.[seg.id]||settings.pressureOverrides?.[seg.meta?.sourceMemberId];
  if(!requested)return {state:null,incomplete:false,warnings:[]};
  if(sec.taper&&(seg.meta?.taperPressureModel??settings.taperPressureModel)!=='LOCAL_CYLINDER_SCREEN')return {state:null,incomplete:true,warnings:['Pressure extension on tapered reducer unavailable without selected local-cylinder screen; mechanical forces retained.']};
  const original=sec.taper?taperPressureScreen(seg,sec,E,poisson,settings,cylinderPressureStress):resolvePressureState(seg,sec,E,poisson,settings);
  const evidence=settings.pressureActionOwnership?.[seg.id]??settings.pressureActionOwnership?.[seg.meta?.sourceMemberId];
  let resolved=original;
  if(original&&['CLOSED_END_EXTENSION','MEMBRANE_ONLY'].includes(original.axialBasis)&&evidence){
   if(evidence.basis==='VERIFIED_STRAIGHT_TERMINAL_ACTION'&&!sec.taper){resolved={...original,requestedAxialBasis:original.axialBasis,axialBasis:'AXIAL_INCLUDED_IN_FRAME',axialMembraneMPa:0,extensionStrain:-2*poisson*original.stress.closedEndAxialMPa/E,actionOwnership:evidence,warnings:[...original.warnings.filter(w=>!w.startsWith('Pressure membrane stress only')),'Verified terminal pressure action supplies axial force; transverse Poisson strain only.']};}
   else resolved={...original,extensionStrain:0,axialMembraneMPa:null,actionOwnership:evidence,warnings:[...original.warnings,'Closed-end membrane or extension and connected explicit pressure actions may duplicate thrust; combined axial recovery unavailable until member ownership is specified. Explicit forces retained.']};
  }
  const state=pressureAtLoadFactor(resolved,settings.caseMechanicalFactor??1);
  if(!state)return {state:null,incomplete:false,warnings:[]};
  // A disconnected pressure circuit is not changed by actions on another circuit.
  return {state,incomplete:state.axialMembraneMPa===null||state.externalMPa>state.internalMPa||state.axialBasis==='MEMBRANE_ONLY'&&(state.internalMPa!==0||state.externalMPa!==0),warnings:state.warnings};
 }catch(e){return {state:null,incomplete:true,warnings:[e.message+'; mechanical forces retained.']};}
}

// At each circular surface VM²=(axial-(hoop+radial)/2)² +
// 3(hoop-radial)²/4 + 3*torsion². Within each point-load interval torsion
// is constant; the signed indexed section extrema supply the exact candidates.
export function recoverPressureCombined(input,section,pressure){
  if(!pressure||pressure.axialMembraneMPa===null||section.taper)return null;
  let peak=null;
  for(const [surface,p] of [['INNER',pressure.stress.inner],['OUTER',pressure.stress.outer]]){
    const radiusFactor=2*p.radiusMm/section.nominalOD;
    const indexed={axial:1,inPlane:radiusFactor,outOfPlane:radiusFactor,torsion:radiusFactor,
      axialOffsetN:(pressure.axialMembraneMPa-(p.hoopMPa+p.radialMPa)/2)*section.A};
    const recovered=recoverMemberSections({...input,section,indexed});
    for(const x of recovered.sections){
      const result=pressureCombinedStress(section,x,pressure);
      for(const fiber of result.fibers.filter(f=>f.surface===surface)){
        if(!peak||fiber.vonMisesMPa>peak.result.governing.vonMisesMPa)peak={positionMm:x.positionMm+(input.offsetMm??0),side:x.side,result:{governing:fiber,basis:result.basis}};
      }
    }
  }
  return peak;
}
