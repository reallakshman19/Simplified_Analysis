/**
 * Display the app version and session log, with a local Markdown download.
 */

import React, { useState } from 'react';
import { Download, RefreshCw, Terminal, Wrench } from 'lucide-react';
import { VERSION_STRING } from './version';
import { downloadSessionLog, sessionLog, snapshotSessionLog } from '../utils/logger';

const getLevelColor = (level) => {
  if (level === 'error') return '#f87171';
  if (level === 'warn') return '#fbbf24';
  if (level === 'info') return '#60a5fa';
  return '#94a3b8';
};

const renderLogData = (data) => {
  if (!data) return null;

  if (typeof data === 'object' && data !== null) {
    if (Array.isArray(data)) {
      return (
        <div className="mt-2 p-2 rounded bg-[#0f172a] border border-slate-800 text-[11px]">
          <div className="text-slate-400 text-[10px] uppercase mb-1">[Array — {data.length} items]</div>
          {data.map((item, idx) => (
            <div
              key={idx}
              className={`py-0.5 ${idx < data.length - 1 ? 'border-b border-dashed border-slate-700' : ''}`}
            >
              <span className="text-sky-400">[{idx}]</span> {JSON.stringify(item)}
            </div>
          ))}
        </div>
      );
    }
    if (data.segments || data.plane || data.name) {
      return (
        <div className="mt-2 p-2 rounded bg-[#0f172a] border border-slate-800 text-[11px]">
          <div className="grid grid-cols-[120px_1fr] gap-1 mb-2">
            <span className="text-slate-400">Batch Name:</span>
            <span className="text-slate-200">{data.name}</span>
            <span className="text-slate-400">Target Plane:</span>
            <span className="text-slate-200">{data.plane}</span>
            <span className="text-slate-400">Segment Count:</span>
            <span className="text-slate-200">{data.segments?.length}</span>
          </div>
          {data.segments && data.segments.length > 0 && (
            <table className="ws-table text-[11px]">
              <thead>
                <tr>
                  <th className="ws-th">ID</th>
                  <th className="ws-th">Start (x,y,z)</th>
                  <th className="ws-th">End (x,y,z)</th>
                </tr>
              </thead>
              <tbody>
                {data.segments.slice(0, 5).map((seg) => (
                  <tr key={seg.id}>
                    <td className="ws-td text-sky-400 font-mono">{seg.id}</td>
                    <td className="ws-td font-mono">
                      [{seg.start2D?.[0]?.toFixed(1)}, {seg.start2D?.[1]?.toFixed(1)}, {seg.start2D?.[2]?.toFixed(1)}]
                    </td>
                    <td className="ws-td font-mono">
                      [{seg.end2D?.[0]?.toFixed(1)}, {seg.end2D?.[1]?.toFixed(1)}, {seg.end2D?.[2]?.toFixed(1)}]
                    </td>
                  </tr>
                ))}
                {data.segments.length > 5 && (
                  <tr>
                    <td colSpan="3" className="ws-td text-center text-slate-500 italic">
                      ... +{data.segments.length - 5} more segments
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      );
    }
  }

  return (
    <div className="text-slate-400 ml-4 whitespace-pre-wrap break-all font-mono text-[11px]">
      {JSON.stringify(data, null, 2)}
    </div>
  );
};

export function ConfigTab() {
  const [, setTick] = useState(0);
  const entries = snapshotSessionLog(sessionLog);

  return (
    <div className="ws-page custom-scrollbar">
      <div className="max-w-4xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="m-0 text-lg font-bold text-slate-100 flex items-center gap-2">
            <Wrench size={18} className="text-sky-400" aria-hidden="true" />
            <span>Configuration &amp; Session Diagnostics</span>
          </h2>
        </div>

        <section className="ws-card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
            Application
          </div>
          <div className="text-sm font-semibold text-slate-100">
            Simplified Calc Suite <span className="font-mono text-xs text-slate-400 ml-2">{VERSION_STRING}</span>
          </div>
        </section>

        <section className="ws-card">
          <div className="ws-card-header">
            <span className="flex items-center gap-1.5">
              <Terminal size={14} className="text-sky-400" aria-hidden="true" />
              <span>Session Log — {entries.length} entries</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="ws-btn ws-btn-sm"
                onClick={() => setTick((t) => t + 1)}
              >
                <RefreshCw size={12} aria-hidden="true" />
                <span>Refresh Log</span>
              </button>
              <button
                type="button"
                className="ws-btn ws-btn-sm ws-btn-primary"
                onClick={downloadSessionLog}
              >
                <Download size={12} aria-hidden="true" />
                <span>Download Log</span>
              </button>
            </div>
          </div>

          <div className="p-3 bg-[#091020] max-h-[420px] overflow-y-auto font-mono text-xs custom-scrollbar">
            {entries.length === 0 && (
              <span className="text-slate-400">No log entries yet. Run a calculation to see logs here.</span>
            )}
            {entries.map((e, i) => (
              <div key={i} className="border-b border-slate-800/80 py-1.5">
                <span className="text-slate-500 mr-2">
                  {typeof e.ts === 'string' && e.ts.includes('T') ? e.ts.slice(11, 19) : e.ts}
                </span>
                <span className="mr-2 font-bold" style={{ color: getLevelColor(e.level) }}>
                  [{e.level.toUpperCase()}]
                </span>
                <span className="text-indigo-400 mr-2">[{e.context}]</span>
                <span className="text-slate-200">{e.message}</span>
                {e.data && renderLogData(e.data)}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
