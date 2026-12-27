/**
 * The options a support-load solve reads, built in one place so the store and the model panel
 * share one cached result. Load cases (PCD) (step S6a) also reads the heat inputs, the anchor
 * movements and the OCC g-load, (S6b) the pressure and the B31.3 allowables, and (S6c) the elbow model; the other
 * methods do not, so their cache key is unchanged.
 */
import { toPsig } from '../model/loadCases.js';
import { codeAllowables } from '../model/codeAllowables.js';
import { heatParamsOf } from '../model/materialBasis.js';

const MPA_PER_PSI = 0.006894757293168;
/** Design pressure (MPa gauge) from the case editor. */
export const pressureMPaOf = (loadCases) => (loadCases?.pressure ? toPsig(loadCases.pressure) * MPA_PER_PSI : 0);
export const LOAD_CASE_METHODS = new Set(['LOAD_CASES_PCD', 'FLEX_PCD']); // FLEX_PCD: step S7

export const movementsOf = (nodes = {}) => Object.fromEntries(Object.entries(nodes).filter(([, n]) => n?.imposedMovement_in).map(([id, n]) => [id, n.imposedMovement_in]));

export function supportLoadOptionsOf({ supportLoadMethod, verticalAxis, weightDefaults, params = {}, nodes = {}, loadCases = null, codeBasis = null }) {
  const options = { method: supportLoadMethod, verticalAxis, weightDefaults };
  if (!LOAD_CASE_METHODS.has(supportLoadMethod)) return options;
  return {
    ...options,
    cases: {
      // installTemp_F: WT-01 imported member process, and #51's per-member operating inputs.
      params: { ...heatParamsOf(params), installTemp_F: params.installTemp_F },
      ...(loadCases?.useMemberProcess===true&&supportLoadMethod==='LOAD_CASES_PCD'?{useMemberProcess:true,...(loadCases.usePtsSourceGradeCurves===true?{usePtsSourceGradeCurves:true}:{})}:{}), movements_in: movementsOf(nodes), occasional: loadCases?.occasional ?? null,
      ...(loadCases?.useMemberProcess&&supportLoadMethod==='LOAD_CASES_PCD'&&Object.keys(loadCases.componentStiffnessChoices??{}).length
        ?{componentStiffnessChoices:loadCases.componentStiffnessChoices}:{}),
      ...(loadCases?.useMemberProcess===true&&supportLoadMethod==='LOAD_CASES_PCD'&&Object.keys(loadCases.sourceMechanics??{}).length
        ?{sourceMechanics:loadCases.sourceMechanics}:{}),
      ...(supportLoadMethod==='LOAD_CASES_PCD'&&loadCases?.tangentialStiffnessNPerMm!=null
        ?{tangentialStiffnessNPerMm:loadCases.tangentialStiffnessNPerMm}:{}),
      ...(supportLoadMethod==='LOAD_CASES_PCD'&&Object.keys(loadCases?.frictionMultipliers??{}).length
        ?{frictionMultipliers:loadCases.frictionMultipliers}:{}),
      pressure_MPa: pressureMPaOf(loadCases), pressureAxialBasis: loadCases?.pressure?.axialBasis,
      poisson: loadCases?.poisson, code: codeAllowables(params, codeBasis), elbows: loadCases?.elbows ?? 'ARCS',
      includeFriction: loadCases?.includeFriction,
    },
  };
}
