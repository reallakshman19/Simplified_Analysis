import { PRESSURE_AXIAL_BASIS_OPTIONS } from './isoProcessAndSupportModel.js';
import { BEND_SCREEN,B31J_ELBOW_METHOD, isB31JElbowMethod } from './solvers/engine/props/bendFactors.js';

export const ISO_BEND_PRESSURE_CHOICES = Object.freeze(['YES', 'NO']);
export const ISO_DEFAULT_BEND_PRESSURE_CORRECTION = 'YES';
export const needsIsoElbowPressureChoice = warnings =>
  Boolean(warnings?.includes('Select whether to apply the B31J pressure correction.'));

const present = value => value != null && value !== '';

export function validateIsoFrameSettings(config = {}) {
  const issues = [];
  if (config.isoMaterialMassScreening!=null&&typeof config.isoMaterialMassScreening!=='boolean')issues.push('Choose whether to allow dry-density screening.');
  if (present(config.pressureAxialBasis) && !PRESSURE_AXIAL_BASIS_OPTIONS.includes(config.pressureAxialBasis)) {
    issues.push('Choose a supported default pressure axial basis.');
  }
  if (present(config.bendPressureCorrection) && !ISO_BEND_PRESSURE_CHOICES.includes(config.bendPressureCorrection)) {
    issues.push('Choose Yes or No for the default elbow pressure correction.');
  }
  if (present(config.structuralWallBasis) && config.structuralWallBasis !== 'NOMINAL') {
    issues.push('Choose effective or nominal wall for the structural frame.');
  }
  return issues;
}

export function applyIsoMemberFrameSettings(meta, config, type) {
  const axialDefault = PRESSURE_AXIAL_BASIS_OPTIONS.includes(config.pressureAxialBasis) ? config.pressureAxialBasis : null;
  const explicitAxialBasis = [meta.axialBasis, meta.pressure?.axialBasis].find(present);
  const hasScalarPressure = meta.internalMPa != null || meta.externalMPa != null;
  const pressure = {
    ...meta.pressure,
    ...(meta.internalMPa != null ? { internalMPa: meta.internalMPa } : {}),
    ...(meta.externalMPa != null ? { externalMPa: meta.externalMPa } : {}),
  };
  if (hasScalarPressure || explicitAxialBasis != null || axialDefault != null) {
    meta.pressure = {
      ...pressure,
      axialBasis: explicitAxialBasis ?? axialDefault ?? 'MEMBRANE_ONLY',
      axialBasisSource: explicitAxialBasis != null ? 'MEMBER' : axialDefault != null ? 'SOLVER_INPUT' : 'PROJECT_DEFAULT',
    };
  }

  if (!meta.arc) return;
  if (!present(meta.bendFactorMethod) && ['ELBOW','BEND','ARC'].includes(type)
    && ![meta.bendFactors,meta.bendingFlexibility,meta.bendingStressFactor].some(present)) {
    meta.bendFactorMethod = B31J_ELBOW_METHOD;
  }
  if (!isB31JElbowMethod(meta.bendFactorMethod)&&meta.bendFactorMethod!==BEND_SCREEN) return;
  if (present(meta.bendPressureCorrection)) {
    meta.bendPressureCorrectionSource = 'MEMBER';
  } else if (ISO_BEND_PRESSURE_CHOICES.includes(config.bendPressureCorrection)) {
    meta.bendPressureCorrection = config.bendPressureCorrection;
    meta.bendPressureCorrectionSource = 'SOLVER_INPUT';
  } else {
    meta.bendPressureCorrection = ISO_DEFAULT_BEND_PRESSURE_CORRECTION;
    meta.bendPressureCorrectionSource = 'PROJECT_DEFAULT';
  }
}
