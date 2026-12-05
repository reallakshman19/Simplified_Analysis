import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Terminal } from 'lucide-react';
import { useExtendedStore } from '../store/useExtendedStore';

export default function DebugConsole() {
  const { results, nodes, segments } = useExtendedStore();
  const [open, setOpen] = useState(false);

  if (!results || !results.meta) return null;

  const meta = results.meta;

  return (
    <div
      className="absolute bottom-3 right-3 z-20 ws-card overflow-hidden"
      style={{
        width: open ? 390 : 'auto',
        maxWidth: 'calc(100% - 24px)',
        boxShadow: 'var(--ws-shadow-popover)',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="ws-card-header w-full cursor-pointer border-0 text-left"
      >
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-300">
          <Terminal size={12} aria-hidden="true" />
          <span>Verbose Debug Logs</span>
        </span>
        {open ? <ChevronDown size={13} className="text-slate-400" /> : <ChevronUp size={13} className="text-slate-400" />}
      </button>

      {open && (
        <div className="max-h-56 overflow-y-auto p-3 bg-[#020617]/95 font-mono text-[11px] text-sky-300 space-y-1.5 custom-scrollbar">
          <div>{'> '} [GEO] Parsed {nodes.length} nodes, {segments.length} segments.</div>
          <div>
            {'> '} [FILTER] Filtered out {meta.shortDropsIgnored ?? '?'} short drops (≤ {meta.shortDropLimit_ft} ft).
          </div>
          <div className="pt-1">
            <div>{'> '} [DB] Lookups successful:</div>
            <div className="pl-3 text-slate-300">e = {meta.e != null ? meta.e.toFixed(6) : 'N/A'} in/ft</div>
            <div className="pl-3 text-slate-300">
              E = {meta.E != null ? (meta.E / 1000000).toFixed(1) : 'N/A'}M PSI
            </div>
            <div className="pl-3 text-slate-300">I = {meta.I_eff?.toFixed(2) ?? 'N/A'} in^4</div>
            <div className="pl-3 text-slate-300">OD = {meta.OD != null ? meta.OD.toFixed(3) : 'N/A'} in</div>
          </div>
          <div className="pt-1 space-y-1">
            {['X', 'Y', 'Z'].map((axis) => {
              const ax = results.axes[axis];
              return (
                <div key={axis} className="text-slate-200">
                  <div>
                    {'> '} [MATH_{axis}] Δ: {ax.delta?.toFixed(3) ?? 'N/A'} in, B: {ax.bendingLeg ?? 'N/A'} ft
                  </div>
                  <div className="pl-3 text-slate-400">
                    P: {ax.force?.toFixed(0) ?? 'N/A'} lbf | Sb: {ax.stress?.toFixed(0) ?? 'N/A'} /{' '}
                    {ax.maxStress ?? 'N/A'} psi
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
