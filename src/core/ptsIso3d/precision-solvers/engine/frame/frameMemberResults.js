import {recoverPressureCombined} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/pressureStress.js';
import {mv} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/stiffness3d.js';
import {compensatedRow} from './linearRefinement.js';
import {nativeArcRecord,nativeArcSections,nativeArcPressurePeak} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/nativeArcElement.js';
import {recoverMemberSections} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/memberRecovery.js';
export function recoverFrameMembers(els,u,settings,session,thermalLifted=false,achievedU=u){
  return Object.fromEntries(els.map((e) => {
    const pl=thermalLifted?(e.mechanicalNodal??e.pl):e.pl;
    const local=mv(e.T,e.ix.map(i=>u[i])),q=e.kl.map((row,i)=>compensatedRow(row,local,false,-pl[i]));
    const curveRecord=e.native?nativeArcRecord(e,q,mv(e.T,e.ix.map(i=>achievedU[i])).slice(0,6)):null;
    const recoveryInput={lengthMm:e.L,endForces:q,distributedLoad:e.distributed,distributedVariation:e.variation,offsetMm:0,pointLoads:[]};
    const recoverySection={...e.sec,A:e.sec.recoveryArea??e.sec.A};
    const recoveryOptions={
      lengthMm: e.L, endForces: q, distributedLoad: e.distributed,distributedVariation:e.variation, section: recoverySection,taperSamples:settings.taperRecoverySamples??64,
      bendingStressFactor: e.s.meta?.bendingStressFactor ?? settings.bendingStressFactors?.[e.s.type] ?? 1,
      bendingFactors:e.s.meta?.bendFactors?{y:e.s.meta.bendFactors.sifOutOfPlane??e.s.meta.bendingStressFactor??1,z:e.s.meta.bendFactors.sifInPlane??e.s.meta.bendingStressFactor??1}:null,
    };
    const compute=()=>{if(curveRecord){const sectionRecovery=nativeArcSections(curveRecord,e.L,settings.flexibilityOptions);return {sectionRecovery,pressureCombinedPeak:nativeArcPressurePeak(curveRecord,sectionRecovery,e.L)};}return {pressureCombinedPeak:recoverPressureCombined(recoveryInput,recoverySection,e.pressure),sectionRecovery:recoverMemberSections(recoveryOptions)};};
    const {pressureCombinedPeak,sectionRecovery}=session&&!curveRecord?session.recover(e.s.id,{recoveryInput,recoveryOptions,pressure:e.pressure},compute,settings.memberRecoveryReuse!==false):compute();
    return [e.s.id, {
      appliedFlexibility:e.appliedFlexibility,
      sectionRecovery,sourceMemberId:e.s.meta?.sourceMemberId??e.s.id,section:e.sec,sectionModulusMm3:e.sec.Z,pressure:e.pressure,pressureStrain:e.pressureStrain,thermalStrain:e.thermalStrain,recoveryInput:curveRecord?null:recoveryInput,...(curveRecord?{curveRecord,formulation:'NATIVE_CIRCULAR_FLEXIBILITY'}:{}),pressureCombinedPeak,pressureCombinedPeakSample:pressureCombinedPeak,sectionSource:e.s.meta?.sectionSource??null,auxiliarySource:e.s.meta?.auxiliarySource??{},bendFactors:e.s.meta?.bendFactors??null,fittingResolution:e.s.meta?.fittingResolution??null,fittingProperties:e.s.meta?.bendFactors?{characteristicH:e.s.meta.bendFactors.h??null,inPlaneFlexibility:e.s.meta.bendFactors.flexibilityInPlane??null,outOfPlaneFlexibility:e.s.meta.bendFactors.flexibilityOutOfPlane??null,inPlaneSif:e.s.meta.bendFactors.sifInPlane??null,outOfPlaneSif:e.s.meta.bendFactors.sifOutOfPlane??null,basis:e.s.meta.bendFactors.method??'USER_DIRECTIONAL_FACTORS'}:null,
      nominalMaxEquivalentStressMPa: sectionRecovery.governing.nominalEquivalentStressMPa,
      governingPositionMm: sectionRecovery.governing.positionMm,
      resolvedFittingStressMPa:e.s.meta?.fittingResolution?.stressFactors?sectionRecovery.governingIntensified.intensifiedEquivalentStressMPa:null,
      intensifiedMaxEquivalentStressMPa:sectionRecovery.governingIntensified.intensifiedEquivalentStressMPa,
      intensifiedGoverningPositionMm:sectionRecovery.governingIntensified.positionMm,
      id:e.s.id,type: e.s.type, lengthMm: e.L,physicalLengthMm:e.s.meta?.physicalLengthMm??e.L, startNodeId:e.s.startNodeId,endNodeId:e.s.endNodeId,localAxes:e.T.slice(0,3).map(row=>row.slice(0,3)),localEndForces: q,distributedLoad:e.distributed,distributedVariation:e.variation,recoverySection:{A:e.sec.recoveryArea??e.sec.A,Z:e.sec.Z,odMm:e.sec.nominalOD,wallMm:e.sec.effectiveWall,nominalWallMm:e.sec.nominalWall,taper:e.sec.taper},
      areaMm2: e.sec.A, inertiaMm4: e.sec.I, EI:e.native?e.effectiveEIz:e.kl[5][5]*e.L/4,EIy:e.native?e.effectiveEIy:e.kl[4][4]*e.L/4,EIz:e.native?e.effectiveEIz:e.kl[5][5]*e.L/4,mass: e.mass, E_MPa: e.E, G_MPa: e.G, strain: e.strain, resolvedThermalStrain:e.resolvedStrain,propertyTrace:e.propertyTrace,materialBasis:e.materialBasis,modulusBasis:e.modulusBasis,expansionBasis:e.expansionBasis,
    }];
  }));
}
