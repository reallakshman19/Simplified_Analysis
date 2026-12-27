// B31J-2017 Table 1-1 Sketch 1.1, documented by Bentley AutoPIPE:
// https://docs.bentley.com/LiveContent/web/AutoPIPE-v2026/Help/en/Topics/Codes/b31j_Welding_Elbow.html
// Bounded 90-degree unflanged bend model. Other end conditions require sourced factors.
export const B31J_ELBOW_METHOD='B31J2017_UNFLANGED_90';
export const B31J_WELDING_ELBOW_METHOD='B31J2017_WELDING_90';
export const BEND_SCREEN='CIRCULAR_BEND_SCREEN';
export const B31J_BEND='B31J2017_WELDING_BEND';
export const isB31JElbowMethod=v=>[B31J_BEND,B31J_ELBOW_METHOD,B31J_WELDING_ELBOW_METHOD].includes(v);
export function weldingElbowFactors({odMm,wallMm,bendRadiusMm,sweepRad,pressureCorrection,pressureMPa,modulusMPa,method=B31J_ELBOW_METHOD,flexibilityOption,rigidEnds=0,rigidCorrection}={}){
 const unavailable=warning=>({factors:null,warnings:[warning]});
 const finite=Number.isFinite;
 const screen=method===BEND_SCREEN;
 const angle=Math.abs(sweepRad);
 if(![odMm,wallMm,bendRadiusMm,sweepRad].every(finite)||!(odMm>0&&wallMm>0&&2*wallMm<odMm&&bendRadiusMm>odMm/2))return unavailable('Invalid circular bend section or radius.');
 const general=method===B31J_BEND;
 if((screen||general)?(angle<Math.PI/4-1e-4||angle>Math.PI/2+1e-4):Math.abs(angle-Math.PI/2)>1e-6)
  return unavailable((screen||general)?'Circular bend requires 45–90 degrees.':'Selected B31J bend model requires a valid 90-degree circular elbow with nominal wall and bend radius.');
 if(odMm/wallMm>100)return unavailable('B31J-2017 stress index applicability D/t ≤ 100 is exceeded; nominal mechanics retained.');
 if(!screen&&!isB31JElbowMethod(method))return unavailable('Unknown elbow method.');
 if(![0,1,2].includes(rigidEnds))return unavailable('Invalid rigid end count.');
 if(method===B31J_ELBOW_METHOD&&rigidEnds)return unavailable('Unflanged bend method is not applicable to a directly attached flange or rigid link.');
 const option=flexibilityOption??'STANDARD_165';
 if(screen&&option!=='STANDARD_165')return unavailable('Note 3 reduction is not applicable to this screen.');
 const r=(odMm-wallMm)/2,h=wallMm*bendRadiusMm/r**2;
 if(general&&option==='NOTE3_130')return unavailable('Use the specific 90° method for Note 3.');
 if(general&&rigidEnds&&!rigidCorrection){
  // B31J 2017 Table 1-1 Sketch 1.1 note 2 and Figure 1-5.
  if(h<.02||h>1)return unavailable('Outside Figure 1-5 correction range. Supply verified factors.');
  const c=h**(rigidEnds/6);
  rigidCorrection={ends:rigidEnds,k:c,i:c,edition:'ASME B31J-2017',source:'Figure 1-5, Table 1-1 note 2'};
 }
 if(screen&&rigidEnds&&rigidCorrection==null){
  const c=h**(rigidEnds/6);
  rigidCorrection={ends:rigidEnds,k:c,i:c,source:'Flanged-end analogy h^(ends/6)'};
 }
 if(!['STANDARD_165','NOTE3_130'].includes(option))return unavailable('Unknown elbow flexibility option.');
 if(rigidEnds&&(!rigidCorrection||!screen&&rigidCorrection.edition!=='ASME B31J-2017'||rigidCorrection.ends!==rigidEnds||!String(rigidCorrection.source??'').trim()||![rigidCorrection.k,rigidCorrection.i].every(v=>finite(v)&&v>0)))return unavailable('Attached rigid ends require supplied ASME B31J-2017 k and i corrections for the actual end count; no correction assumed.');
 if(!['YES','NO'].includes(pressureCorrection))return unavailable(pressureCorrection==null
  ?'Select whether to apply the B31J pressure correction.':'The elbow pressure-correction input must be Yes or No.');
 let divisorK=1,divisorI=1;
 if(pressureCorrection==='YES'){
  if(!finite(pressureMPa)||pressureMPa<0||!finite(modulusMPa)||modulusMPa<=0)return unavailable('Pressure correction requires known pressure and elastic modulus.');
  divisorK+=6*(pressureMPa/modulusMPa)*(r/wallMm)**(7/3)*(bendRadiusMm/r)**(1/3);
  divisorI+=3.25*(pressureMPa/modulusMPa)*(r/wallMm)**(5/2)*(bendRadiusMm/r)**(2/3);
 }
 const k=Math.max(1,(option==='NOTE3_130'?1.3:1.65)/h/divisorK*(rigidEnds?rigidCorrection.k:1)),ii=Math.max(1,0.9/h**(2/3)/divisorI*(rigidEnds?rigidCorrection.i:1)),io=Math.max(1,0.75/h**(2/3)/divisorI*(rigidEnds?rigidCorrection.i:1));
 return {factors:{method,flexibilityOption:option,rigidEnds,rigidCorrection:rigidEnds?{...rigidCorrection}:null,source:screen?'Circular bend screening, 45–90 degrees'+(rigidEnds?' · '+rigidCorrection.source:''):'ASME B31J-2017 Table 1-1 Sketch 1.1; Bentley AutoPIPE welding elbow documentation'+(rigidEnds?'; end correction: '+rigidCorrection.source:''),h,flexibilityInPlane:k,flexibilityOutOfPlane:k,sifInPlane:ii,sifOutOfPlane:io,sifAxial:1,sifTorsion:1,pressureCorrection,pressureMPa:pressureCorrection==='YES'?pressureMPa:null,modulusMPa:pressureCorrection==='YES'?modulusMPa:null},warnings:[]};
}
