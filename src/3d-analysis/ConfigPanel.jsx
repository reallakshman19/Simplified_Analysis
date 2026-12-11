import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAnalysisStore } from './AnalysisStore';
import { CALC_METHODS, FORCE_CONVENTIONS, isLumpedMethod } from '../core/solvers/gc3d/calcMethods.js';
import LoadCaseEditor from './LoadCaseEditor.jsx';
import ProcessParamsCard from './ProcessParamsCard.jsx';
import CodeAllowablesCard from './CodeAllowablesCard.jsx';
import WeightDefaultsPanel from './WeightDefaultsPanel.jsx';

/** Support-load weight defaults: model-wide, so they sit with the other settings (owner 2026-12-11). */
function WeightDefaultsCard() {
  const weightDefaults = useAnalysisStore((s) => s.weightDefaults);
  const setWeightDefaults = useAnalysisStore((s) => s.setWeightDefaults);
  return (
    <div className="ws-card">
      <div className="ws-card-header"><span>Weight defaults (support loads)</span></div>
      <div className="p-2 text-xs text-slate-200 grid grid-cols-2">
        <WeightDefaultsPanel settings={weightDefaults} onChange={setWeightDefaults} />
      </div>
    </div>
  );
}

export const ConfigPanel = ({ compact = false }) => {
  const unitSystem = useAppStore((s) =>
    s.engineeringDefaults.projectUnitSystem === 'metric' ? 'si' : 'imperial',
  );
  const setUnitSystem = (sys) =>
    useAppStore
      .getState()
      .setEngineeringDefault('projectUnitSystem', sys === 'si' ? 'metric' : 'imperial');

  const isSI = unitSystem === 'si';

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

      <LoadCaseEditor isSI={isSI} />

      <ProcessParamsCard isSI={isSI} />
      <CodeAllowablesCard isSI={isSI} />
      <WeightDefaultsCard />
    </div>
  );
};
