import React from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { MethodCombinationHelp } from './methods/MethodCombinationHelp.jsx';
import { METHOD_GROUPS, methodsOf } from './methods/registry.js';
import { VERTICAL_AXES } from './solvers/supportLoadMethods.js';

/**
 * Support-load method and vertical axis, in the 3D Calc toolbar (owner request 2026-12-11):
 * they are model-wide settings, so they sit with the stress method, not in the right panel.
 */
export default function SupportLoadToolbar() {
  const supportLoadMethod = useAnalysisStore((s) => s.supportLoadMethod);
  const setSupportLoadMethod = useAnalysisStore((s) => s.setSupportLoadMethod);
  const verticalAxis = useAnalysisStore((s) => s.verticalAxis);
  const setVerticalAxis = useAnalysisStore((s) => s.setVerticalAxis);
  const note = methodsOf('supportLoad').find((m) => m.id === supportLoadMethod)?.note;
  return (
    <>
      <label className="flex items-center gap-1.5 text-xs text-slate-200" title={note}>
        <span className="text-slate-400">Support method</span>
        <select
          data-testid="3d-simplified-support-load-method"
          className="ws-select w-[250px] py-1 px-2 text-xs"
          value={supportLoadMethod}
          onChange={(e) => setSupportLoadMethod(e.target.value)}
          aria-label="Support-load method"
        >
          {['Solver', ...METHOD_GROUPS.filter(group => group !== 'Solver')].map((group) => {
            const options = methodsOf('supportLoad').filter(m => m.group === group)
              .sort((a, b) => Number(b.id === 'LOAD_CASES_PCD') - Number(a.id === 'LOAD_CASES_PCD'));
            return options.length ? (
              <optgroup key={group} label={group}>
                {options.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </optgroup>
            ) : null;
          })}
        </select>
      </label>
      <MethodCombinationHelp supportMethod={supportLoadMethod} />
      <label className="flex items-center gap-1.5 text-xs text-slate-200" title="Which axis points up. Default Z (PCF up); change it if your model is Y-up.">
        <span className="text-slate-400">Up:</span>
        <select
          data-testid="3d-simplified-support-load-vertical-axis"
          className="ws-select py-1 px-2 text-xs"
          value={verticalAxis}
          onChange={(e) => setVerticalAxis(e.target.value)}
          aria-label="Vertical axis"
        >
          {VERTICAL_AXES.map((axis) => <option key={axis} value={axis}>{axis}</option>)}
        </select>
      </label>
    </>
  );
}
