import React from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { codeAllowables, DEFAULT_SUSTAINED_SIF_MULTIPLIER } from './model/codeAllowables.js';

const PSI_PER_MPA = 1 / 0.006894757293168;

/**
 * B31.3 allowables card (step S6b): the edition, the three allowables made from Sc, Sh and f (set in
 * the parameters above), and the source line. Ratios show only once the source is filled in.
 */
export default function CodeAllowablesCard({ isSI }) {
  const params = useAnalysisStore((s) => s.params);
  const codeBasis = useAnalysisStore((s) => s.codeBasis);
  const setCodeBasis = useAnalysisStore((s) => s.setCodeBasis);
  const a = codeAllowables(params, codeBasis);
  const show = (mpa) => (Number.isFinite(mpa) ? (isSI ? `${mpa.toFixed(1)} MPa` : `${(mpa * PSI_PER_MPA).toFixed(0)} psi`) : '—');
  const rows = [['Sustained (SUS)', 'Sh', a.sustained_MPa, 'sus'], ['Range (EXP)', 'f(1.25Sc + 0.25Sh)', a.range_MPa, 'exp'], ['Occasional (OCC)', '1.33 Sh', a.occasional_MPa, 'occ']];
  return (
    <div className="ws-card" data-testid="3d-simplified-code-card">
      <div className="ws-card-header">
        <span>Code allowables</span>
        <span className="text-[11px] text-slate-400">{a.edition}</span>
      </div>
      <div className="p-3 space-y-2 text-[11px]">
        <table className="w-full">
          <tbody>
            {rows.map(([label, rule, value, key]) => (
              <tr key={key}>
                <td className="text-slate-300">{label}</td>
                <td className="text-slate-400">{rule}</td>
                <td className="text-right font-mono" data-testid={`3d-simplified-code-allow-${key}`}>{show(value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <label className="grid gap-1">
          <span className="ws-label">Sustained SIF multiplier</span>
          <select
            data-testid="3d-simplified-sustained-sif-multiplier"
            value={a.sustainedSifMultiplier}
            onChange={(e) => setCodeBasis({ sustainedSifMultiplier: Number(e.target.value) })}
            className="ws-select w-full"
          >
            <option value={DEFAULT_SUSTAINED_SIF_MULTIPLIER}>0.75 (default)</option>
            <option value={1}>1.0 (full SIF)</option>
          </select>
          <span className="text-slate-400">Scales the SUS and OCC bending indices in PCD code stress. The minimum index is 1.</span>
        </label>
        <label className="grid gap-1">
          <span className="ws-label">Source of Sc, Sh and f</span>
          <input
            type="text"
            data-testid="3d-simplified-code-source"
            value={codeBasis?.source ?? ''}
            placeholder="e.g. piping class A1; B31.3-2022 Table A-1, A106 B at 450 °F"
            onChange={(e) => setCodeBasis({ source: e.target.value })}
            className="ws-input w-full"
          />
        </label>
        <p data-testid="3d-simplified-code-status" className={`m-0 leading-snug ${a.ready ? 'text-emerald-300' : 'text-amber-300'}`}>
          {a.ready
            ? 'Code ratios are on (Load cases (PCD)).'
            : `Code stress is shown without ratios: needs ${a.missing.join(' and ')}. The app ships no allowable table; use your piping class or code book.`}
        </p>
      </div>
    </div>
  );
}
