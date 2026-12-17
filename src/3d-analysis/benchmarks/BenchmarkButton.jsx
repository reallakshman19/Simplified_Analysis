import React, { useEffect, useRef, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { isCancelled, runInWorker } from '../run/runInWorker.js';

const decimal = (value) => value.toFixed(2);

export function BenchmarkComparison({ checks, testId, referenceLabel = 'ASME', format = decimal }) {
  return <div className="overflow-x-auto">
    <table className="w-full border-collapse text-left tabular-nums" data-testid={testId}>
      <thead className="border-b border-slate-600 text-slate-300"><tr>
        <th scope="col" className="py-1">Reference check</th>
        <th scope="col" className="px-2">Units</th>
        <th scope="col" className="px-2 text-right">{referenceLabel}</th>
        <th scope="col" className="px-2 text-right">Computed</th>
        <th scope="col" className="text-right">Difference</th>
      </tr></thead>
      <tbody>{checks.map((check) => <tr key={check.label} className="border-b border-slate-800">
        <th scope="row" className="py-1 font-normal">{check.label}</th>
        <td className="px-2">{check.units}</td>
        <td className="px-2 text-right">{format(check.expected, check.units)}</td>
        <td className="px-2 text-right">{format(check.actual, check.units)}</td>
        <td className="text-right">{format(check.difference, check.units)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function BenchmarkButton({ id, label, title, description, Result }) {
  const dialog = useRef(null);
  const current = useRef(null);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => () => current.current?.abort(), []);

  async function run() {
    current.current?.abort();
    const request = new AbortController();
    current.current = request;
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const output = await runInWorker(`pcd-${id}-benchmark`, null, { signal: request.signal });
      if (!request.signal.aborted) setResult(output);
    } catch (failure) {
      if (!isCancelled(failure) && !request.signal.aborted) setError(failure.message);
    } finally {
      if (current.current === request) {
        current.current = null;
        setPending(false);
      }
    }
  }

  function open() {
    dialog.current.showModal();
    if (!result) run();
  }

  function close() {
    current.current?.abort();
    current.current = null;
    setPending(false);
  }

  return <>
    <button type="button" className="ws-btn ws-btn-sm border-amber-500/40 text-amber-100" onClick={open} data-testid={`3d-simplified-${id}-benchmark`}>
      <FlaskConical size={12} aria-hidden="true" /> {label}
    </button>
    <dialog ref={dialog} aria-label={label} onClose={close} className="m-auto max-h-[88vh] w-[min(94vw,760px)] max-w-[94vw] overflow-auto rounded-lg border border-slate-600 bg-slate-900 p-4 text-xs text-slate-100 backdrop:bg-black/60">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-slate-400">{description}</p>
        </div>
        <button type="button" className="ws-btn ws-btn-sm" onClick={() => dialog.current.close()}>Close</button>
      </header>
      {pending && <p className="my-3" role="status">Running {id.toUpperCase()} benchmark…</p>}
      {error && <p className="my-3 text-rose-300" role="alert">{error}</p>}
      {result && React.createElement(Result, { result })}
      <button type="button" className="ws-btn ws-btn-sm mt-3" onClick={run} disabled={pending}>Run benchmark</button>
    </dialog>
  </>;
}
