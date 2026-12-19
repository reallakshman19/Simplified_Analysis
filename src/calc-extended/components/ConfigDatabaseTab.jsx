import React, { useEffect, useState } from 'react';
import { Database, Sliders } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { usePipeSolverMockSession } from '../store/usePipeSolverMockSession.js';
import { projectDisplayUnit } from '../utils/units';

// Import JSON DBs
import expansionCoeffs from '../db/expansion_coefficients.json' with { type: 'json' };
import modulusElasticity from '../db/modulus_elasticity.json' with { type: 'json' };
import { PIPE_SECTIONS_IN as pipeProps } from '../../core/pcd/pipeCatalog.js';
import flangeRatings from '../db/flange_ratings.json' with { type: 'json' };
import designStress from '../db/design_stress.json' with { type: 'json' };
import gasketDimensions from '../db/gasket_dimensions.json' with { type: 'json' };

export default function ConfigDatabaseTab() {
  const projectUnit = useAppStore((state) => projectDisplayUnit(state.engineeringDefaults.projectUnitSystem));
  const fixture = usePipeSolverMockSession((state) => (state.subtab === 'config' ? state.fixture : null));
  const [mockUnit, setMockUnit] = useState('Imperial');
  const [activeDb, setActiveDb] = useState('pipe_properties');

  useEffect(() => {
    if (!fixture) return;
    setMockUnit(projectDisplayUnit(fixture.inputs.units));
    setActiveDb(fixture.inputs.database);
  }, [fixture]);

  const unitSystem = fixture ? mockUnit : projectUnit;
  const toggleUnitSystem = (unit) => {
    if (fixture) setMockUnit(unit);
    else useAppStore.getState().setEngineeringDefault('projectUnitSystem', unit.toLowerCase());
  };

  const sections = fixture
    ? pipeProps.filter(
        (row) => row.nominal_size === fixture.inputs.pipe.pipeSize && row.schedule === fixture.inputs.pipe.schedule,
      )
    : pipeProps;

  return (
    <div className="ws-page custom-scrollbar flex flex-col gap-4">
      <section className="ws-card shrink-0">
        <div className="ws-card-header">
          <span className="flex items-center gap-1.5">
            <Sliders size={14} className="text-sky-400" aria-hidden="true" />
            <span>Global Configuration</span>
          </span>
        </div>
        <div className="p-4 flex flex-wrap items-center gap-4 text-xs">
          <span className="text-slate-300 font-semibold">Unit System:</span>
          <select
            aria-label="Unit System"
            data-testid="pipe-solver-config-unit"
            value={unitSystem}
            onChange={(e) => toggleUnitSystem(e.target.value)}
            className="ws-select"
          >
            <option value="Imperial">Imperial (in, lbs, PSI, °F)</option>
            <option value="Metric">Metric (mm, N, MPa, °C)</option>
          </select>
          <span className="text-amber-300 text-xs">
            Note: The solver engine inherently calculates in Imperial. Setting to Metric uses pre/post processors.
          </span>
        </div>
      </section>

      <section className="ws-card flex-1 min-h-0 flex flex-col">
        <div className="ws-card-header">
          <span className="flex items-center gap-1.5">
            <Database size={14} className="text-sky-400" aria-hidden="true" />
            <span>Database Viewer</span>
          </span>
        </div>

        <div className="p-4 flex-1 min-h-0 flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5 shrink-0">
            {['pipe_properties', 'expansion_coefficients', 'modulus_elasticity', 'flange_ratings', 'gasket_dimensions', 'design_stress'].map(
              (db) => (
                <button
                  key={db}
                  type="button"
                  onClick={() => setActiveDb(db)}
                  className={`ws-btn ws-btn-sm font-mono ${activeDb === db ? 'ws-btn-primary' : ''}`}
                >
                  {db}.json
                </button>
              ),
            )}
          </div>

          <div className="ws-table-wrap flex-1 min-h-0 p-3 bg-[#020617] custom-scrollbar">
            {activeDb === 'pipe_properties' && (
              <table className="ws-table">
                <thead>
                  <tr>
                    <th className="ws-th">NPS</th>
                    <th className="ws-th">Schedule</th>
                    <th className="ws-th">OD (in)</th>
                    <th className="ws-th">Thickness (in)</th>
                    <th className="ws-th">Area (sq in)</th>
                    <th className="ws-th">Moment of Inertia (in^4)</th>
                  </tr>
                </thead>
                <tbody>
                  {sections.map((p, i) => (
                    <tr key={i} className="hover:bg-slate-800/40">
                      <td className="ws-td font-mono">{p.nominal_size}</td>
                      <td className="ws-td font-mono">{p.schedule}</td>
                      <td className="ws-td font-mono">{p.OD.toFixed(3)}</td>
                      <td className="ws-td font-mono">{p.t.toFixed(3)}</td>
                      <td className="ws-td font-mono">{p.Am.toFixed(2)}</td>
                      <td className="ws-td font-mono">{p.I.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeDb === 'expansion_coefficients' && (
              <div className="space-y-5">
                {expansionCoeffs.map((mat) => (
                  <div key={mat.material}>
                    <div className="text-sky-300 font-bold text-xs mb-2">{mat.material}</div>
                    <table className="ws-table">
                      <thead>
                        <tr>
                          <th className="ws-th">Temp (°F)</th>
                          <th className="ws-th">Expansion (in/100ft)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mat.data.map((d, i) => (
                          <tr key={i}>
                            <td className="ws-td font-mono">{d.temp_F}</td>
                            <td className="ws-td font-mono">{d.expansion_in_per_100ft.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}

            {activeDb === 'modulus_elasticity' && (
              <div className="space-y-5">
                <p className="m-0 text-xs text-slate-400">
                  Values shown and multiplied by 10⁶ psi are in Mpsi (ASME B31.3 Table C-6; legacy JSON key name <code className="text-slate-300">modulus_ksi</code>).
                </p>
                {modulusElasticity.map((mat) => (
                  <div key={mat.material}>
                    <div className="text-sky-300 font-bold text-xs mb-2">{mat.material}</div>
                    <table className="ws-table">
                      <thead>
                        <tr>
                          <th className="ws-th">Temp (°F)</th>
                          <th className="ws-th">Modulus (Mpsi)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mat.data.map((d, i) => (
                          <tr key={i}>
                            <td className="ws-td font-mono">{d.temp_F}</td>
                            <td className="ws-td font-mono">{d.modulus_ksi.toFixed(1)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}

            {activeDb === 'flange_ratings' && (
              <div className="space-y-5">
                {flangeRatings.map((group) => (
                  <div key={group.material_group} className="space-y-3">
                    <div className="text-violet-300 font-bold text-xs">{group.material_group}</div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {group.data.map((cl) => (
                        <div key={cl.class} className="ws-card">
                          <div className="ws-card-header">Class {cl.class}#</div>
                          <table className="ws-table">
                            <thead>
                              <tr>
                                <th className="ws-th">Temp (°F)</th>
                                <th className="ws-th">Max Pressure (PSI)</th>
                              </tr>
                            </thead>
                            <tbody>
                              {cl.ratings.map((r, i) => (
                                <tr key={i}>
                                  <td className="ws-td font-mono">{r.temp_F}</td>
                                  <td className="ws-td font-mono">{r.psi}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeDb === 'design_stress' && (
              <table className="ws-table">
                <thead>
                  <tr>
                    <th className="ws-th">Material</th>
                    <th className="ws-th">Allowable Stress &apos;f&apos; (PSI)</th>
                  </tr>
                </thead>
                <tbody>
                  {designStress.map((s, i) => (
                    <tr key={i}>
                      <td className="ws-td">{s.material}</td>
                      <td className="ws-td font-mono">{s.f_psi}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeDb === 'gasket_dimensions' && (
              <table className="ws-table">
                <thead>
                  <tr>
                    <th className="ws-th">Nominal Size (NPS)</th>
                    <th className="ws-th">Flange Class (#)</th>
                    <th className="ws-th">Gasket</th>
                    <th className="ws-th">Gasket Reaction Diameter G (in, ASME VIII-1 App 2)</th>
                    <th className="ws-th">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {gasketDimensions.map((g, i) => (
                    <tr key={i}>
                      <td className="ws-td font-mono">{g.nominal_size}</td>
                      <td className="ws-td font-mono">{g.class}</td>
                      <td className="ws-td">{g.gasket ?? '—'}</td>
                      <td className="ws-td font-mono">{g.G_in.toFixed(4)}</td>
                      <td className="ws-td text-slate-400">{g.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
