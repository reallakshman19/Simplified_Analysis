import React from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { StatusBadge } from '../ui';
import { NOZZLE_ALLOWABLE_KEYS } from '../core/solvers/gc3d/nozzleCheck.js';

// Imperial storage; SI display factors (in → mm, lbf → N, in-lbf → N·m, psi → MPa).
const UNITS = {
  length: { si: 'mm', us: 'in', k: 25.4 },
  force: { si: 'N', us: 'lbf', k: 4.4482216152605 },
  moment: { si: 'N·m', us: 'in-lbf', k: 0.1129848290276167 },
  stress: { si: 'MPa', us: 'psi', k: 0.00689475729316836 },
};
const LOAD_KIND = { F_r: 'force', V_L: 'force', V_C: 'force', M_L: 'moment', M_C: 'moment', M_T: 'moment' };
const LOAD_NOTE = {
  F_r: 'radial', V_L: 'shear along vessel', V_C: 'shear circumferential',
  M_L: 'longitudinal moment', M_C: 'circumferential moment', M_T: 'torsion',
};

function NumberInput({ testId, value, kind, isSI, onCommit, placeholder }) {
  const u = UNITS[kind];
  const shown = value === null || value === undefined || value === '' ? '' : Number((isSI ? value * u.k : value).toPrecision(6));
  return (
    <input
      data-testid={testId}
      type="number"
      step="any"
      value={shown}
      placeholder={placeholder}
      onChange={(e) => {
        if (e.target.validity.badInput) return;
        if (e.target.value === '') { onCommit(null); return; }
        const raw = Number(e.target.value);
        if (Number.isFinite(raw)) onCommit(isSI ? raw / u.k : raw);
      }}
      className="ws-input w-full font-mono"
    />
  );
}

/** Vessel nozzle data and result for an anchor node (Inspector, step 4 of the 3D merge plan). */
export default function NozzlePanel({ nodeId, node, isSI }) {
  const setAnchorNozzle = useAnalysisStore((s) => s.setAnchorNozzle);
  const check = useAnalysisStore((s) => s.nozzleChecks?.find((c) => c.nodeId === nodeId));
  const nozzle = node.nozzle;
  const unit = (kind) => UNITS[kind][isSI ? 'si' : 'us'];
  const fmt = (v, kind, digits = 0) => (Number.isFinite(v) ? (isSI ? v * UNITS[kind].k : v).toFixed(digits) : '-');

  return (
    <div className="pt-2 border-t border-slate-800 space-y-1.5" data-testid="3d-simplified-nozzle">
      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
        <input
          type="checkbox"
          data-testid="3d-simplified-nozzle-enabled"
          checked={Boolean(nozzle)}
          onChange={(e) => setAnchorNozzle(nodeId, e.target.checked ? {} : null)}
        />
        Vessel nozzle (MIST and vendor allowables)
      </label>
      {nozzle && (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            {[['vesselOD_in', 'Vessel OD'], ['vesselThk_in', 'Vessel wall'], ['nozzleOD_in', 'Nozzle OD']].map(([key, label]) => (
              <label key={key} className="grid gap-0.5">
                <span className="ws-label">{label} ({unit('length')})</span>
                <NumberInput
                  testId={`3d-simplified-nozzle-${key}`}
                  value={nozzle[key]}
                  kind="length"
                  isSI={isSI}
                  placeholder={key === 'nozzleOD_in' && check ? String(fmt(check.nozzle.nozzleOD_in, 'length', 3)) : ''}
                  onCommit={(v) => setAnchorNozzle(nodeId, { [key]: v })}
                />
              </label>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <label className="grid gap-0.5">
              <span className="ws-label">Nozzle axis</span>
              <select
                data-testid="3d-simplified-nozzle-radial-axis"
                className="ws-input w-full"
                value={nozzle.radialAxis || 'AUTO'}
                onChange={(e) => setAnchorNozzle(nodeId, { radialAxis: e.target.value === 'AUTO' ? undefined : e.target.value })}
              >
                <option value="AUTO">Pipe{check ? ` (${check.nozzle.radialAxis})` : ''}</option>
                {['X', 'Y', 'Z'].map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="grid gap-0.5">
              <span className="ws-label">Vessel axis</span>
              <select
                data-testid="3d-simplified-nozzle-vessel-axis"
                className="ws-input w-full"
                value={nozzle.vesselAxis || 'Z'}
                onChange={(e) => setAnchorNozzle(nodeId, { vesselAxis: e.target.value })}
              >
                {['X', 'Y', 'Z'].map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="grid gap-0.5">
              <span className="ws-label">Shell S ({unit('stress')})</span>
              <NumberInput
                testId="3d-simplified-nozzle-allow-stress"
                value={nozzle.allowStress_psi}
                kind="stress"
                isSI={isSI}
                placeholder={check ? String(fmt(check.nozzle.allowStress_psi, 'stress', isSI ? 1 : 0)) : ''}
                onCommit={(v) => setAnchorNozzle(nodeId, { allowStress_psi: v })}
              />
            </label>
          </div>
          <span className="block text-[11px] text-slate-400">Vendor allowables (blank = not given)</span>
          <div className="grid grid-cols-3 gap-1.5">
            {NOZZLE_ALLOWABLE_KEYS.map((key) => (
              <label key={key} className="grid gap-0.5" title={LOAD_NOTE[key]}>
                <span className="ws-label">{key} ({unit(LOAD_KIND[key])})</span>
                <NumberInput
                  testId={`3d-simplified-nozzle-allow-${key}`}
                  value={nozzle.allowables?.[key]}
                  kind={LOAD_KIND[key]}
                  isSI={isSI}
                  onCommit={(v) => setAnchorNozzle(nodeId, { allowables: { [key]: v } })}
                />
              </label>
            ))}
          </div>
          {check && (
            <div className="space-y-1" data-testid="3d-simplified-nozzle-result">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">Nozzle result</span>
                <StatusBadge status={check.status} />
              </div>
              <table className="w-full text-[11px] font-mono">
                <thead>
                  <tr className="text-slate-400"><th className="text-left font-normal">Load</th><th className="text-right font-normal">Piping</th><th className="text-right font-normal">Ratio</th></tr>
                </thead>
                <tbody>
                  {NOZZLE_ALLOWABLE_KEYS.map((key) => (
                    <tr key={key} title={LOAD_NOTE[key]}>
                      <td>{key} ({unit(LOAD_KIND[key])})</td>
                      <td className="text-right">{fmt(check.local[key], LOAD_KIND[key])}</td>
                      <td className="text-right">{Number.isFinite(check.vendor.ratios[key]) ? check.vendor.ratios[key].toFixed(2) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">MIST ratio</span>
                <span className="font-mono" data-testid="3d-simplified-nozzle-mist-ratio">{Number.isFinite(check.mist.interactionRatio) ? check.mist.interactionRatio.toFixed(2) : 'needs vessel data'}</span>
              </div>
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Vendor ratio (max)</span>
                <span className="font-mono" data-testid="3d-simplified-nozzle-vendor-ratio">{check.vendor.status === 'NOT_GIVEN' ? 'not given' : check.vendor.ratio?.toFixed(2)}</span>
              </div>
              <p className="m-0 text-[11px] text-slate-400 leading-snug">
                Loads from the {check.loads.basis === 'LUMPED_ROUTE' ? 'lumped route' : 'per-leg'} result, as magnitudes. Screening only: signs are not tracked; torsion from adjacent legs is not included.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
