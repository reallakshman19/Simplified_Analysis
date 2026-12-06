import React from 'react';
import { AlertTriangle, Settings as SettingsIcon } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import {
  DEFAULT_ENGINEERING_SETTINGS,
  REPORT_TIMESTAMP_POLICIES,
  SETTINGS_GROUPS,
  hashEngineeringSettings,
} from '../data/engineeringDefaults/defaults';
import { readFiniteNumber } from '../core/solvers/readFiniteNumber.js';

const fieldGroups = {
  'Project basis': ['projectUnitSystem', 'defaultMaterial', 'allowableStressPsi'],
  'Unit system': ['defaultLengthUnit', 'defaultForceUnit', 'defaultStressUnit'],
  'Pipe database source': ['pipeDataSource'],
  'Material database source': ['materialDataSource'],
  'Rack defaults': ['rackFrictionFactor', 'rackSpacingMargin', 'defaultSpacingFt'],
  'Guided cantilever defaults': ['shortDropLimit_ft', 'defaultInstallTemp_F', 'defaultOperateTemp_F', 'corrosionAllowance_in', 'millTolerance_pct'],
  'MIST/nozzle data source': ['allowPlaceholderLoads'],
  'Report options': ['reportTimestampPolicy'],
  'Benchmark certification status': ['benchmarkCertificationRequired'],
};

function Field({ name, value, onChange }) {
  const isBoolean = typeof value === 'boolean';
  const isRackSpacing = name === 'rackSpacingMargin';
  const isNumber = isRackSpacing || typeof value === 'number';
  const spacing = isRackSpacing ? readFiniteNumber(value) : null;
  const invalidSpacing = isRackSpacing && (spacing == null || spacing < 0);
  const testId = `settings-field-${name}`;
  return (
    <label className="grid gap-1.5 text-xs text-slate-300">
      <span className="ws-label">{isRackSpacing ? 'Rack spacing margin (mm)' : name}</span>
      {name === 'projectUnitSystem' ? (
        <select
          data-testid={testId}
          value={value}
          onChange={(e) => onChange(name, e.target.value)}
          className="ws-select w-full"
        >
          <option value="imperial">Imperial</option>
          <option value="metric">Metric</option>
        </select>
      ) : name === 'defaultMaterial' ? (
        <select
          data-testid={testId}
          value={value ?? 'Carbon Steel'}
          onChange={(e) => onChange(name, e.target.value)}
          className="ws-select w-full"
        >
          <option value="Carbon Steel">Carbon Steel</option>
          <option value="Austenitic Stainless Steel 18 Cr 8 Ni">Austenitic Stainless Steel 18 Cr 8 Ni</option>
        </select>
      ) : name === 'reportTimestampPolicy' ? (
        <select
          data-testid={testId}
          value={REPORT_TIMESTAMP_POLICIES.includes(value) ? value : DEFAULT_ENGINEERING_SETTINGS.reportTimestampPolicy}
          onChange={(e) => onChange(name, e.target.value)}
          className="ws-select w-full"
        >
          {REPORT_TIMESTAMP_POLICIES.map((policy) => (
            <option key={policy} value={policy}>
              {policy}
            </option>
          ))}
        </select>
      ) : isBoolean ? (
        <select
          data-testid={testId}
          value={String(value)}
          onChange={(e) => onChange(name, e.target.value === 'true')}
          className="ws-select w-full"
        >
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      ) : (
        <input
          data-testid={testId}
          value={value ?? ''}
          type={isNumber ? 'number' : 'text'}
          step="any"
          min={isRackSpacing ? 0 : undefined}
          aria-invalid={invalidSpacing}
          onChange={(e) =>
            onChange(
              name,
              isRackSpacing
                ? readFiniteNumber(e.target.value)
                : isNumber
                  ? Number(e.target.value)
                  : e.target.value,
            )
          }
          className="ws-input w-full font-mono"
        />
      )}
      {invalidSpacing && (
        <span role="alert" className="text-red-300 text-[11px]">
          Enter a finite, non-negative clearance in millimeters.
        </span>
      )}
    </label>
  );
}

/** Edit persisted project defaults. Rack clearance is stored in millimeters. */
export const SettingsTab = () => {
  const engineeringDefaults = useAppStore((state) => state.engineeringDefaults) || DEFAULT_ENGINEERING_SETTINGS;
  const setEngineeringDefault = useAppStore((state) => state.setEngineeringDefault);
  const resultsStale = useAppStore((state) => state.resultsStale);

  const contractHash = hashEngineeringSettings(engineeringDefaults);

  return (
    <div className="ws-page custom-scrollbar">
      <div className="max-w-5xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h2 className="m-0 text-lg font-bold text-slate-100 flex items-center gap-2">
              <SettingsIcon size={18} className="text-sky-400" aria-hidden="true" />
              <span>Settings / Defaults</span>
            </h2>
            <p className="m-0 mt-1 text-xs text-slate-300">
              Changing settings marks current results stale/recalculation required.
            </p>
          </div>
          <div data-testid="settings-contract-hash" className="font-mono text-[11px] text-slate-400 bg-[#091020] border border-slate-800 rounded px-2.5 py-1">
            Contract Hash: {contractHash}
          </div>
        </div>

        {resultsStale && (
          <div
            data-testid="settings-results-stale-banner"
            className="rounded-lg bg-amber-950/60 border border-amber-500/70 text-amber-100 px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2"
          >
            <AlertTriangle size={15} className="text-amber-400 shrink-0" aria-hidden="true" />
            <span>Current results are stale. Recalculate before issuing a report.</span>
          </div>
        )}

        <div className="grid gap-3.5">
          {SETTINGS_GROUPS.map((group) => (
            <section key={group} className="ws-card">
              <div className="ws-card-header">
                <span>{group}</span>
              </div>
              <div className="p-4 grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-3">
                {(fieldGroups[group] || []).map((field) => (
                  <Field
                    key={field}
                    name={field}
                    value={engineeringDefaults[field]}
                    onChange={setEngineeringDefault}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};
