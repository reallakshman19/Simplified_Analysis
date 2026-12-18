import React from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { hotModulusRatio, readMaterialBasis } from './model/materialBasis.js';

const SOURCE_TEXT = { TYPED: 'typed', FILE: 'from the saved file' };

/** Where E and alpha come from (S5a), and the way back to the curves. */
function MaterialBasisLine({ params, isSI }) {
  const useCurves = useAnalysisStore((s) => s.useMaterialCurves);
  const basis = readMaterialBasis(params.materialBasis);
  if (!basis) return null;
  const E = (psi) => (isSI ? `${(psi * 0.00689476 / 1000).toFixed(1)} GPa` : `${(psi / 1e6).toFixed(2)} Msi`);
  const ratio = hotModulusRatio(params);
  const fixed = [['E', basis.E], ['α', basis.alpha]].filter(([, source]) => source !== 'CURVES');
  return (
    <div className="px-3 pb-2 space-y-0.5 text-[11px] text-slate-400 leading-snug" data-testid="3d-material-basis" data-e={basis.E} data-alpha={basis.alpha}>
      {basis.E === 'CURVES' && <p className="m-0">E is Ea at 70 °F (21 °C) from the material curves: {basis.material}. {ratio !== null && `At operating temperature Em = ${E(basis.Em_psi)}; Em/Ea = ${ratio.toFixed(3)}, used only for the hot reactions.`}</p>}
      {basis.alpha === 'CURVES' && <p className="m-0">α is the mean from installation to operating temperature, from the same curves.</p>}
      {fixed.length > 0 && (
        <p className="m-0 text-amber-300">
          {fixed.map(([label, source]) => `${label} is ${SOURCE_TEXT[source]}`).join('; ')}, so it does not follow the temperature.{' '}
          <button type="button" className="ws-btn" data-testid="3d-use-material-curves" onClick={useCurves}>Use the curves</button>
        </p>
      )}
      {basis.warnings.map((text) => <p key={text} className="m-0 text-amber-300">{text}</p>)}
    </div>
  );
}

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
            value={isSI ? Number((params.E_psi * 0.00689476).toFixed(0)) : Number(Number(params.E_psi).toFixed(0))}
            onChange={(e) => handleStressChange(e, 'E_psi')}
            className="ws-input w-full font-mono"
          />
        </label>

        <label className="grid gap-1">
          <span className="ws-label">Expansion Coeff ({isSI ? 'mm/mm/°C' : 'in/in/°F'})</span>
          <input
            type="number"
            step="1e-7"
            value={isSI ? Number((params.alpha_in_in_F * 1.8).toExponential(3)) : Number(Number(params.alpha_in_in_F).toExponential(4))}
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
      <MaterialBasisLine params={params} isSI={isSI} />
    </div>
  );
}
