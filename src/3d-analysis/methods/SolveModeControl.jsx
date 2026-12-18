import React from 'react';
import { useAnalysisStore } from '../AnalysisStore';
import { CALC_METHODS } from '../../core/solvers/gc3d/calcMethods.js';
import { METHOD_GROUPS, methodsOf } from './registry.js';
import { MethodCombinationHelp } from './MethodCombinationHelp.jsx';
import { SOLVE_MODE_OPTIONS, solveModeOf } from './solveModes.js';
import { useSolveModeView } from './useSolveModeView.js';

/** Grouped options of one method kind; `first` puts that group on top. */
function GroupedOptions({ kind, first }) {
  const groups = first ? [first, ...METHOD_GROUPS.filter((g) => g !== first)] : METHOD_GROUPS;
  return groups.map((group) => {
    const options = methodsOf(kind).filter((m) => m.group === group)
      .sort((a, b) => Number(b.id === 'LOAD_CASES_PCD') - Number(a.id === 'LOAD_CASES_PCD'));
    return options.length ? (
      <optgroup key={group} label={group}>
        {options.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </optgroup>
    ) : null;
  });
}

/**
 * The 3D Calc solve mode (owner, 2026-12-18): Full analysis, Quick check, Second opinion or Custom.
 * The stress and support-load dropdowns show only in Custom; they stay in the page, hidden, so a
 * saved value can still be read.
 */
export default function SolveModeControl({ disabled = false }) {
  const mode = useAnalysisStore(solveModeOf);
  const { custom } = useSolveModeView();
  const setSolveMode = useAnalysisStore((s) => s.setSolveMode);
  const calcMethod = useAnalysisStore((s) => s.calcMethod);
  const setCalcMethod = useAnalysisStore((s) => s.setCalcMethod);
  const supportLoadMethod = useAnalysisStore((s) => s.supportLoadMethod);
  const setSupportLoadMethod = useAnalysisStore((s) => s.setSupportLoadMethod);
  const shown = custom ? 'CUSTOM' : mode;
  const note = SOLVE_MODE_OPTIONS.find((m) => m.id === shown)?.note;
  return (
    <>
      <label className="flex items-center gap-1.5 text-xs text-slate-200" title={note}>
        <span className="text-slate-400">Solve mode</span>
        <select data-testid="3d-simplified-solve-mode" aria-label="Solve mode" className="ws-select py-1 px-2 text-xs"
          value={shown} disabled={disabled} onChange={(e) => setSolveMode(e.target.value)}>
          {SOLVE_MODE_OPTIONS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      <div className={`${custom ? 'flex' : 'hidden'} items-center gap-1.5`} data-testid="3d-simplified-custom-methods">
        <label className="flex items-center gap-1.5 text-xs text-slate-200" title={CALC_METHODS.find((m) => m.id === calcMethod)?.note}>
          <span className="text-slate-400">Stress method</span>
          <select data-testid="3d-simplified-calc-method" aria-label="Calculation method" className="ws-select w-[228px] py-1 px-2 text-xs"
            value={calcMethod} onChange={(e) => setCalcMethod(e.target.value)}>
            <GroupedOptions kind="calc" />
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-200" title={methodsOf('supportLoad').find((m) => m.id === supportLoadMethod)?.note}>
          <span className="text-slate-400">Support method</span>
          <select data-testid="3d-simplified-support-load-method" aria-label="Support-load method" className="ws-select w-[250px] py-1 px-2 text-xs"
            value={supportLoadMethod} onChange={(e) => setSupportLoadMethod(e.target.value)}>
            <GroupedOptions kind="supportLoad" first="Solver" />
          </select>
        </label>
        <MethodCombinationHelp supportMethod={supportLoadMethod} />
      </div>
    </>
  );
}
