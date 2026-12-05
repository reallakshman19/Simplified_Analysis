import React from 'react';
import { Play, Plus, Ruler } from 'lucide-react';
import { usePipeRackStore } from '../store/usePipeRackStore';
import { solvePipeRack } from '../solver/PipeRackSolver';
import { publishActiveReportContext } from '../../reporting/publishActiveReportContext.js';
import { useExtendedStore } from '../../calc-extended/store/useExtendedStore';
import {
  pipeSolverReportInput,
  usePipeSolverMockSession,
  usePipeSolverSettings,
} from '../../calc-extended/store/usePipeSolverMockSession.js';
import { getUnitLabel, formatUnit, MetricToImperial } from '../../calc-extended/utils/units';

export default function RackInputsDock() {
  const {
    globalSettings,
    lines,
    updateGlobalSetting,
    updateLine,
    addLine,
    removeLine,
    setResults,
    toggleSectionCreator,
  } = usePipeRackStore();
  const methodology = useExtendedStore((state) => state.methodology);
  const globalInputs = useExtendedStore((state) => state.inputs);
  const fixture = usePipeSolverMockSession((state) => (state.subtab === 'piperack' ? state.fixture : null));
  const engineeringDefaults = usePipeSolverSettings();
  const unitSystem = engineeringDefaults.projectUnitSystem === 'metric' ? 'Metric' : 'Imperial';

  const handleRun = () => {
    const inputs = {
      ...(fixture ? fixture.inputs.globalInputs : globalInputs),
      frictionFactor: globalSettings.frictionFactor ?? engineeringDefaults.rackFrictionFactor,
    };
    const rackSettings = fixture
      ? { ...globalSettings }
      : {
          allowableStressPsi: globalSettings.allowableStressPsi ?? engineeringDefaults.allowableStressPsi,
          defaultSpacingFt: globalSettings.defaultSpacingFt ?? engineeringDefaults.defaultSpacingFt,
          ...globalSettings,
        };
    const res = solvePipeRack(lines, rackSettings, methodology, inputs);
    setResults(res);
    publishActiveReportContext({
      moduleId: 'piperack-expansion-loop',
      title: 'Pipe Rack Screening Calculation Report',
      input: pipeSolverReportInput(
        { lines, globalSettings: rackSettings, methodology, globalInputs: inputs },
        fixture,
      ),
      result: res,
      settings: engineeringDefaults,
      benchmarkStatus: fixture ? 'MOCK_LOADED' : 'NOT_RUN',
    });
  };

  const rowCls = 'flex justify-between items-center gap-2 text-xs text-slate-300';
  const numCls = 'ws-input w-20 py-1 px-1.5 font-mono text-xs';

  return (
    <div className="p-3.5 flex flex-col gap-3 min-h-full">
      <div className="ws-card p-3 space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-1.5">
          Global Rack Parameters
        </div>

        <div className={rowCls}>
          <span>Anchor Dist ({getUnitLabel(unitSystem, 'length')}):</span>
          <input
            type="number"
            className={numCls}
            value={
              unitSystem === 'Imperial'
                ? globalSettings.anchorDistanceFt
                : formatUnit(unitSystem, 'length', globalSettings.anchorDistanceFt, 2)
            }
            onChange={(e) =>
              updateGlobalSetting(
                'anchorDistanceFt',
                unitSystem === 'Imperial'
                  ? Number(e.target.value)
                  : MetricToImperial.m_to_ft(Number(e.target.value)),
              )
            }
          />
        </div>

        <div className={rowCls}>
          <span>Spacing Step ({getUnitLabel(unitSystem, 'length')}):</span>
          <input
            type="number"
            className={numCls}
            value={
              unitSystem === 'Imperial'
                ? globalSettings.defaultSpacingFt
                : formatUnit(unitSystem, 'length', globalSettings.defaultSpacingFt, 2)
            }
            onChange={(e) =>
              updateGlobalSetting(
                'defaultSpacingFt',
                unitSystem === 'Imperial'
                  ? Number(e.target.value)
                  : MetricToImperial.m_to_ft(Number(e.target.value)),
              )
            }
          />
        </div>

        <div className={rowCls}>
          <span>Allow Stress ({getUnitLabel(unitSystem, 'pressure')}):</span>
          <input
            type="number"
            className={numCls}
            value={
              unitSystem === 'Imperial'
                ? globalSettings.allowableStressPsi
                : formatUnit(unitSystem, 'pressure', globalSettings.allowableStressPsi, 2)
            }
            onChange={(e) =>
              updateGlobalSetting(
                'allowableStressPsi',
                unitSystem === 'Imperial'
                  ? Number(e.target.value)
                  : MetricToImperial.MPa_to_psi(Number(e.target.value)),
              )
            }
          />
        </div>

        <div className={rowCls}>
          <span>Expansion Factor:</span>
          <select
            aria-label="Expansion Factor"
            className="ws-select w-28 py-1 px-1.5 font-mono text-xs"
            value={String(globalSettings.expansionLengthFactor ?? 0.5)}
            onChange={(e) => updateGlobalSetting('expansionLengthFactor', Number(e.target.value))}
          >
            <option value="0.5">0.50 (L/2)</option>
            <option value={String(2 / 3)}>0.67 (2L/3)</option>
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 pt-1">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
          Piping Lines ({lines.length})
        </span>
        <button type="button" onClick={addLine} className="ws-btn ws-btn-sm ws-btn-primary">
          <Plus size={12} aria-hidden="true" />
          <span>+ Add</span>
        </button>
      </div>

      <div className="space-y-2.5">
        {lines.map((line) => (
          <div
            key={line.id}
            className="ws-card p-2.5 text-[11px] flex flex-col gap-2"
            style={{ borderLeft: `4px solid ${line.color || '#38bdf8'}` }}
          >
            <div className="flex justify-between items-center font-bold text-slate-100">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={line.color || '#38bdf8'}
                  onChange={(e) => updateLine(line.id, 'color', e.target.value)}
                  className="w-5 h-5 p-0 border-0 cursor-pointer bg-transparent rounded"
                />
                <span className="font-mono">Line {line.id}</span>
              </div>
              <button
                type="button"
                onClick={() => removeLine(line.id)}
                title={`Remove Line ${line.id}`}
                className="ws-btn ws-btn-sm ws-btn-ghost text-red-400 hover:text-red-300 px-1.5 py-0.5 font-mono"
              >
                X
              </button>
            </div>

            <div className="grid grid-cols-2 gap-x-2.5 gap-y-1.5 text-slate-300">
              <div className="flex justify-between items-center gap-1">
                <span>Size (NPS):</span>
                <input
                  type="number"
                  className="ws-input w-14 py-0.5 px-1.5 font-mono text-[11px]"
                  value={line.sizeNps}
                  onChange={(e) => updateLine(line.id, 'sizeNps', Number(e.target.value))}
                />
              </div>

              <div className="flex justify-between items-center gap-1">
                <span>Include Flange:</span>
                <input
                  type="checkbox"
                  className="accent-blue-500 cursor-pointer"
                  checked={line.hasFlange !== false}
                  onChange={(e) => updateLine(line.id, 'hasFlange', e.target.checked)}
                />
              </div>

              <div className="flex justify-between items-center gap-1">
                <span>Service:</span>
                <select
                  className="ws-select w-20 py-0.5 px-1 text-[10px]"
                  value={line.service}
                  onChange={(e) => updateLine(line.id, 'service', e.target.value)}
                >
                  <option value="Process">Process</option>
                  <option value="Process-Liquid">Proc-Liq</option>
                  <option value="Process-Gas">Proc-Gas</option>
                  <option value="Utilities">Utils</option>
                  <option value="Flare">Flare</option>
                </select>
              </div>

              <div className="flex justify-between items-center gap-1">
                <span>Guide (mm):</span>
                <input
                  type="number"
                  step="1"
                  className="ws-input w-14 py-0.5 px-1.5 font-mono text-[11px]"
                  value={line.guide_mm ?? 50}
                  onChange={(e) => updateLine(line.id, 'guide_mm', Number(e.target.value))}
                />
              </div>

              <div className="flex justify-between items-center gap-1">
                <span>Material:</span>
                <select
                  className="ws-select w-20 py-0.5 px-1 text-[10px]"
                  value={line.material}
                  onChange={(e) => updateLine(line.id, 'material', e.target.value)}
                >
                  <option value="Carbon Steel">CS</option>
                  <option value="Austenitic Stainless Steel 18 Cr 8 Ni">SS</option>
                </select>
              </div>

              <div className="flex justify-between items-center gap-1">
                <span>Stagger:</span>
                <input
                  type="checkbox"
                  title="Stagger"
                  className="accent-blue-500 cursor-pointer"
                  checked={line.stagger !== false}
                  onChange={(e) => updateLine(line.id, 'stagger', e.target.checked)}
                />
              </div>

              <div className="flex justify-between items-center gap-1">
                <span>Operate ({getUnitLabel(unitSystem, 'temp')}):</span>
                <input
                  aria-label={`Operating temperature ${line.id}`}
                  data-testid={`rack-operating-temp-${line.id}`}
                  type="number"
                  className="ws-input w-14 py-0.5 px-1.5 font-mono text-[11px]"
                  value={
                    unitSystem === 'Imperial'
                      ? line.tOperate
                      : formatUnit(unitSystem, 'temp', line.tOperate, 1)
                  }
                  onChange={(e) =>
                    updateLine(
                      line.id,
                      'tOperate',
                      unitSystem === 'Imperial'
                        ? Number(e.target.value)
                        : MetricToImperial.C_to_F(Number(e.target.value)),
                    )
                  }
                />
              </div>

              <div className="flex justify-between items-center gap-1"><span>Install ({getUnitLabel(unitSystem,'temp')}):</span><input type="number" className="ws-input w-14" value={unitSystem==='Imperial'?(line.tInstall??globalSettings.tInstall??engineeringDefaults.defaultInstallTemp_F):formatUnit(unitSystem,'temp',line.tInstall??globalSettings.tInstall??engineeringDefaults.defaultInstallTemp_F,1)} onChange={e=>updateLine(line.id,'tInstall',unitSystem==='Imperial'?Number(e.target.value):MetricToImperial.C_to_F(Number(e.target.value)))}/></div>
              <div className="flex justify-between items-center gap-1"><span>Schedule:</span><input className="ws-input w-14" value={line.schedule??'40'} onChange={e=>updateLine(line.id,'schedule',e.target.value)}/></div>
              <div className="flex justify-between items-center gap-1">
                <span>Insulation (mm):</span>
                <input
                  type="number"
                  className="ws-input w-14 py-0.5 px-1.5 font-mono text-[11px]"
                  value={line.insulationThk || 0}
                  onChange={(e) => updateLine(line.id, 'insulationThk', Number(e.target.value))}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2 mt-auto pt-2">
        <button
          type="button"
          onClick={() => toggleSectionCreator(true)}
          className="ws-btn w-full py-2 bg-violet-700 hover:bg-violet-600 border-violet-500 text-violet-50 font-bold"
        >
          <Ruler size={14} aria-hidden="true" />
          <span>Design Pipe Rack Section</span>
        </button>
        <button
          type="button"
          data-testid="run-pipe-rack-calculation"
          onClick={handleRun}
          className="ws-btn ws-btn-success w-full py-2 font-bold"
        >
          <Play size={13} aria-hidden="true" />
          <span>Run Loop Nesting</span>
        </button>
      </div>
    </div>
  );
}
