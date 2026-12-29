import {waterDensity} from './isoWaterDensity.js';
import {straightPipePressureDesign} from '../../vendors/pts-iso3d/src/iso3d/solvers/engine/props/pressureDesign.js';
const finite=Number.isFinite;
const text=x=>typeof x==='string'&&x.trim()&&x.length<=512;
const number=x=>typeof x==='number'?x:typeof x==='string'&&x.trim()?Number(x):NaN;
const hold=message=>({status:'HOLD',engineeringQualified:false,message,calculation:null});
export function reviewWaterState(input={}){
 const temperatureC=number(input.temperatureC),absoluteMPa=number(input.absoluteMPa);
 if(input.pureWater!==true||!text(input.source)||!finite(temperatureC)||!finite(absoluteMPa)||absoluteMPa<=0)return hold('Confirm ordinary pure water, explicit °C, absolute MPa and state source.');
 const density=waterDensity(temperatureC*1.8+32,absoluteMPa);
 if(!finite(density)||density<=0)return hold('Outside the bounded IF97 region 1/2 range, or within 1% of saturation. No density inferred.');
 return {status:'CALCULATED_DIAGNOSTIC',engineeringQualified:false,calculation:{temperatureC,absoluteMPa,densityKgM3:density,source:input.source,reference:'IAPWS R7-97(2012), regions 1/2 bounded pressure derivative'},message:'Single state property only. No fluid assignment or phase mixture accepted.'};
}
export function reviewStraightPressure(member,input={}){
 const p=member?.properties??{},type=p.type??member?.type,odMm=p.pipe?.od_mm??p.od_mm,nominalWallMm=p.pipe?.wall_mm??p.wall_mm;
 if(!['PIPE','TUBE'].includes(type)||p.sourceElbowArc||p.editedElbowArc||p.componentLengthBasis||p.componentMechanicsReview||p.reducerOutlet||p.rigid||p.calc3dRigid)return hold('Only explicit straight circular pipe; fittings, reducers, rigid bodies and bend walls require separate checks.');
 if(input.zeroExternal!==true||!text(input.source)||!text(input.edition))return hold('Confirm negligible external gauge pressure, named code edition and explicit allowable/factor source. No authority inferred.');
 const keys=['pressureMPa','allowableMPa','qualityFactor','weldStrengthFactor','coefficientY','corrosionMm','millTolerancePct'],v=Object.fromEntries(keys.map(k=>[k,number(input[k])]));
 const data={...v,odMm,nominalWallMm,source:input.edition+' · '+input.source};
 const r=straightPipePressureDesign(data);
 if(!finite(r.pressureThicknessMm)||r.status==='UNDEFINED'||r.status==='MISSING_DATA'||!finite(r.effectiveWallMm))return hold('Invalid or missing physical wall and supplied pressure/equation inputs.');
 // Explicit domain guard must precede any pass/fail judgment.
 if(r.pressureThicknessMm>=odMm/6||v.pressureMPa/(v.allowableMPa*v.qualityFactor)>.385)return hold('Outside usual straight thin-wall equation applicability. Separate thick-wall/domain review required.');
 if(![r.requiredNominalMm,r.utilization].every(finite))return hold('Pressure equation output unavailable.');
 return {status:r.effectiveWallMm<r.pressureThicknessMm?'BELOW_SUPPLIED_EQUATION':'WITHIN_SUPPLIED_EQUATION',engineeringQualified:false,calculation:{...r,status:undefined,source:data.source,pressureMPa:v.pressureMPa,odMm,nominalWallMm},message:'Supplied equation comparison only; allowance/edition authority, external pressure, fitting, thermal and system checks are not qualified.'};
}
