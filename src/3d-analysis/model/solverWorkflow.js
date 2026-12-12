export const BEAM_ELEMENT_FEA_LABEL = 'Beam-element FEA (PCD)';

export const BEAM_ELEMENT_FEA_SETTINGS = Object.freeze({
  calcMethod: 'CODE_PCD',
  supportLoadMethod: 'LOAD_CASES_PCD',
  nozzleLoadBasis: 'LOAD_CASES_PCD',
});

export function usesBeamElementFEA(state) {
  return Object.entries(BEAM_ELEMENT_FEA_SETTINGS).every(([key, value]) => state[key] === value)
    && state.flangeCheck?.basis === 'LOAD_CASES_PCD';
}
