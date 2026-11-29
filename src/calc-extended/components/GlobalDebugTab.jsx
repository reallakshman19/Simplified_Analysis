import React, { useMemo } from 'react';
import { useAppStore } from '../../store/appStore.js';
import { solvePipeRack } from '../../core/solvers/piperack/solvePipeRack.js';
import { runExtendedSolver } from '../solver/ExtendedSolver.js';
import { getPipeSolverMock } from '../mocks/pipeSolverMocks.js';
import { useExtendedStore } from '../store/useExtendedStore.js';
import { usePipeSolverMockSession } from '../store/usePipeSolverMockSession.js';

const traceModules = ['2d-simplified-stress-check', 'calc-extended', 'piperack-expansion-loop'];
const panel = { background: '#1e293b', borderRadius: 8, padding: 16, marginBottom: 12 };

/** Calculate the sample trace in memory without publishing an active report. */
function buildSample(sample, methodology) {
  const fixture = getPipeSolverMock(sample.inputs.sourceMockId);
  const input = { ...(fixture.engineInput ?? fixture.inputs), methodology, fixtureId: fixture.id, configuration: fixture.label };
  const result = fixture.subtab === 'piperack'
    ? solvePipeRack(input.lines, input.globalSettings, methodology, input.globalInputs)
    : runExtendedSolver(input);
  return { input, result, runId: `sample-${fixture.id}` };
}

/** Display the solver's captured inputs and formula trace for a current run. */
export default function GlobalDebugTab() {
  const methodology = useExtendedStore(state => state.methodology);
  const sample = usePipeSolverMockSession(state => state.subtab === 'debug' ? state.fixture : null);
  const report = useAppStore(state => state.resultsStale ? null : state.activeReportContext);
  const sampleRun = useMemo(() => sample ? buildSample(sample, methodology) : null, [sample, methodology]);
  const liveRun = traceModules.includes(report?.moduleId) && report?.input?.methodology === methodology ? report : null;
  const run = sampleRun ?? liveRun;
  const steps = run?.result.formulaTrace ?? [];
  const multiplier = steps.find(step => step.values?.forceMultiplier !== undefined)?.values.forceMultiplier
    ?? steps.find(step => step.values?.loopLengthMultiplier !== undefined)?.values.loopLengthMultiplier;

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 24, color: '#e2e8f0', background: '#0f172a' }}>
      <h2>Calculation Worksheet &amp; Debug Steps</h2>
      {run ? (
        <section data-testid="pipe-solver-debug-run" data-run-id={run.runId} data-fixture-id={run.input.fixtureId}
          data-methodology={run.input.methodology} data-multiplier={multiplier}>
          <h3>{sampleRun ? 'Sample trace · [SIMULATED]' : 'Calculation trace'} · {run.input.configuration ?? run.title}</h3>
          <p>Run {run.runId} · Methodology {run.input.methodology} · Result {run.result.status}</p>
          {multiplier !== undefined && <p>Methodology multiplier {multiplier}</p>}
          {run.input.nodes && <p>Nodes parsed {run.input.nodes.length} · Segments parsed {run.input.segments.length}</p>}
          {run.result.meta?.shortDropsIgnored !== undefined && <p>Short drops ignored {run.result.meta.shortDropsIgnored}</p>}
          {steps.map((step, index) => (
            <div key={`${step.name}-${index}`} style={panel}>
              <h4>{step.name}</h4>
              <p>{step.expression}</p>
              <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(step.values, null, 2)}</pre>
            </div>
          ))}
          {run.result.diagnostics?.map((diagnostic, index) => (
            <p key={`${diagnostic.code}-${index}`}>{diagnostic.code} · {diagnostic.message}</p>
          ))}
        </section>
      ) : <p>No current Pipe Solver result. Run a calculation or load a sample trace.</p>}
    </div>
  );
}
