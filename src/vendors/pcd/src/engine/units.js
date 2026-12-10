export const MM_PER_IN = 25.4;
export const IN_PER_FT = 12;
export const MM_PER_FT = 304.8;
export const N_PER_LBF = 4.4482216152605;
export const NMM_PER_INLBF = N_PER_LBF * MM_PER_IN;
export const PSI_TO_MPA = 0.006894757293168;
export const GRAVITY_MM_S2 = 9806.65;

export const UNIT_CONTRACTS = Object.freeze({
  METRIC_FRAME: Object.freeze({ length: 'mm', force: 'N', moment: 'N-mm', stress: 'MPa', angle: 'rad', temperature: 'C' }),
  US_SCREENING: Object.freeze({ length: 'in', force: 'lbf', moment: 'in-lbf', stress: 'psi', angle: 'rad', temperature: 'F' }),
  RACK_IMPERIAL: Object.freeze({ length: 'ft', shortLength: 'in', stress: 'psi', temperature: 'F' }),
});

export const fToC = (f) => ((Number(f) - 32) * 5) / 9;
export const cToF = (c) => (Number(c) * 9) / 5 + 32;
export const ftToMm = (ft) => Number(ft) * MM_PER_FT;
export const mmToFt = (mm) => Number(mm) / MM_PER_FT;
export const inToMm = (inch) => Number(inch) * MM_PER_IN;
export const mmToIn = (mm) => Number(mm) / MM_PER_IN;
export const psiToMPa = (psi) => Number(psi) * PSI_TO_MPA;
export const mpaToPsi = (mpa) => Number(mpa) / PSI_TO_MPA;
export const lbfToN = (lbf) => Number(lbf) * N_PER_LBF;
export const nToLbf = (n) => Number(n) / N_PER_LBF;
export const inLbfToNmm = (m) => Number(m) * NMM_PER_INLBF;
export const nmmToInLbf = (m) => Number(m) / NMM_PER_INLBF;
