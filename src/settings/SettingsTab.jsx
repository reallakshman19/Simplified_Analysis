import React from 'react';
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
  'Benchmark certification status': ['benchmarkCertificationRequired']
};

function Field({ name, value, onChange }) {
  const isBoolean = typeof value === 'boolean';
  const isRackSpacing = name === 'rackSpacingMargin';
  const isNumber = isRackSpacing || typeof value === 'number';
  const spacing = isRackSpacing ? readFiniteNumber(value) : null;
  const invalidSpacing = isRackSpacing && (spacing == null || spacing < 0);
  const testId = `settings-field-${name}`;
  return (
    <label style={{ display: 'grid', gap: 6, color: '#cbd5e1', fontSize: 13 }}>
      <span>{isRackSpacing ? 'Rack spacing margin (mm)' : name}</span>
      {name === "projectUnitSystem" ? (
          <select data-testid={testId} value={value} onChange={e => onChange(name, e.target.value)} style={inputStyle}><option value="imperial">Imperial</option><option value="metric">Metric</option></select>
        ) : name === 'defaultMaterial' ? (
        <select data-testid={testId} value={value ?? 'Carbon Steel'} onChange={(e) => onChange(name, e.target.value)} style={inputStyle}>
          <option value="Carbon Steel">Carbon Steel</option>
          <option value="Austenitic Stainless Steel 18 Cr 8 Ni">Austenitic Stainless Steel 18 Cr 8 Ni</option>
        </select>
      ) : name === 'reportTimestampPolicy' ? (
        <select
          data-testid={testId}
          value={REPORT_TIMESTAMP_POLICIES.includes(value) ? value : DEFAULT_ENGINEERING_SETTINGS.reportTimestampPolicy}
          onChange={(e) => onChange(name, e.target.value)}
          style={inputStyle}
        >
          {REPORT_TIMESTAMP_POLICIES.map((policy) => (
            <option key={policy} value={policy}>{policy}</option>
          ))}
        </select>
      ) : isBoolean ? (
        <select data-testid={testId} value={String(value)} onChange={(e) => onChange(name, e.target.value === 'true')} style={inputStyle}>
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      ) : (
        <input data-testid={testId} value={value ?? ''} type={isNumber ? 'number' : 'text'} step="any"
          min={isRackSpacing ? 0 : undefined} aria-invalid={invalidSpacing}
          onChange={(e) => onChange(name, isRackSpacing ? readFiniteNumber(e.target.value) : isNumber ? Number(e.target.value) : e.target.value)} style={inputStyle} />
      )}
      {invalidSpacing && <span role="alert" style={{ color: '#fca5a5' }}>Enter a finite, non-negative clearance in millimeters.</span>}
    </label>
  );
}

const inputStyle = { background: '#0f172a', color: '#f8fafc', border: '1px solid #334155', borderRadius: 8, padding: 8 };

/** Edit persisted project defaults. Rack clearance is stored in millimeters. */
export const SettingsTab = () => {
  const engineeringDefaults = useAppStore((state) => state.engineeringDefaults) || DEFAULT_ENGINEERING_SETTINGS;
  const setEngineeringDefault = useAppStore((state) => state.setEngineeringDefault);
  const resultsStale = useAppStore((state) => state.resultsStale);

  const contractHash = hashEngineeringSettings(engineeringDefaults);

  return (
    <div style={{ padding: 24, color: '#fff', overflow: 'auto', height: '100%' }}>
      <h2 style={{ marginTop: 0 }}>Settings / Defaults</h2>
      <p style={{ color: '#cbd5e1' }}>Changing settings marks current results stale/recalculation required.</p>
      <div data-testid="settings-contract-hash" style={{ color: '#94a3b8', fontSize: 12, marginBottom: 16 }}>
        Contract Hash: {contractHash}
      </div>
      {resultsStale && <div data-testid="settings-results-stale-banner" style={{ background: '#422006', border: '1px solid #f59e0b', color: '#fde68a', borderRadius: 10, padding: 12, marginBottom: 16 }}>Current results are stale. Recalculate before issuing a report.</div>}
      <div style={{ display: 'grid', gap: 18 }}>
        {SETTINGS_GROUPS.map((group) => (
          <section key={group} style={{ background: '#111827', border: '1px solid #334155', borderRadius: 12, padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>{group}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12 }}>
              {(fieldGroups[group] || []).map((field) => (
                <Field key={field} name={field} value={engineeringDefaults[field]} onChange={setEngineeringDefault} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
