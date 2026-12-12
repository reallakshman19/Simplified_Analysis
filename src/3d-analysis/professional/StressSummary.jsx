
import React from 'react';
import { useProfessionalView } from './useProfessionalView.js';
import { coverageMessage } from '../advanced/windCoverage.js';
import { stressRows, stressSummary } from './resultRows.js';
import { selectResult } from '../view/meshInteraction.js';
import { useViewOptions } from '../view/viewOptions.js';
import { pickStressCategory } from '../view/resultView.js';

export function StressSummary() {
  const { state, run, view } = useProfessionalView();
  const category = useViewOptions(state => state.stressCategory);
  const rows = run.current ? stressRows({ ...state, Sa_psi: state.params.Sa_psi }) : [];
  const { worst, maxima, missing } = stressSummary(rows);
  const codeMethod = state.calcMethod === 'CODE_PCD';
  const kind = codeMethod ? 'code' : 'pipe';
  const coverage = codeMethod && run.current && coverageMessage(state.codeStress?.windCoverage);
  const picked = pickStressCategory(state.codeStress?.code ?? [], view.current?.id, category);
  const byStress = worst.length === 0 && picked
    ? rows.filter(row => row.category === picked.id && Number.isFinite(row.stress)).sort((a, b) => b.stress - a.stress).slice(0, 10) : [];
  const listed = worst.length ? worst : byStress;

  return (
    <section data-testid="3d-simplified-stress-summary" className="space-y-1.5 text-xs">
      <h3 className="font-semibold">Nodal Stress Summary</h3>
      {coverage && <p className="text-amber-300">{coverage}</p>}
      {maxima.map(row => (
        <div key={row.category} className="flex flex-wrap items-baseline gap-x-2">
          <button type="button" className="text-left text-sky-300 hover:underline" onClick={() => selectResult(row.id, kind)}>
            {row.category} max {row.ratio.toFixed(3)} at {row.id}
          </button>
          {row.stress != null && row.allowable != null && (
            <span className="text-slate-300">{row.stress.toFixed(1)} / {row.allowable.toFixed(1)} MPa</span>
          )}
        </div>
      ))}
      {!listed.length && <p className="text-slate-400">{run.current ? 'No calculated stress to summarize.' : run.text}</p>}
      {byStress.length > 0 && <p className="text-slate-300">Highest calculated {picked.id} stresses{picked.id === 'EXP' ? ' · OPE − SUS' : ''}</p>}
      {missing > 0 && worst.length > 0 && <p className="text-slate-400">{missing} locations without a ratio.</p>}
      {listed.length > 0 && (
        <div className="ws-table-wrap">
          <table className="ws-table" aria-label={byStress.length ? 'Highest 10 calculated stresses' : 'Worst 10 stress ratios'}>
            <thead><tr>{(byStress.length ? ['Location', 'Stress MPa'] : ['Location', 'Category', 'Ratio', 'Result'])
              .map(label => <th key={label} className="ws-th">{label}</th>)}</tr></thead>
            <tbody>
              {listed.map((row, index) => (
                <tr key={row.category + '-' + row.id + '-' + index} className="cursor-pointer hover:bg-slate-800"
                  data-testid="3d-simplified-stress-summary-row" onClick={() => selectResult(row.id, kind)}>
                  <td className="ws-td">
                    <button type="button" className="text-sky-300 hover:underline" onClick={event => {
                      event.stopPropagation();
                      selectResult(row.id, kind);
                    }}>{row.id}</button>
                  </td>
                  {byStress.length > 0 ? <td className="ws-td font-mono">{row.stress.toFixed(1)}</td> : <>
                    <td className="ws-td">{row.category}</td>
                    <td className="ws-td font-mono">{row.ratio.toFixed(3)}</td>
                    <td className="ws-td">{row.ratio > 1 ? 'over the allowable' : row.coverage && row.coverage !== 'complete' ? 'incomplete wind coverage' : 'within the allowable'}</td>
                  </>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
