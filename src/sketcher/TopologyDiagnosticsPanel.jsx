import React from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { StatusBadge } from '../ui';

export default function TopologyDiagnosticsPanel({ diagnostics, lastCommand, summary, onClose }) {
  if (!diagnostics && !lastCommand) return null;

  const errorCount = summary?.errorCount ?? (diagnostics || []).filter((d) => d.severity === 'error').length;
  const warnCount = summary?.warningCount ?? (diagnostics || []).filter((d) => d.severity === 'warn').length;
  const status = errorCount > 0 ? 'ISSUES FOUND' : warnCount > 0 ? 'REVIEW' : 'PASSED';

  return (
    <div
      data-testid="topology-diagnostics-panel"
      className="ws-card text-xs text-slate-200 max-w-lg w-full"
      style={{ boxShadow: 'var(--ws-shadow-popover)' }}
    >
      <div className="ws-card-header">
        <strong data-testid="topology-diagnostics-summary" className="flex items-center gap-2 min-w-0 flex-wrap">
          {status === 'PASSED' ? (
            <CheckCircle2 size={14} className="text-emerald-400 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">
            {lastCommand && <span>{lastCommand} — </span>}
            <span>{status}</span>
          </span>
          <StatusBadge
            status={errorCount > 0 ? 'FAILED' : warnCount > 0 ? 'REVIEW' : 'PASSED'}
            label={status}
          />
          {summary && (
            <span className="font-mono text-[10.5px] font-normal text-slate-400">
              Nodes: {summary.nodeCount} | Segs: {summary.segmentCount} | Errors: {errorCount} | Warnings: {warnCount}
            </span>
          )}
        </strong>
        {onClose && (
          <button
            type="button"
            data-testid="topology-diagnostics-close"
            onClick={onClose}
            aria-label="Close topology diagnostics"
            className="ws-btn ws-btn-sm ws-btn-ghost p-1 shrink-0"
          >
            <X size={13} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="p-3 max-h-44 overflow-y-auto custom-scrollbar">
        {!diagnostics || diagnostics.length === 0 ? (
          <div data-testid="topology-diagnostics-empty" className="text-emerald-300 font-medium">
            No issues found.
          </div>
        ) : (
          <ul className="m-0 pl-4 space-y-1">
            {diagnostics.map((d, i) => (
              <li
                key={i}
                data-testid="topology-diagnostic-item"
                className={
                  d.severity === 'error'
                    ? 'text-red-300'
                    : d.severity === 'warn'
                      ? 'text-amber-300'
                      : 'text-slate-300'
                }
              >
                <span className="font-mono">[{d.severity?.toUpperCase()}] {d.code}:</span> {d.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
