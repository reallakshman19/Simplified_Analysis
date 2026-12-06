import React, { useEffect, useState } from 'react';
import { ArrowLeft, FileText, FlaskConical, RefreshCw } from 'lucide-react';
import { executeBenchmarkFixture } from './executeBenchmarkFixture.js';
import { useAppStore } from '../store/appStore';
import { publishActiveReportContext } from '../reporting/publishActiveReportContext.js';
import { StatusBadge } from '../ui';

// Keep Vite's glob imports separate from the attributed JSON imports used by Node benchmarks.
const files = import.meta.glob('../../benchmarks/fixtures/**/*.json', {
  eager: true,
  import: 'default',
  query: '?qa-fixture',
});

function ValueRows({ value, prefix = '' }) {
  if (value == null || typeof value !== 'object') {
    return (
      <tr>
        <td className="ws-td font-mono text-[11px] text-slate-300">{prefix}</td>
        <td className="ws-td font-mono text-[11px] text-slate-100">{String(value ?? '—')}</td>
      </tr>
    );
  }
  return Object.entries(value).map(([key, item]) => (
    <ValueRows key={key} value={item} prefix={prefix ? `${prefix}.${key}` : key} />
  ));
}

export function BenchmarkFixturePanel({ mock }) {
  const [execution, setExecution] = useState(null);
  const [error, setError] = useState('');
  const [sequence, setSequence] = useState(0);
  const clear = useAppStore((state) => state.clearBenchmarkMock);

  useEffect(() => {
    let active = true;
    setExecution(null);
    setError('');
    const fixture = files['../../' + mock.benchmarkFixture];
    if (!fixture) {
      setError('The registered benchmark fixture was not found.');
      return;
    }
    executeBenchmarkFixture(fixture)
      .then((outcome) => {
        if (active) setExecution(outcome);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [mock, sequence]);

  const publish = () => {
    if (!execution) return;
    publishActiveReportContext({
      moduleId: mock.module,
      title: 'Benchmark fixture — ' + mock.title,
      input: mock.benchmarkInput.input,
      result: execution.result,
      benchmarkStatus: 'MOCK_LOADED',
    });
    useAppStore.getState().setActiveTab('reports');
  };

  return (
    <section data-testid="live-benchmark-fixture" className="ws-card text-xs text-slate-200">
      <div className="ws-card-header flex-wrap">
        <span className="flex items-center gap-2">
          <FlaskConical size={14} className="text-violet-400" aria-hidden="true" />
          <span>
            {mock.id}: {mock.title}
          </span>
          <StatusBadge status="SIMULATED" label="[SIMULATED]" />
        </span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setSequence((n) => n + 1)} className="ws-btn ws-btn-sm ws-btn-primary">
            <RefreshCw size={12} aria-hidden="true" />
            <span>Re-run fixture</span>
          </button>
          <button type="button" onClick={clear} className="ws-btn ws-btn-sm">
            <ArrowLeft size={12} aria-hidden="true" />
            <span>Return to project</span>
          </button>
        </div>
      </div>

      <div className="p-4 space-y-3">
        <p className="m-0 text-slate-400 text-xs">
          Executed fixture, separate from the editable project. This is not project qualification.
        </p>

        {error && (
          <p role="alert" className="m-0 rounded bg-red-950/60 border border-red-500/60 px-3 py-2 text-red-200">
            {error}
          </p>
        )}
        {!execution && !error && <p className="m-0 text-slate-400">Evaluating…</p>}

        {execution && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#091020] border border-slate-800 p-3">
              <div className="space-y-1">
                <p
                  data-testid="live-benchmark-verdict"
                  className={`m-0 font-bold text-sm ${execution.passed ? 'text-emerald-300' : 'text-red-300'}`}
                >
                  {execution.passed ? 'PASSED' : 'FAILED'} — current fixture comparison; rounded error{' '}
                  {execution.maxError}
                </p>
                <p className="m-0 text-slate-400 font-mono text-[11px]">
                  Method: {execution.result.methodId} · Solver status: {execution.result.status}
                </p>
              </div>
              <button type="button" onClick={publish} className="ws-btn ws-btn-sm ws-btn-success">
                <FileText size={12} aria-hidden="true" />
                <span>View fixture report in Reports</span>
              </button>
            </div>

            <details open className="ws-card">
              <summary className="ws-card-header cursor-pointer select-none">Actual computed output</summary>
              <div className="ws-table-wrap border-0 rounded-none max-h-64">
                <table className="ws-table">
                  <tbody>
                    <ValueRows value={execution.actual} />
                  </tbody>
                </table>
              </div>
            </details>

            <details className="ws-card">
              <summary className="ws-card-header cursor-pointer select-none">Fixture input</summary>
              <div className="ws-table-wrap border-0 rounded-none max-h-64">
                <table className="ws-table">
                  <tbody>
                    <ValueRows value={mock.benchmarkInput.input} />
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        )}
      </div>
    </section>
  );
}
