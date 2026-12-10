const finite=Number.isFinite;
// Straight circular pipe, internal pressure, explicit stress factors and allowances.
// This is a calculation of the supplied equation, not a material or code-edition lookup.
export function straightPipePressureDesign(input={}){
 const {pressureMPa:P,odMm:D,allowableMPa:S,qualityFactor:E,weldStrengthFactor:W,coefficientY:Y,corrosionMm:c,millTolerancePct:m,nominalWallMm:wall}=input;
 const missing=[['pressureMPa',P],['odMm',D],['allowableMPa',S],['qualityFactor',E],['weldStrengthFactor',W],['coefficientY',Y],['corrosionMm',c],['millTolerancePct',m]].filter(([,v])=>!finite(v)).map(([k])=>k);
 if(missing.length)return {status:'MISSING_DATA',requiredNominalMm:null,missing};
 if(!(P>=0&&D>0&&S>0&&E>0&&E<=1&&W>0&&W<=1&&Y>=0&&c>=0&&m>=0&&m<100))return {status:'UNDEFINED',requiredNominalMm:null,warnings:['Invalid supplied pressure-design parameters.']};
 const t=P*D/(2*(S*E*W+P*Y)),required=(t+c)/(1-m/100),effective=finite(wall)?wall*(1-m/100)-c:null;
 const warnings=[];
 // B31.3 304.1.2(b): the applicability ratio is P/(S*E), not P/(S*E*W).
 if(t>=D/6||P/(S*E)>0.385)warnings.push('Outside usual thin-wall straight-pipe equation applicability; use applicable thick-wall rules.');
 if(typeof input.source!=='string'||!input.source.trim())warnings.push('Material allowable, factors and code edition are user-supplied; source not recorded.');
 const invalidWall=wall!=null&&(!finite(wall)||wall<=0||2*wall>=D||!(effective>0));
 if(invalidWall)warnings.push('Nominal/effective wall does not define a physically valid hollow pipe; wall assessment and capacity unavailable.');
 const inverse=effective!=null&&effective>0&&D-2*Y*effective>0?2*S*E*W*effective/(D-2*Y*effective):null;
 const capacity=!invalidWall&&finite(inverse)&&effective<D/6&&inverse/(S*E)<=0.385?inverse:null;
 if(!invalidWall&&effective!==null&&capacity===null)warnings.push('Pressure capacity is outside the straight-pipe equation applicability; special consideration required.');
 return {status:invalidWall?'UNDEFINED':effective!==null&&effective<t?'FAILED':warnings.length?'PARTIAL':effective===null?'CALCULATED':'PASSED',pressureThicknessMm:t,requiredNominalMm:required,effectiveWallMm:invalidWall?null:effective,pressureCapacityMPa:capacity,utilization:!invalidWall&&finite(wall)&&wall>0?required/wall:null,warnings,formula:'t=P*D/[2*(S*E*W+P*Y)]',source:input.source??null};
}
export function pressureMembrane({pressureMPa:P,odMm:D,wallMm:t}={}){
 if(![P,D,t].every(finite)||P<0||D<=0||t<=0||2*t>=D)return null;
 const a=D/2-t,b=D/2,C=P*a*a/(b*b-a*a);
 return {pressureMPa:P,axialClosedEndMPa:C,hoopInnerMPa:C*(1+b*b/(a*a)),hoopOuterMPa:2*C,radialInnerMPa:-P,radialOuterMPa:0,innerRadiusMm:a,outerRadiusMm:b};
}
