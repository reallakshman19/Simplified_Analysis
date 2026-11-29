import { normalizeInput } from './normalizeInput.js';
import {
  UNIT_SYSTEM_2D,
  calcCantileverEndLoad,
  calcSimpleSpanDistributedLoad,
  calcGuidedCantileverThermal,
  calcSimpleSpanPointLoad
} from './math2d.js';
import { getFormula } from '../../engineering-methods/formulaTrace.js';

const RESULT_UNITS = Object.freeze({
  moment: UNIT_SYSTEM_2D.moment,
  stress: UNIT_SYSTEM_2D.stress,
  delta: UNIT_SYSTEM_2D.length,
  force: UNIT_SYSTEM_2D.force,
});
const isBlocking = ({ severity }) => severity === 'ERROR' || severity === 'FATAL';

/** Run one span check on declared imperial geometry and return unit-tagged results and diagnostics. */
export function run2DSolver(payload) {
  const { geometry, calculationType = "CANTILEVER_END_LOAD", inputs } = payload ?? {};

  const { normalizedGeometry, diagnostics, warnings } = normalizeInput(geometry);

  const assumptions = [
    "2D module is a Screening-level calculation only. Not for final code compliance.",
    "Formulas use basic deterministic cantilever and simple span equations."
  ];

  if (normalizedGeometry?.segments?.length > 1) {
    diagnostics.push({ severity: "WARNING", code: "SCREENING_ONLY_MULTI_SEGMENT", message: "Multiple segments detected; 2D direct solver is screening-only for this geometry." });
  }

  let calcRes;
  const segment = normalizedGeometry.segments[0];
  if (!segment && !diagnostics.some(isBlocking)) {
    diagnostics.push({ severity: "ERROR", message: "No valid segment found for calculation." });
  }
  if (segment && !diagnostics.some(isBlocking)) {
    const { length, od, I, Z, E } = segment;

    // Screening Limits
    if (length > 1200) { // arbitrary 100 ft limit warning
      warnings.push({ code: "SPAN_OUT_OF_BOUNDS", severity: "WARNING", message: "Span length exceeds typical screening limits." });
    }

    switch (calculationType) {
      case "CANTILEVER_END_LOAD":
        calcRes = calcCantileverEndLoad({ P: inputs?.P, L: length, E, I, Z });
        break;
      case "SIMPLE_SPAN_DISTRIBUTED":
        calcRes = calcSimpleSpanDistributedLoad({ w: inputs?.w, L: length, E, I, Z });
        break;
      case "GUIDED_CANTILEVER_THERMAL":
        calcRes = calcGuidedCantileverThermal({ deltaX: inputs?.deltaX, L: length, E, I, OD: od });
        break;
      case "SIMPLE_SPAN_CONCENTRATED":
        calcRes = calcSimpleSpanPointLoad({ P: inputs?.P, L: length, a: inputs?.a === undefined ? length / 2 : inputs.a, E, I, Z });
        break;
      default:
        diagnostics.push({ severity: "ERROR", message: `Unknown calculation type: ${calculationType}` });
    }

    if (calcRes) diagnostics.push(...calcRes.diagnostics);
  }

  const formulaIds = calcRes?.formulaIds || [];
  const formulas = calcRes?.status === 'PASSED' ? formulaIds.map((id) => getFormula(id)?.expression).filter(Boolean) : [];
  const results = Object.fromEntries(Object.entries(calcRes?.outputs || {}).map(([key, value]) => [key, { value, unit: RESULT_UNITS[key] }]));
  const screeningOnly = diagnostics.some(({ code }) => code === 'SCREENING_ONLY_MULTI_SEGMENT');
  let status = 'PASSED';
  if (diagnostics.some(isBlocking)) status = 'FAILED';
  else if (screeningOnly) status = 'SCREENING_ONLY';

  return {
    moduleId: "2d-simplified-stress-check",
    methodId: calcRes?.methodId || calculationType,
    formulaIds,
    unitSystem: UNIT_SYSTEM_2D,
    status,
    engineeringLevel: "SCREENING",
    inputs: payload,
    formulas,
    assumptions,
    results,
    warnings,
    diagnostics
  };
}
