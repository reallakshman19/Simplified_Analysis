/** SM05: explicit native circular-arc physical diagnostic, separate from Calc
 * and general engineering tables. No authority to project any imported source.
 * Uses the existing SM02 canonical gate and pinned frame solver unchanged.
 */
import {runPtsIsoDiagnostic,validatePtsIsoDiagnosticRequest} from './ptsIso3dApi.js';
export const PTS_PHYSICAL_ARC_RESULT='sa-pts-native-physical-arc/v1';
export const PTS_PHYSICAL_ARC_TASK='pts-iso-native-physical-arc-diagnostic';
const finite=Number.isFinite;
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite);
const near=(a,b,tol)=>finite(a)&&finite(b)&&Math.abs(a-b)<=tol;
const exactKeys=(o,keys)=>Object.keys(o).every(k=>keys.includes(k));
const err=(code,message)=>({code,severity:'ERROR',message});
const fail=(code,message)=>({ok:false,diagnostics:[err(code,message)]});
export function validatePtsPhysicalArc(request){
 const base=validatePtsIsoDiagnosticRequest(request);
 if(!base.ok)return base;
 if(request.methodId!=='spatial-frame-3d'||!['REFERENCE_FIXTURE','INDEPENDENT_DIAGNOSTIC'].includes(request.scope.kind))
  return fail('SM05_DIAGNOSTIC_SCOPE','Independent diagnostic scope only; source-bound Calc authority is not enabled.');
 const {geometry:g,settings:s}=request.input;
 if(!exactKeys(g,['unit','nodes','segments'])||g.nodes.length!==2||g.segments.length!==1)
  return fail('SM05_ARC_SCOPE','One explicit anchored/free circular cantilever only. No source graph, extra nodes, or junctions.');
 const m=g.segments[0],a=g.nodes.find(n=>n.id===m.startNodeId),b=g.nodes.find(n=>n.id===m.endNodeId),meta=m.meta,arc=meta.arc;
 if(!['ELBOW','BEND'].includes(m.type)||a.restraint!=='ANCHOR'||b.restraint!=='FREE'||s.arcFormulation!=='native')
  return fail('SM05_NATIVE_REQUIRED','Explicit native curved member from anchor to free end required.');
 if(!arc||!near(Math.abs(arc.sweepRad),Math.PI/2,1e-8)||!near(Math.hypot(...arc.normal),1,1e-9)||!(meta.bendRadiusMm>m.diameter/2)||m.diameter/m.thickness>100)
  return fail('SM05_ARC_DOMAIN','Use signed 90-degree circular geometry, unit normal, radius > OD/2, and D/t ≤ 100. No nominal fallback.');
 if(!exactKeys(meta,['modulusMPa','shearModulusMPa','poisson','explicitModulusOverride','densityKgM3','fluidDensityKgM3','insulationMm','insulationDensityKgM3','arc','bendRadiusMm','bendFactorMethod','bendPressureCorrection','bendFlexibilityOption'])||
    !finite(m.diameter)||!finite(m.thickness)||meta.explicitModulusOverride!==true||!finite(meta.modulusMPa)||!finite(meta.poisson)||
    (meta.shearModulusMPa!=null&&!near(meta.shearModulusMPa,meta.modulusMPa/(2*(1+meta.poisson)),meta.modulusMPa*1e-8)))
  return fail('SM05_EXPLICIT_SECTION','Explicit reviewed isotropic section/material properties only; no source overrides.');
 if(!exactKeys(s,['accelerationMmS2','thermalEnabled','arcFormulation','pressure','nodeOverrides','linearSolver'])||s.thermalEnabled!==false)
  return fail('SM05_CASE_SCOPE','Only declared pressure, acceleration, signed nodal wrench and optional linear solver. Thermal/contact and other effects require further qualification.');
 const p=s.pressure;
 if(!p||!['OPEN_END','CLOSED_END_EXTENSION'].includes(p.axialBasis)||p.externalMPa>p.internalMPa||
    (meta.bendPressureCorrection==='YES'&&p.externalMPa!==0))
  return fail('SM05_PRESSURE_SCOPE','Explicit internal/external pressure and open/closed extension required. External-pressure collapse and nonzero external pressure with elbow correction are withheld.');
 const loads=s.nodeOverrides?.[b.id]?.loads;
 if(!loads||Object.keys(s.nodeOverrides).length!==1||Object.keys(loads).length!==6||!['x','y','z','rx','ry','rz'].every(k=>finite(loads[k])))
  return fail('SM05_SIGNED_WRENCH','All six signed tip force/moment components must be declared, including explicit zeros.');
 return {ok:true,diagnostics:[]};
}
const output=(status,diagnostics,receipt=null,physical=null)=>({schema:PTS_PHYSICAL_ARC_RESULT,status,diagnostics,receipt,physical,engineeringQualified:false});
export async function runPtsPhysicalArc(request){
 const checked=validatePtsPhysicalArc(request);
 if(!checked.ok)return output('NOT_QUALIFIED',checked.diagnostics);
 const frozen=structuredClone(request),base=await runPtsIsoDiagnostic(frozen);
 const receipt=base.receipt?{...base.receipt,diagnostic:'NATIVE_CIRCULAR_PHYSICAL_FORCE_PRESSURE',limits:['SINGLE_EXPLICIT_90_DEGREE_CANTILEVER','NUMERICAL_EXTREMA_NOT_CERTIFIED_BOUND','NOMINAL_CYLINDER_STRESS_NOT_LOCAL_SHELL','NO_COLLAPSE_OR_CODE_ACCEPTANCE','NO_SOURCE_MODEL_AUTHORITY']}:null;
 if(base.status!=='CALCULATED')return output(base.status,base.diagnostics,receipt);
 const {geometry:g,settings:s}=frozen.input,m=g.segments[0],r=base.result?.results;
 const mesh=r?.componentMesh?.[m.id],c=r?.componentResults?.[m.id],child=r?.elementResults?.[mesh?.children?.[0]],curve=child?.curveRecord,
       factors=mesh?.directionalFactors,extrema=child?.sectionRecovery?.extrema,peak=child?.pressureCombinedPeak,mass=r?.massProperties,p=child?.pressure;
 const L=m.meta.bendRadiusMm*Math.abs(m.meta.arc.sweepRad),tol=Math.max(1e-6,L*1e-8);
 const bounds=e=>e&&['min','max'].every(k=>finite(e[k]?.value)&&finite(e[k]?.stationMm)&&e[k].stationMm>=-tol&&e[k].stationMm<=L+tol);
 const sections=curve?.stations;
 if(mesh?.formulation!=='NATIVE_CIRCULAR_FLEXIBILITY'||mesh.children.length!==1||child?.formulation!==mesh.formulation||
    !near(curve?.lengthMm,L,tol)||!near(mesh.lengthMm,L,tol)||mesh?.fittingResolution?.automaticUnavailable!==false||
    !factors||!['flexibilityInPlane','flexibilityOutOfPlane','sifInPlane','sifOutOfPlane'].every(k=>finite(factors[k])&&factors[k]>0)||
    factors.method!==m.meta.bendFactorMethod||factors.pressureCorrection!==m.meta.bendPressureCorrection||
    !extrema||extrema.certifiedBound!==false||!['axialN','shearYN','shearZN','torsionNmm','bendingYNmm','bendingZNmm','nominalEquivalentStressMPa','pressureCombinedVMMPa'].every(k=>bounds(extrema.quantities?.[k]))||
    !Array.isArray(sections)||sections.length<3||!sections.every(x=>finite(x.stationMm)&&x.stationMm>=-tol&&x.stationMm<=L+tol&&vec(x.pointMm,3)&&vec(x.forceN,3)&&vec(x.momentNmm,3)&&vec(x.displacement,3)&&vec(x.rotation,3))||
    !p||p.axialBasis!==s.pressure.axialBasis||p.internalMPa!==s.pressure.internalMPa||p.externalMPa!==s.pressure.externalMPa||!finite(child.pressureStrain)||
    !finite(peak?.result?.governing?.vonMisesMPa)||peak.certifiedBound!==false||
    !mass?.complete||!finite(mass.knownMassKg)||!finite(mass.solverMassKg)||!near(mass.knownMassKg,mass.solverMassKg,Math.max(1e-8,mass.knownMassKg*1e-8))||!vec(mass.centerMm,3)||
    !vec(r?.nodeResults?.[m.startNodeId]?.reaction,6)||!vec(r?.nodeResults?.[m.endNodeId]?.displacement,6)||
    r.incompletePressureElements?.length||!finite(c?.nominalMaxEquivalentStressMPa))
  return output('NOT_QUALIFIED',[...base.diagnostics,err('SM05_INCOMPLETE_RECOVERY','Native curve, resolved factors, signed section recovery, pressure or physical mass evidence incomplete. No diagnostic result published.')],receipt?{...receipt,status:'NOT_QUALIFIED'}:null);
 return output('CALCULATED',base.diagnostics,receipt,{
  memberId:m.id,formulation:mesh.formulation,developedLengthMm:L,geometry:{centerMm:m.meta.arc.centerMm,normal:m.meta.arc.normal,sweepRad:m.meta.arc.sweepRad,radiusMm:m.meta.bendRadiusMm},
  section:{odMm:m.diameter,wallMm:m.thickness,areaMm2:child.areaMm2,inertiaMm4:child.inertiaMm4,modulusMm3:child.sectionModulusMm3},factors,
  curve,extrema,pressure:{...p,extensionStrain:child.pressureStrain,combinedPeak:peak},mass,
  nominalEquivalentStressMPa:c.nominalMaxEquivalentStressMPa,intensifiedEquivalentStressMPa:c.intensifiedMaxEquivalentStressMPa,
  anchorReaction:r.nodeResults[m.startNodeId].reaction,tipDisplacement:r.nodeResults[m.endNodeId].displacement,globalEquilibrium:r.globalEquilibrium
 });
}
