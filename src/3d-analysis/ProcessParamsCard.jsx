import React from 'react';
import { useAnalysisStore } from './AnalysisStore';

/** E, alpha, allowables, corrosion and mill tolerance. Split out of ConfigPanel.jsx (S4b); the temperature is in the load cases. */
export default function ProcessParamsCard({ isSI }) {
  const params = useAnalysisStore((s) => s.params);
  const setParams = useAnalysisStore((s) => s.setParams);

  const handleStressChange = (e, paramKey) => {
    let val = Number(e.target.value);
    if (isSI) val = val / 0.00689476;
    setParams({ [paramKey]: val });
  };

  const handleExpansionChange = (e) => {
    let val = Number(e.target.value);
    if (isSI) val = val / 1.8;
    setParams({ alpha_in_in_F: val });
  };

  const handleCorrosionChange = (e) => {
    const raw = e.target.value;
    if (raw === '') {
      setParams({ corrosionAllowance_in: 0 });
      return;
    }
    let val = Number(raw);
    if (!Number.isFinite(val)) return;
    if (isSI) val = val / 25.4;
    setParams({ corrosionAllowance_in: val });
  };

  const handleMillToleranceChange = (e) => {
    const raw = e.target.value;
    if (raw === '') {
      setParams({ millTolerance_pct: 0 });
      return;
    }
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    setParams({ millTolerance_pct: val });
  };

  return (
    <div className="ws-card">
      <div className="ws-card-header">
        <span>Process &amp; Material Parameters</span>
        <span className="font-mono text-[11px] text-emerald-300">
          SA: {isSI ? `${(params.Sa_psi * 0.00689476).toFixed(0)} MPa` : `${params.Sa_psi.toFixed(0)} psi`}
        </span>
      </div>
      <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="grid gap-1">
          <span className="ws-label">Young&apos;s Modulus ({isSI ? 'MPa' : 'psi'})</span>
          <input
            type="number"
            value={isSI ? Number((params.E_psi * 0.00689476).toFixed(0)) : params.E_psi}
            onChange={(e) => handleStressChange(e, 'E_psi')}
            className="ws-input w-full font-mono"
          />
        </label>

        <label className="grid gap-1">
          <span className="ws-label">Expansion Coeff ({isSI ? 'mm/mm/°C' : 'in/in/°F'})</span>
          <input
            type="number"
            step="1e-7"
            value={isSI ? Number((params.alpha_in_in_F * 1.8).toExponential(3)) : params.alpha_in_in_F}
            onChange={handleExpansionChange}
            className="ws-input w-full font-mono"
          />
        </label>

        <label className="grid gap-1">
          <span className="ws-label">Cycle Factor f</span>
          <input
            type="number"
            step="0.1"
            value={params.f}
            onChange={(e) => setParams({ f: Number(e.target.value) })}
            className="ws-input w-full font-mono"
          />
        </label>

        <label className="grid gap-1">
          <span className="ws-label">Cold Allowable ({isSI ? 'MPa' : 'psi'})</span>
          <input
            type="number"
            value={isSI ? Number((params.Sc_psi * 0.00689476).toFixed(0)) : params.Sc_psi}
            onChange={(e) => handleStressChange(e, 'Sc_psi')}
            className="ws-input w-full font-mono"
          />
        </label>

        <label className="grid gap-1">
          <span className="ws-label">Hot Allowable ({isSI ? 'MPa' : 'psi'})</span>
          <input
            type="number"
            value={isSI ? Number((params.Sh_psi * 0.00689476).toFixed(0)) : params.Sh_psi}
            onChange={(e) => handleStressChange(e, 'Sh_psi')}
            className="ws-input w-full font-mono"
          />
        </label>

        <label className="grid gap-1">
          <span className="ws-label">Corrosion Allowance ({isSI ? 'mm' : 'in'})</span>
          <input
            data-testid="gc3d-config-corrosion"
            type="number"
            step="any"
            min="0"
            value={
              isSI
                ? Number(((params.corrosionAllowance_in ?? 0) * 25.4).toFixed(3))
                : params.corrosionAllowance_in ?? 0
            }
            onChange={handleCorrosionChange}
            className="ws-input w-full font-mono"
          />
        </label>

        <label className="grid gap-1">
          <span className="ws-label">Mill Tolerance (%)</span>
          <input
            data-testid="gc3d-config-mill-tolerance"
            type="number"
            step="0.5"
            min="0"
            max="99.9"
            value={params.millTolerance_pct ?? 0}
            onChange={handleMillToleranceChange}
            className="ws-input w-full font-mono"
          />
        </label>
      </div>
    </div>
  );
}
