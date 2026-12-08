import React from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { CALC_METHODS, FORCE_CONVENTIONS } from '../core/solvers/gc3d/calcMethods.js';
import { StatusBadge } from '../ui';

const fmt = (value, digits = 0) => (Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits }) : '—');

/** Per-axis result of a lumped-route method (former Pipe Solver › 3D Solver) in the 3D Calc dock. */
export const LumpedRouteResultPanel = () => {
  const result = useAnalysisStore((s) => s.lumpedResult);
  const calcMethod = useAnalysisStore((s) => s.calcMethod);
  const forceConvention = useAnalysisStore((s) => s.forceConvention);
  if (!result) return null;
  const method = CALC_METHODS.find((m) => m.id === calcMethod);
  const convention = FORCE_CONVENTIONS.find((c) => c.id === forceConvention);

  return (
    <section data-testid="3d-simplified-lumped-result" className="ws-card">
      <div className="ws-card-header">
        <span>{method?.label ?? 'Lumped route'}</span>
        <StatusBadge status={result.status} label={result.status} />
      </div>
      <div className="p-2 space-y-2 text-xs text-slate-200">
        {result.axes ? (
          <table className="w-full font-mono text-[11px]">
            <thead>
              <tr className="text-slate-400 text-left">
                <th className="font-semibold">Axis</th>
                <th className="font-semibold text-right">Net (ft)</th>
                <th className="font-semibold text-right">Leg (ft)</th>
                <th className="font-semibold text-right">δ (in)</th>
                <th className="font-semibold text-right" title={convention?.note}>F (lbf, {forceConvention})</th>
                <th className="font-semibold text-right">S (psi)</th>
                <th className="font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {['X', 'Y', 'Z'].map((axis) => {
                const a = result.axes[axis] || {};
                return (
                  <tr key={axis} data-testid={`3d-simplified-lumped-axis-${axis}`}>
                    <td>{axis}</td>
                    <td className="text-right">{fmt(a.netDiff, 2)}</td>
                    <td className="text-right">{fmt(a.bendingLeg, 2)}</td>
                    <td className="text-right">{fmt(a.delta, 3)}</td>
                    <td className="text-right">{fmt(a.force)}</td>
                    <td className="text-right">{fmt(a.stress)}</td>
                    <td className={`text-right ${a.status === 'FAIL' ? 'text-rose-400' : a.status === 'PASS' ? 'text-emerald-400' : 'text-amber-300'}`}>{a.status ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
        {result.axes && (
          <p className="m-0 text-[11px] text-slate-400">
            Allowable {fmt(result.axes.X?.maxStress)} psi · short drops ignored: {result.meta?.shortDropsIgnored ?? 0}
          </p>
        )}
        {(result.diagnostics || []).map((d, i) => (
          <p key={`${d.code}-${i}`} className={`m-0 text-[11px] ${d.severity === 'ERROR' ? 'text-rose-300' : d.severity === 'WARNING' ? 'text-amber-300' : 'text-slate-400'}`}>
            {d.message}
          </p>
        ))}
      </div>
    </section>
  );
};
