import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAnalysisStore } from './AnalysisStore';
import { CALC_METHODS, FORCE_CONVENTIONS, isLumpedMethod } from '../core/solvers/gc3d/calcMethods.js';

export const ConfigPanel = ({ compact = false }) => {
  const params = useAnalysisStore((s) => s.params);
  const setParams = useAnalysisStore((s) => s.setParams);
  const unitSystem = useAppStore((s) =>
    s.engineeringDefaults.projectUnitSystem === 'metric' ? 'si' : 'imperial',
  );
  const setUnitSystem = (sys) =>
    useAppStore
      .getState()
      .setEngineeringDefault('projectUnitSystem', sys === 'si' ? 'metric' : 'imperial');

  const isSI = unitSystem === 'si';

  const handleTempChange = (e) => {
    let val = Number(e.target.value);
    if (isSI) val = (val * 9) / 5;
    setParams({ deltaT_F: val });
  };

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

  const activeSolver = useAnalysisStore((s) => s.activeSolver);
  const setActiveSolver = useAnalysisStore((s) => s.setActiveSolver);
  const calcMethod = useAnalysisStore((s) => s.calcMethod);
  const setCalcMethod = useAnalysisStore((s) => s.setCalcMethod);
  const forceConvention = useAnalysisStore((s) => s.forceConvention);
  const setForceConvention = useAnalysisStore((s) => s.setForceConvention);
  const ignoreShortDrops = useAnalysisStore((s) => s.ignoreShortDrops);
  const setIgnoreShortDrops = useAnalysisStore((s) => s.setIgnoreShortDrops);
  const frictionFactor = useAnalysisStore((s) => s.frictionFactor);
  const setFrictionFactor = useAnalysisStore((s) => s.setFrictionFactor);
  const shortDropLimit_ft = useAppStore((s) => s.getResolvedEngineeringSettings().shortDropLimit_ft);
  const lumped = isLumpedMethod(calcMethod);

  return (
    <div className={compact ? 'space-y-3 text-xs text-slate-200' : 'ws-page custom-scrollbar text-xs text-slate-200'}>
      <div className="ws-card">
        <div className="ws-card-header">
          <span className="flex items-center gap-1.5">
            <SlidersHorizontal size={13} className="text-sky-400" aria-hidden="true" />
            <span>Solver &amp; Unit Basis</span>
          </span>
        </div>
        <div className="p-3 space-y-2.5">
          <label className="grid gap-1">
            <span className="ws-label">Calculation Method</span>
            <select
              data-testid="gc3d-config-calc-method"
              value={calcMethod}
              onChange={(e) => setCalcMethod(e.target.value)}
              className="ws-select w-full"
            >
              {CALC_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <p className="m-0 text-[11px] text-slate-400 leading-snug">
            {CALC_METHODS.find((m) => m.id === calcMethod)?.note}
            {lumped ? ' Needs one route with exactly two anchors and one pipe size.' : ''}
          </p>
          <label className="grid gap-1">
            <span className="ws-label">Force Convention</span>
            <select
              data-testid="gc3d-config-force-convention"
              value={forceConvention}
              onChange={(e) => setForceConvention(e.target.value)}
              className="ws-select w-full"
              title={FORCE_CONVENTIONS.find((c) => c.id === forceConvention)?.note}
            >
              {FORCE_CONVENTIONS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              data-testid="gc3d-config-ignore-short-drops"
              type="checkbox"
              checked={ignoreShortDrops}
              onChange={(e) => setIgnoreShortDrops(e.target.checked)}
              className="accent-blue-500 cursor-pointer"
            />
            <span>Ignore vertical short drops ≤ {shortDropLimit_ft} ft</span>
          </label>
          {calcMethod === 'LUMPED_2D_BUNDLE' && (
            <label className="grid gap-1">
              <span className="ws-label">Friction Factor μ (2D Bundle)</span>
              <input
                data-testid="gc3d-config-friction"
                type="number"
                step="0.05"
                min="0"
                value={frictionFactor}
                onChange={(e) => setFrictionFactor(e.target.value)}
                className="ws-input w-full font-mono"
              />
            </label>
          )}
          {!lumped && (
          <>
          <label className="grid gap-1">
            <span className="ws-label">Solver Methodology</span>
            <select
              value={activeSolver}
              onChange={(e) => setActiveSolver(e.target.value)}
              className="ws-select w-full"
            >
              <option value="GC3D">Topology Router — GC3D</option>
              <option value="BRANCH_SCREENING">Topology Router — Branch Screening (Tee / Olet)</option>
            </select>
          </label>
          <p className="m-0 text-[11px] text-slate-400 leading-snug">
            Tee/Olet routes automatically escalate to Branch Screening.
          </p>
          </>
          )}
          <label className="grid gap-1">
            <span className="ws-label">Unit System</span>
            <select
              value={unitSystem}
              onChange={(e) => setUnitSystem(e.target.value)}
              className="ws-select w-full"
            >
              <option value="imperial">Imperial (in, lbf, psi)</option>
              <option value="si">SI (mm, N, MPa)</option>
            </select>
          </label>
        </div>
      </div>

      <div className="ws-card">
        <div className="ws-card-header">
          <span>Process &amp; Material Parameters</span>
          <span className="font-mono text-[11px] text-emerald-300">
            SA: {isSI ? `${(params.Sa_psi * 0.00689476).toFixed(0)} MPa` : `${params.Sa_psi.toFixed(0)} psi`}
          </span>
        </div>
        <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="grid gap-1">
            <span className="ws-label">deltaT ({isSI ? '°C' : '°F'})</span>
            <input
              type="number"
              value={isSI ? Number(((params.deltaT_F * 5) / 9).toFixed(1)) : params.deltaT_F}
              onChange={handleTempChange}
              className="ws-input w-full font-mono"
            />
          </label>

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
    </div>
  );
};
