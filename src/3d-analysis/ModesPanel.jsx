import { ModeNotice } from './advanced/ModeNotice.jsx';
import React from 'react';
import { ChevronDown } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';

const num = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');
const AXES = ['X', 'Y', 'Z'];

/** A number typed in the card: committed on blur or Enter; anything not positive is ignored. */
function Setting({ testId, label, title, value, onCommit }) {
  const commit = (e) => {
    const v = Number(e.target.value);
    if (Number.isFinite(v) && v > 0 && v !== value) onCommit(v);
    else e.target.value = value;
  };
  return (
    <label className="flex items-center gap-1 text-slate-400" title={title}>{label}
      <input key={value} data-testid={testId} type="number" step="any" defaultValue={value}
        className="ws-input w-14 py-0 px-1 text-[11px] font-mono" onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />
    </label>
  );
}

/**
 * Modes (PCD), step S10 (Advanced): PCD's linear modes on the 3D Calc model, run on request in
 * the worker. Frequency, period, effective mass % per axis and the running total. A mode below
 * the low-frequency limit (4 Hz unless the project sets another) is flagged.
 */
export default function ModesPanel() {
  const result = useAnalysisStore((s) => s.modesResult);
  const settings = useAnalysisStore((s) => s.modes);
  const setModes = useAnalysisStore((s) => s.setModes);
  const runModes = useAnalysisStore((s) => s.runModes);
  const revision = useAnalysisStore((s) => s.analysisRevision);
  const hasModel = useAnalysisStore((s) => s.segments.length > 0);
  const changed = result && !result.pending && result.revision !== revision;
  return (
    <details data-testid="3d-simplified-modes-card" className="ws-card">
      <summary className="ws-card-header cursor-pointer select-none list-none">
        <span className="text-slate-300">Advanced: Modes (PCD)</span>
        <ChevronDown size={13} className="text-slate-400" />
      </summary>
      <div className="p-3 space-y-2 text-[11px]">
        <ModeNotice />
        <div className="flex flex-wrap items-center gap-2">
          <Setting testId="3d-simplified-modes-count" label="Modes" title="How many modes to find (1 to 50)" value={settings.count} onCommit={(v) => setModes({ count: v })} />
          <Setting testId="3d-simplified-modes-limit" label="Flag below (Hz)" title="A mode below this frequency is flagged; 4 Hz unless your project sets another" value={settings.lowFrequencyHz} onCommit={(v) => setModes({ lowFrequencyHz: v })} />
          <button type="button" data-testid="3d-simplified-modes-run" className="ws-btn ws-btn-sm" disabled={!hasModel || result?.pending} onClick={() => runModes()}>Run modes</button>
          {result?.pending && <span data-testid="3d-simplified-modes-running" className="text-sky-300">Running…</span>}
          {changed && <span data-testid="3d-simplified-modes-stale" className="text-amber-300">The model has changed since this run.</span>}
        </div>
        {result && !result.pending && result.modes.length > 0 && (
          <div className="ws-table-wrap max-h-60">
            <table data-testid="3d-simplified-modes-table" className="ws-table">
              <thead>
                <tr>
                  <th className="ws-th">Mode</th><th className="ws-th">f (Hz)</th><th className="ws-th">T (s)</th>
                  {AXES.map((a) => <th key={a} className="ws-th" title={`Effective mass in ${a}, % of the total mass`}>{a} %</th>)}
                  {AXES.map((a) => <th key={`c${a}`} className="ws-th" title={`Running total of the effective mass in ${a}`}>Σ{a} %</th>)}
                </tr>
              </thead>
              <tbody>
                {result.modes.map((m) => (
                  <tr key={m.mode} data-testid={`3d-simplified-mode-${m.mode}`} className={m.low ? 'text-amber-300' : ''}>
                    <td className="ws-td">{m.mode}</td>
                    <td className="ws-td font-mono">{num(m.frequencyHz, 3)}</td>
                    <td className="ws-td font-mono">{num(m.periodSec, 4)}</td>
                    {AXES.map((a) => <td key={a} className="ws-td font-mono">{num(m.effectiveMassPct[a], 1)}</td>)}
                    {AXES.map((a) => <td key={`c${a}`} className="ws-td font-mono">{num(m.cumulativePct[a], 1)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {result && !result.pending && (
          <ul data-testid="3d-simplified-modes-notes" className="space-y-0.5 text-slate-400">
            {Number.isFinite(result.totalMassKg) && <li>Total mass {num(result.totalMassKg, 1)} kg.</li>}
            {(result.warnings || []).slice(0, 4).map((w) => <li key={w} className={w.includes(' Hz:') ? 'text-amber-300' : ''}>{w}</li>)}
            {(result.notes || []).slice(0, 2).map((n) => <li key={n}>{n}</li>)}
          </ul>
        )}
      </div>
    </details>
  );
}
