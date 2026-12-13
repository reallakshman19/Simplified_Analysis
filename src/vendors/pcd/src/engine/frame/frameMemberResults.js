import {branchSurfaceWrench} from './branchEndCondition.js';
import {recoverPressureCombined} from './pressureStress.js';
import {mv} from './stiffness3d.js';
import {recoverMemberSections} from './memberRecovery.js';
export function recoverFrameMembers(els,u,settings,physicalEnds){
  return Object.fromEntries(els.map((e) => {
    const q = physicalEnds?.get(e.s.id)??mv(e.kl, mv(e.T, e.ix.map((i) => u[i]))).map((v, i) => v - e.pl[i]);
    const recoveryLength=e.endCondition?.length??e.L;
    const elasticEndForces=e.endCondition?branchSurfaceWrench(q,e.endCondition):q;
    const recoveryInput={lengthMm:recoveryLength,endForces:elasticEndForces,distributedLoad:e.distributed,distributedVariation:e.variation,offsetMm:0,pointLoads:[]};
    const recoverySection={...e.sec,A:e.sec.recoveryArea??e.sec.A};
    const pressureCombinedPeak=recoverPressureCombined(recoveryInput,recoverySection,e.pressure);
    const sectionRecovery = recoverMemberSections({
      lengthMm: recoveryLength, endForces: elasticEndForces, distributedLoad: e.distributed,distributedVariation:e.variation, section: {...e.sec,A:e.sec.recoveryArea??e.sec.A},taperSamples:settings.taperRecoverySamples??64,
      bendingStressFactor: e.s.meta?.bendingStressFactor ?? settings.bendingStressFactors?.[e.s.type] ?? 1,
      bendingFactors:e.s.meta?.bendFactors?{y:e.s.meta.bendFactors.sifOutOfPlane??e.s.meta.bendingStressFactor??1,z:e.s.meta.bendFactors.sifInPlane??e.s.meta.bendingStressFactor??1}:null,
    });
    return [e.s.id, {
      sectionRecovery,sourceMemberId:e.s.meta?.sourceMemberId??e.s.id,section:e.sec,sectionModulusMm3:e.sec.Z,pressure:e.pressure,pressureStrain:e.pressureStrain,...(e.bourdonApplied?{bourdonOpeningApplied:true}:{}),thermalStrain:e.thermalStrain,recoveryInput,pressureCombinedPeak,pressureCombinedPeakSample:pressureCombinedPeak,sectionSource:e.s.meta?.sectionSource??null,auxiliarySource:e.s.meta?.auxiliarySource??{},bendFactors:e.s.meta?.bendFactors??null,fittingResolution:e.s.meta?.fittingResolution??null,fittingProperties:e.s.meta?.bendFactors?{characteristicH:e.s.meta.bendFactors.h??null,inPlaneFlexibility:e.s.meta.bendFactors.flexibilityInPlane??null,outOfPlaneFlexibility:e.s.meta.bendFactors.flexibilityOutOfPlane??null,inPlaneSif:e.s.meta.bendFactors.sifInPlane??null,outOfPlaneSif:e.s.meta.bendFactors.sifOutOfPlane??null,basis:e.s.meta.bendFactors.method??'USER_DIRECTIONAL_FACTORS'}:null,
      nominalMaxEquivalentStressMPa: sectionRecovery.governing.nominalEquivalentStressMPa,
      governingPositionMm: sectionRecovery.governing.positionMm,
      resolvedFittingStressMPa:e.s.meta?.fittingResolution?.stressFactors?sectionRecovery.governingIntensified.intensifiedEquivalentStressMPa:null,
      intensifiedMaxEquivalentStressMPa:sectionRecovery.governingIntensified.intensifiedEquivalentStressMPa,
      intensifiedGoverningPositionMm:sectionRecovery.governingIntensified.positionMm,
      id:e.s.id,type: e.s.type, lengthMm: e.L,physicalLengthMm:e.s.meta?.physicalLengthMm??e.L, startNodeId:e.s.startNodeId,endNodeId:e.s.endNodeId,localAxes:e.T.slice(0,3).map(row=>row.slice(0,3)),localEndForces: q,...(e.endCondition?{sourceTeeEnd:e.endCondition.d,elasticEndForces,elasticLengthMm:recoveryLength}:{}),distributedLoad:e.distributed,distributedVariation:e.variation,recoverySection:{A:e.sec.recoveryArea??e.sec.A,Z:e.sec.Z,odMm:e.sec.nominalOD,wallMm:e.sec.effectiveWall,nominalWallMm:e.sec.nominalWall,taper:e.sec.taper},
      areaMm2: e.sec.A, inertiaMm4: e.sec.I, EI:e.kl[5][5]*e.L/4,EIy:e.kl[4][4]*e.L/4,EIz:e.kl[5][5]*e.L/4,mass: e.mass, E_MPa: e.E, G_MPa: e.G, strain: e.strain, resolvedThermalStrain:e.resolvedStrain,propertyTrace:e.propertyTrace,materialBasis:e.materialBasis,modulusBasis:e.modulusBasis,expansionBasis:e.expansionBasis,
    }];
  }));
}
