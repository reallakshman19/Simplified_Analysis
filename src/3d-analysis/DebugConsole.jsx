import React, { useRef, useEffect, useState } from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { Terminal, ChevronUp, ChevronDown, Trash2, Copy } from 'lucide-react';

const formatLogTimestamp = (timestamp, index) => {
  if (typeof timestamp === 'string' && timestamp.trim()) return timestamp;
  if (Number.isFinite(timestamp)) return `log-${String(timestamp).padStart(4, '0')}`;
  return `log-${index}`;
};

export const DebugConsole = () => {
  const { debugLog, clearLog } = useAnalysisStore();
  const [open, setOpen] = useState(false);
  const logRef = useRef(null);

  useEffect(() => {
    if (open && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [debugLog, open]);

  const getColor = (step) => {
    if (step <= 4) return '#38bdf8';
    if (step <= 6) return '#f8fafc';
    if (step === 7) return '#4ade80';
    return '#94a3b8';
  };

  return (
    <div className="ws-card">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        className="ws-card-header cursor-pointer select-none"
      >
        <div className="flex items-center gap-1.5 text-slate-100">
          <Terminal size={13} className="text-sky-400" aria-hidden="true" />
          <span>Engine Debug Console</span>
          <span className="font-mono text-[10px] text-slate-400">({debugLog.length})</span>
        </div>
        <div className="flex items-center gap-1.5">
          {open && debugLog.length > 0 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigator.clipboard.writeText(debugLog.map((l) => `[Step ${l.step}] ${l.msg}`).join('\n'));
                }}
                className="ws-btn ws-btn-sm ws-btn-ghost py-0.5 px-1.5 text-[10px]"
              >
                <Copy size={11} aria-hidden="true" />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  clearLog();
                }}
                className="ws-btn ws-btn-sm ws-btn-ghost py-0.5 px-1.5 text-[10px]"
              >
                <Trash2 size={11} aria-hidden="true" />
                <span>Clear</span>
              </button>
            </>
          )}
          <span className="text-slate-400">
            {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </div>
      </div>

      {open && (
        <div
          ref={logRef}
          className="max-h-40 overflow-y-auto p-2.5 bg-[#091020] font-mono text-[11px] leading-relaxed"
        >
          {debugLog.length === 0 ? (
            <div className="text-slate-400">No solver trace yet. Load geometry and run analysis.</div>
          ) : (
            debugLog.map((log, i) => (
              <div key={i} style={{ color: getColor(log.step) }} className="mb-1 whitespace-pre-wrap">
                <span className="text-slate-500">{formatLogTimestamp(log.timestamp, i)}</span>
                <span className="mx-1.5 text-slate-400">[Step {log.step}]</span>
                {log.msg}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
