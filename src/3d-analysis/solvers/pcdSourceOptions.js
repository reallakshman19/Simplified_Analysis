import {resolvePcdMemberConstitutive,resolvePcdWeldingElbowFactors} from '../../core/pcd/pcdApi.js';

// ASME B31.3-2022 Table C-1M, Group 1, coefficient A. This bounded
// subset uses mean expansion from 20 C; subtract the two total strains.
const curve=[[20,11.5],[50,11.8],[75,11.9],[100,12.1],[125,12.3],[150,12.4]];
const key=x=>String(x??'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const supported=new Set(['A106B','A106GRB','A106GRADEB','ASTMA106B','ASTMA106GRB','ASTMA106GRADEB','SA106B','SA106GRB','SA106GRADEB']);
const materialIdentity=x=>supported.has(key(x))?'A106B':key(x);
function fromReference(t){
  if(!Number.isFinite(t)||t<20-1e-9||t>150+1e-9)return null;
  const x=Math.min(150,Math.max(20,t));
  if(x===20)return 0;
  const j=curve.findIndex(([limit])=>x<=limit),[t0,a0]=curve[j-1],[t1,a1]=curve[j];
  return (x-20)*(a0+(a1-a0)*(x-t0)/(t1-t0))*1e-6;
}
export function appendixCStrain(material,fromC,toC){
  if(!supported.has(key(material)))return null;
  const from=fromReference(fromC),to=fromReference(toC);
  return from==null||to==null?null:to-from;
}
export function applySourceThermalCurve(meta,s,installF,audit){
  const fromC=(installF-32)*5/9,toC=(meta.tOperate-32)*5/9;
  const strain=appendixCStrain(s.material,fromC,toC);
  if(strain===null){audit.notApplied.push(s.id);return;}
  meta.thermalStrain=strain;
  audit.applied++;
  const signature=JSON.stringify([s.material,fromC,toC]);
  const bases=audit.intervals??=[];
  if(!bases.some(x=>x.signature===signature))bases.push({signature,material:s.material,fromC,toC,strain});
}
export function applyAccdbElastic(meta,s,audit,profileOwns){
  const x=meta.sourceProcess?.accdbElastic;
  if(profileOwns||!meta.sourceProcess?.accdbSha256||!x||!key(s.material)||materialIdentity(s.material)!==materialIdentity(x.material)||
    !(Number.isFinite(x.E_MPa)&&x.E_MPa>0&&Number.isFinite(x.poisson)&&x.poisson>-1&&x.poisson<.5)){
    audit.notApplied.push(s.id);return;
  }
  Object.assign(meta,{modulusMPa:x.E_MPa,poisson:x.poisson,shearModulusMPa:x.E_MPa/(2*(1+x.poisson))});
  audit.applied++;
}
export function applySmooth90Flexibility(meta,s,baseSettings,audit){
  const {elbow:e,pipe,arc,pressure}=meta;
  const skip=reason=>audit.smooth90Skipped.push({element:e.sourceElbowId,reason});
  if(e.sourceBendEnds?.count!==0)return skip('Explicit unflanged ends not established');
  if(e.sourceBendEnds.explicitK!==null)return skip('Declared K override; not overridden');
  const E=resolvePcdMemberConstitutive({...s,meta},baseSettings).E;
  const p=pressure?.internalMPa;
  const {factors,warnings}=resolvePcdWeldingElbowFactors({odMm:pipe?.od_mm,wallMm:pipe?.wall_mm,
    bendRadiusMm:e.radius_mm,sweepRad:arc?.sweepRad,pressureCorrection:'YES',pressureMPa:p,modulusMPa:E,
    flexibilityOption:'NOTE3_130'});
  if(!factors)return skip(warnings.join('; '));
  const k=factors.flexibilityInPlane;
  meta.bendFactors={...meta.bendFactors,method:'SOURCE_SMOOTH90_PRESSURE_FLEXIBILITY',
    source:'1.30/h pressure-corrected welding elbow flexibility; original stress factors retained',
    flexibilityInPlane:k,flexibilityOutOfPlane:k};
  audit.bends.push({element:e.sourceElbowId,pressure_MPa:p,modulus_MPa:E,k,unpressurizedK:Math.max(1,1.30/factors.h),
    coefficient:1.30,sourceBendPointer:e.sourceBendEnds.pointer});
}
