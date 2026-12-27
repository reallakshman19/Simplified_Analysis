import { createValidationRegistry, createDiagnostic, SEVERITY, summarizeValidation } from './ruleEngine.js';
import { BUILTIN_PRE_RULES, checkEffectiveWall, checkSpatialModelPrereqs, readFinite, isFiniteNum, isPos, isNonNeg } from './preSolveChecks.js';
import { BUILTIN_POST_RULES, verifyEquilibrium, verifyLiftOffKkt, verifyStrainEnergy } from './postVerify.js';
import { ENGINEERING_LEVEL, SOLVER_STATUS, classifyGeometryApplicability, worstStatus } from './qualificationRouter.js';
import { compareWithinTolerance, runBenchmarkSuite } from './benchmarkRunner.js';

export function createDefaultValidator() {
  const registry = createValidationRegistry();
  registry.registerRules([...BUILTIN_PRE_RULES, ...BUILTIN_POST_RULES]);
  return registry;
}

export {
  SEVERITY,
  ENGINEERING_LEVEL,
  SOLVER_STATUS,
  createDiagnostic,
  createValidationRegistry,
  summarizeValidation,
  checkEffectiveWall,
  checkSpatialModelPrereqs,
  classifyGeometryApplicability,
  worstStatus,
  verifyEquilibrium,
  verifyStrainEnergy,
  verifyLiftOffKkt,
  compareWithinTolerance,
  runBenchmarkSuite,
  readFinite,
  isFiniteNum,
  isPos,
  isNonNeg,
};
