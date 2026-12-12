import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ClipboardCopy, Terminal, Trash2 } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';

function formatLogTimestamp(timestamp, index) {
  if (typeof timestamp === 'string' && timestamp.trim()) return timestamp;
  return 'log-' + (Number.isFinite(timestamp) ? String(timestamp).padStart(4, '0') : index);
}

function stepColor(step) {
  if (step <= 4) return 'text-sky-300';
  if (step === 7) return 'text-green-400';
  return 'text-slate-200';
}

export function DebugConsole({ open, setOpen }) {
  const debugLog = useAnalysisStore(state => state.debugLog);
  const clearLog = useAnalysisStore(state => state.clearLog);
  const [copyStatus, setCopyStatus] = useState('');
  const trace = useRef(null);
  const followTail = useRef(false);

  useEffect(() => {
    if (open) followTail.current = false;
  }, [open]);

  useEffect(() => {
    const element = trace.current;
    if (open && element && followTail.current) element.scrollTop = element.scrollHeight;
  }, [debugLog, open]);

  async function copyTrace() {
    try {
      await navigator.clipboard.writeText(debugLog.map(entry => '[Step ' + entry.step + '] ' + entry.msg).join('\n'));
      setCopyStatus('Trace copied');
    } catch {
      setCopyStatus('Clipboard unavailable');
    }
  }

  return (
    <section className="ws-card min-w-0" aria-label="Engine Debug Console" data-testid="3d-simplified-debug-console">
      <header className="ws-card-header flex-wrap gap-x-2 gap-y-1 py-1.5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? 'calc3d-debug-trace' : undefined}
          className="flex min-w-0 items-center gap-1.5 text-left cursor-pointer"
          onClick={() => setOpen(value => !value)}
        >
          <Terminal size={14} className="shrink-0 text-sky-400" aria-hidden="true" />
          <span>Engine Debug Console</span>
          <span className="font-mono text-[10px] text-slate-400">{debugLog.length}</span>
          {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
        {open && debugLog.length > 0 && (
          <div className="flex shrink-0 gap-1">
            <button type="button" className="ws-btn ws-btn-sm ws-btn-ghost" onClick={copyTrace}>
              <ClipboardCopy size={12} aria-hidden="true" /> Copy
            </button>
            <button type="button" className="ws-btn ws-btn-sm ws-btn-ghost" onClick={() => {
              clearLog();
              setCopyStatus('');
            }}>
              <Trash2 size={12} aria-hidden="true" /> Clear
            </button>
          </div>
        )}
      </header>
      {open && (
        <>
          <div
            id="calc3d-debug-trace"
            ref={trace}
            tabIndex={0}
            aria-label="Solver trace"
            className="max-h-60 min-w-0 overflow-auto bg-slate-950 px-2.5 py-1 text-xs custom-scrollbar"
            onScroll={event => {
              const element = event.currentTarget;
              followTail.current = element.scrollHeight - element.scrollTop - element.clientHeight < 12;
            }}
          >
            {!debugLog.length ? <p className="py-2 text-slate-400">Run the model to generate a solver trace.</p> : (
              <ol className="divide-y divide-slate-800 font-mono leading-relaxed">
                {debugLog.map((entry, index) => (
                  <li key={index} className="space-y-0.5 py-1.5 [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap gap-x-2 text-[10px] text-slate-400">
                      <span>{formatLogTimestamp(entry.timestamp, index)}</span>
                      <span>Step {entry.step}</span>
                    </div>
                    <p className={'whitespace-pre-wrap ' + stepColor(entry.step)}>{entry.msg}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
          {copyStatus && <p role="status" className="border-t border-slate-800 px-2.5 py-1 text-xs text-slate-300">{copyStatus}</p>}
        </>
      )}
    </section>
  );
}
