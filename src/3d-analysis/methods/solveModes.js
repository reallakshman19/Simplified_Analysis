/**
 * 3D Calc solve modes (owner, 2026-12-18): three named combinations of the stress, support-load,
 * nozzle and flange methods, plus Custom. A mode is not stored: it is read from the four method
 * settings, so a saved file opens on the mode its settings match, or on Custom. No method is
 * dropped: every method stays selectable under Custom.
 */
import { BEAM_ELEMENT_FEA_SETTINGS } from '../model/solverWorkflow.js';
import { defaultIgnoreShortDrops } from '../../core/solvers/gc3d/calcMethods.js';

// Every mode fixes the per-leg force convention at the default 12EI: per-leg forces are worked out
// in every mode. GC3D or Branch screening is left to the topology router (it follows the model).
const FULL = Object.freeze({ ...BEAM_ELEMENT_FEA_SETTINGS, flangeBasis: 'LOAD_CASES_PCD', forceConvention: '12EI' });

export const SOLVE_MODES = Object.freeze([
  Object.freeze({ id: 'FULL', label: 'Full analysis', settings: FULL,
    note: 'One PCD load-case solve (SUS, OPE, OCC; rests lift off; friction) feeds B31.3 stress, support loads, nozzle, flange and equipment loads.' }),
  Object.freeze({ id: 'QUICK', label: 'Quick check',
    settings: Object.freeze({ calcMethod: 'PER_LEG', supportLoadMethod: 'THREE_MOMENT', nozzleLoadBasis: 'FRAME_PCD', flangeBasis: 'FRAME_PCD', forceConvention: '12EI' }),
    note: 'Hand-checkable: per-leg guided cantilever (GC3D, 12EI) stress and three-moment support loads; nozzle and flange loads from one PCD frame solve.' }),
  Object.freeze({ id: 'SECOND', label: 'Second opinion',
    settings: Object.freeze({ calcMethod: 'CODE_PCD', supportLoadMethod: 'FLEX_PCD', nozzleLoadBasis: 'FLEX_PCD', flangeBasis: 'FLEX_PCD', forceConvention: '12EI' }),
    note: 'B31.3 stress as Full analysis; support, nozzle and flange loads from PCD flexibility (force method, rests hold both ways). Compare with Full analysis.' }),
]);

export const CUSTOM_MODE = Object.freeze({ id: 'CUSTOM', label: 'Custom',
  note: 'Pick each method yourself: stress, support loads, nozzle loads and flange basis.' });
export const SOLVE_MODE_OPTIONS = Object.freeze([...SOLVE_MODES, CUSTOM_MODE]);

const valueOf = (state, key) => (key === 'flangeBasis' ? state.flangeCheck?.basis : state[key]);

/** The mode whose settings the state matches, else 'CUSTOM'. */
export function solveModeOf(state = {}) {
  const mode = SOLVE_MODES.find((m) => Object.entries(m.settings).every(([key, value]) => valueOf(state, key) === value));
  return mode ? mode.id : CUSTOM_MODE.id;
}

/** The store patch that puts a state on a mode, or null for Custom or an unknown id. */
export function solveModePatch(state = {}, id) {
  const mode = SOLVE_MODES.find((m) => m.id === id);
  if (!mode) return null;
  const { flangeBasis, ...settings } = mode.settings;
  const patch = { ...settings, flangeCheck: { ...state.flangeCheck, basis: flangeBasis } };
  if (settings.calcMethod !== state.calcMethod) patch.ignoreShortDrops = defaultIgnoreShortDrops(settings.calcMethod);
  return patch;
}
