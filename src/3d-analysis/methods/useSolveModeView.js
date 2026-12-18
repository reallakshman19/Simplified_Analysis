import { useAnalysisStore } from '../AnalysisStore';
import { SOLVE_MODE_OPTIONS, solveModeOf } from './solveModes.js';

/** Whether the method dropdowns show (Custom), and the mode's name for "set by" lines. */
export function useSolveModeView() {
  const mode = useAnalysisStore(solveModeOf);
  const custom = useAnalysisStore((s) => s.solveModeCustom) || mode === 'CUSTOM';
  return { custom, label: SOLVE_MODE_OPTIONS.find((m) => m.id === mode)?.label };
}
