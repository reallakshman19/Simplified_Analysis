import React, { useMemo } from 'react';
import { Terminal } from 'lucide-react';
import { useAppStore } from '../../store/appStore.js';
import { solvePipeRack } from '../../core/solvers/piperack/solvePipeRack.js';
import { runExtendedSolver } from '../solver/ExtendedSolver.js';
import { getPipeSolverMock } from '../mocks/pipeSolverMocks.js';
import { useExtendedStore } from '../store/useExtendedStore.js';
import { usePipeSolverMockSession } from '../store/usePipeSolverMockSession.js';
import { StatusBadge } from '../../ui';

const traceModules = ['2d-simplified-stress-check', 'calc-extended', 'piperack-expansion-loop'];

/** Calculate the sample trace in memory without publishing an active report. */
function buildSample(sample, methodology) {
  const fixture = getPipeSolverMock(sample.inputs.sourceMockId);
  const input = {
    ...(fixture.engineInput ?? fixture.inputs),
    methodology,
    fixtureId: fixture.id,
    configuration: fixture.label,
  };
  const result =
    fixture.subtab === 'piperack'
      ? solvePipeRack(input.lines, input.globalSettings, methodology, input.globalInputs)
      : runExtendedSolver(input);
  return { input, result, runId: `sample-${fixture.id}` };
}

/** Display the solver's captured inputs and formula trace for a current run. */
export default function GlobalDebugTab() {
  const methodology = useExtendedStore((state) => state.methodology);
  const sample = usePipeSolverMockSession((state) => (state.subtab === 'debug' ? state.fixture : null));
  const report = useAppStore((state) => (state.resultsStale ? null : state.activeReportContext));
  const sampleRun = useMemo(() => (sample ? buildSample(sample, methodology) : null), [sample, methodology]);
  const liveRun =
    traceModules.includes(report?.moduleId) && report?.input?.methodology === methodology ? report : null;
  const run = sampleRun ?? liveRun;
  const steps = run?.result.formulaTrace ?? [];
  const multiplier =
    steps.find((step) => step.values?.forceMultiplier !== undefined)?.values.forceMultiplier ??
    steps.find((step) => step.values?.loopLengthMultiplier !== undefined)?.values.loopLengthMultiplier;

  return (
    <div className="ws-page custom-scrollbar">
      <div className="max-w-5xl space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
          <Terminal size={18} className="text-sky-400" aria-hidden="true" />
          <h2 className="m-0 text-lg font-bold text-slate-100">Calculation Worksheet &amp; Debug Steps</h2>
        </div>

        {run ? (
          <section
            data-testid="pipe-solver-debug-run"
            data-run-id={run.runId}
            data-fixture-id={run.input.fixtureId}
            data-methodology={run.input.methodology}
            data-multiplier={multiplier}
            className="space-y-3"
          >
            <div className="ws-card p-4 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="m-0 text-sm font-bold text-slate-100">
                  {sampleRun ? 'Sample trace · [SIMULATED]' : 'Calculation trace'} ·{' '}
                  {run.input.configuration ?? run.title}
                </h3>
                <StatusBadge status={run.result.status} />
              </div>
              <p className="m-0 text-slate-300 font-mono">
                Run {run.runId} · Methodology {run.input.methodology} · Result {run.result.status}
              </p>
              {multiplier !== undefined && (
                <p className="m-0 text-sky-300 font-mono">Methodology multiplier {multiplier}</p>
              )}
              {run.input.nodes && (
                <p className="m-0 text-slate-400 font-mono">
                  Nodes parsed {run.input.nodes.length} · Segments parsed {run.input.segments.length}
                </p>
              )}
              {run.result.meta?.shortDropsIgnored !== undefined && (
                <p className="m-0 text-slate-400 font-mono">
                  Short drops ignored {run.result.meta.shortDropsIgnored}
                </p>
              )}
            </div>

            {steps.map((step, index) => (
              <div key={`${step.name}-${index}`} className="ws-card">
                <div className="ws-card-header">
                  <h4 className="m-0 text-xs font-bold text-sky-300">{step.name}</h4>
                </div>
                <div className="p-3 space-y-2 text-xs">
                  <p className="m-0 font-mono text-amber-300">{step.expression}</p>
                  <pre className="m-0 rounded bg-[#091020] border border-slate-800 p-2.5 font-mono text-[11px] text-slate-300 whitespace-pre-wrap break-words">
                    {JSON.stringify(step.values, null, 2)}
                  </pre>
                </div>
              </div>
            ))}

            {run.result.diagnostics?.map((diagnostic, index) => (
              <p
                key={`${diagnostic.code}-${index}`}
                className="m-0 rounded bg-amber-950/60 border border-amber-500/60 px-3 py-2 text-xs text-amber-200"
              >
                {diagnostic.code} · {diagnostic.message}
              </p>
            ))}
          </section>
        ) : (
          <div className="ws-card p-6 text-xs text-slate-400">
            No current Pipe Solver result. Run a calculation or load a sample trace.
          </div>
        )}
      </div>
    </div>
  );
}
