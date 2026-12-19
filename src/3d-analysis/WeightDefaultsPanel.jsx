import React, { useState } from 'react';
import { VALVE_WEIGHT_TYPES, FLANGE_WEIGHT_TYPES } from './solvers/weightDefaults.js';

const RATINGS = [150, 300, 600, 900, 1500, 2500];

/**
 * Weight defaults for support loads: what fills a missing value, and the list of
 * every value that was filled, so the user can see each one and change it.
 * The inputs sit in Params (a model-wide setting); `usedOnly` shows only the list of values the
 * last run filled in, next to the support loads (owner request 2026-12-11).
 */
export default function WeightDefaultsPanel({ settings, onChange, defaultsUsed = [], usedOnly = false }) {
  const [open, setOpen] = useState(false);
  const set = (patch) => onChange({ ...settings, ...patch });
  const stop = (e) => e.stopPropagation();
  const usedList = settings.enabled && defaultsUsed.length > 0 && (
        <div>
          <button type="button" className="text-[11px] text-amber-300 underline" onClick={() => setOpen((v) => !v)}>
            {defaultsUsed.length} default value{defaultsUsed.length === 1 ? '' : 's'} used — {open ? 'hide' : 'show'}
          </button>
          {open && (
            <div data-testid="3d-simplified-weight-defaults-used" className="ws-table-wrap max-h-40 mt-1">
              <table className="ws-table">
                <thead><tr><th className="ws-th">Segment</th><th className="ws-th">Value</th><th className="ws-th">From</th></tr></thead>
                <tbody>
                  {defaultsUsed.map((d) => (
                    <tr key={`${d.segmentId}-${d.field}`}>
                      <td className="ws-td font-mono">{d.segmentId}</td>
                      <td className="ws-td">{d.field}: {d.value} {d.unit}</td>
                      <td className="ws-td text-slate-400">{d.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      );
  if (usedOnly) return usedList ? <div className="col-span-2" onClick={stop}>{usedList}</div> : null;
  return (
    <div data-testid="3d-simplified-weight-defaults" className="col-span-2 rounded border border-slate-700/60 p-2 space-y-1.5" onClick={stop}>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          data-testid="3d-simplified-weight-defaults-enabled"
          checked={settings.enabled}
          onChange={(e) => set({ enabled: e.target.checked })}
        />
        <span>Fill missing weight inputs with defaults</span>
      </label>
      {settings.enabled && (
        <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
          <label className="flex items-center gap-1">
            <span className="text-slate-400">Fluid kg/m³</span>
            <input
              type="number"
              min="0"
              data-testid="3d-simplified-weight-defaults-fluid"
              className="ws-input w-20 py-0.5 px-1 text-xs"
              value={settings.fluidDensity_kg_m3}
              onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 0) set({ fluidDensity_kg_m3: v }); }}
            />
          </label>
          <label className="flex items-center gap-1">
            <span className="text-slate-400">Class</span>
            <select className="ws-select py-0.5 px-1 text-xs" value={settings.ratingClass} onChange={(e) => set({ ratingClass: Number(e.target.value) })}>
              {RATINGS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <label className="col-span-2 flex items-center gap-1">
            <span className="text-slate-400">Valve</span>
            <select data-testid="3d-simplified-weight-defaults-valve" className="ws-select flex-1 py-0.5 px-1 text-xs" value={settings.valveType} onChange={(e) => set({ valveType: e.target.value })}>
              {VALVE_WEIGHT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="col-span-2 flex items-center gap-1">
            <span className="text-slate-400">Flange</span>
            <select className="ws-select flex-1 py-0.5 px-1 text-xs" value={settings.flangeType} onChange={(e) => set({ flangeType: e.target.value })}>
              {FLANGE_WEIGHT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="col-span-2 flex items-center gap-2" title="Bolts and nuts from PCD's flange tables. Two mating flanges carry half a set each; a flange on a valve or equipment carries the full set. Weights you entered are not changed.">
            <input
              type="checkbox"
              data-testid="3d-simplified-weight-defaults-bolts"
              checked={Boolean(settings.addBoltWeights)}
              onChange={(e) => set({ addBoltWeights: e.target.checked })}
            />
            <span>Add bolt weights <span className="text-slate-500">(weld-neck and blind flanges)</span></span>
          </label>
          <span className="col-span-2 text-[10px] text-slate-500">
            Used only where a value is missing; your own entries are kept. Class applies where the line has none.
          </span>
        </div>
      )}
    </div>
  );
}
