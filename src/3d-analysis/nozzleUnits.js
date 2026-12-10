// Imperial storage; SI display factors (in → mm, lbf → N, in-lbf → N·m, psi → MPa).
export const UNITS = {
  length: { si: 'mm', us: 'in', k: 25.4 },
  force: { si: 'N', us: 'lbf', k: 4.4482216152605 },
  moment: { si: 'N·m', us: 'in-lbf', k: 0.1129848290276167 },
  stress: { si: 'MPa', us: 'psi', k: 0.00689475729316836 },
};
export const LOAD_KIND = { F_r: 'force', V_L: 'force', V_C: 'force', M_L: 'moment', M_C: 'moment', M_T: 'moment' };
export const LOAD_NOTE = {
  F_r: 'radial', V_L: 'shear along vessel', V_C: 'shear circumferential',
  M_L: 'longitudinal moment', M_C: 'circumferential moment', M_T: 'torsion',
};
