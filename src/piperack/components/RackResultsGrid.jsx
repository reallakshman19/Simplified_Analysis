import React from 'react';
import { ChevronDown, ChevronRight, Download } from 'lucide-react';
import { StatusBadge } from '../../ui';
import { usePipeRackStore } from '../store/usePipeRackStore';
import { useAppStore } from '../../store/appStore';
import {
  pipeSolverReportInput,
  usePipeSolverMockSession,
  usePipeSolverSettings,
} from '../../calc-extended/store/usePipeSolverMockSession.js';
import { getUnitLabel, formatUnit } from '../../calc-extended/utils/units';
import { createCalculationReport } from '../../core/reporting/createCalculationReport';
import { exportMarkdownReport } from '../../core/reporting/exportMarkdownReport';
import { exportJsonSnapshot } from '../../core/reporting/exportJsonSnapshot';

export default function RackResultsGrid({ expanded, onToggle }) {
  const { results, lines, globalSettings, structuralSettings } = usePipeRackStore();
  const resultsStale = useAppStore((state) => state.resultsStale);
  const settings = usePipeSolverSettings();
  const unitSystem = settings.projectUnitSystem === 'metric' ? 'Metric' : 'Imperial';
  const fixture = usePipeSolverMockSession((state) => (state.subtab === 'piperack' ? state.fixture : null));
  const blockingDiagnostics = results?.diagnostics?.filter(({ severity }) => severity === 'ERROR') ?? [];

  const buildReport = () =>
    createCalculationReport({
      title: 'Pipe Rack Screening Calculation Report',
      module: 'piperack',
      input: pipeSolverReportInput(
        { lines, globalSettings, structuralSettings, methodology: results.meta.methodology },
        fixture,
      ),
      result: results,
      settings,
      notes: fixture
        ? ['[SIMULATED] Mock screening calculation. Draft evidence.']
        : [
            `Simplified screening calculation (Pipe Rack Loop Order${results?.meta?.methodology === '2D_BUNDLE' ? ' + 2D Bundle friction' : ''}); not for final code compliance.`,
          ],
    });

  const handleExportMarkdown = (event) => {
    event.stopPropagation();
    if (results && !resultsStale) exportMarkdownReport(buildReport(), 'pipe-rack-calculation-report.md');
  };

  const handleExportJson = (event) => {
    event.stopPropagation();
    if (results && !resultsStale) exportJsonSnapshot(buildReport(), 'pipe-rack-calculation-report.json');
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle();
          }
        }}
        className="cursor-pointer flex flex-wrap items-center gap-2 text-xs font-bold text-slate-200 pb-2 mb-2 border-b border-slate-800 shrink-0 select-none"
      >
        <span className="text-sky-400 flex items-center">
          {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </span>
        <span>Pipe Rack Screening Analysis Data</span>
        {results && resultsStale && <StatusBadge status="STALE" label="STALE — recalculate before export" />}
        {results && (
          <StatusBadge data-testid="pipe-rack-result-status" status={results.status} label={results.status} />
        )}
        {results && <span className="text-emerald-300 text-xs font-medium">— Method: {results.methodologyUsed}</span>}
        {results && !resultsStale && (
          <span className="ml-auto flex gap-2">
            <button type="button" onClick={handleExportMarkdown} className="ws-btn ws-btn-sm ws-btn-primary">
              <Download size={12} aria-hidden="true" /> Export MD
            </button>
            <button type="button" onClick={handleExportJson} className="ws-btn ws-btn-sm ws-btn-success">
              <Download size={12} aria-hidden="true" /> Export JSON
            </button>
          </span>
        )}
      </div>

      <div className={`flex-1 min-h-0 overflow-y-auto custom-scrollbar ${expanded ? 'block' : 'hidden'}`}>
        {!results && <div className="text-slate-400 text-xs py-2">Awaiting loop calculation...</div>}
        {blockingDiagnostics.length > 0 && (
          <div role="alert" className="text-red-300 text-xs pb-2 space-y-1">
            {blockingDiagnostics.map(({ code, message }, index) => (
              <div key={`${code}-${index}`}>{message}</div>
            ))}
          </div>
        )}

        {results?.lines.length > 0 && (
          <div className="ws-table-wrap">
            <table className="ws-table">
              <thead>
                <tr>
                  <th className="ws-th">Line ID</th>
                  <th className="ws-th">Size</th>
                  <th className="ws-th">Temp ({getUnitLabel(unitSystem, 'temp')})</th>
                  <th className="ws-th">Free Exp ({getUnitLabel(unitSystem, 'shortLength')})</th>
                  <th className="ws-th">Loop Order</th>
                  <th className="ws-th">Nesting Pos</th>
                  <th className="ws-th">Loop Width ({getUnitLabel(unitSystem, 'length')})</th>
                  <th className="ws-th">Loop Height ({getUnitLabel(unitSystem, 'length')})</th>
                  <th className="ws-th">Req. Leg ({getUnitLabel(unitSystem, 'length')})</th>
                  <th className="ws-th">Guide 1 ({getUnitLabel(unitSystem, 'length')})</th>
                  <th className="ws-th">Guide 2 ({getUnitLabel(unitSystem, 'length')})</th>
                </tr>
              </thead>
              <tbody>
                {results.lines.map((line) => {
                  const missing = line.status === 'MISSING_DATA' || line.status === 'NOT_QUALIFIED';
                  return (
                    <tr key={line.id} className="hover:bg-slate-800/40">
                      <td className="ws-td font-mono text-sky-300 font-bold">{line.id}</td>
                      <td className="ws-td font-mono">{line.sizeNps}&quot;</td>
                      <td className="ws-td font-mono">{formatUnit(unitSystem, 'temp', line.tOperate, 1)}</td>
                      <td className="ws-td font-mono">
                        {missing ? '—' : formatUnit(unitSystem, 'shortLength', line.deltaIn, 2)}
                      </td>
                      <td className="ws-td font-mono text-violet-300">
                        {missing || !Number.isFinite(line.loopOrder) ? '—' : line.loopOrder.toFixed(1)}
                      </td>
                      <td className="ws-td">
                        {missing
                          ? '—'
                          : results.lines.length === 1
                            ? 'Standalone (1)'
                            : line.nestingPosition === 1
                              ? 'Outermost (1)'
                              : line.nestingPosition === results.lines.length
                                ? `Innermost (${line.nestingPosition})`
                                : `Pos ${line.nestingPosition}`}
                      </td>
                      <td className="ws-td font-mono">
                        {missing ? '—' : formatUnit(unitSystem, 'length', line.dimensions.W_ft, 1)}
                      </td>
                      <td className="ws-td font-mono">
                        {missing ? '—' : formatUnit(unitSystem, 'length', line.dimensions.H_ft, 1)}
                      </td>
                      <td className="ws-td font-mono">
                        {missing ? '—' : formatUnit(unitSystem, 'length', line.dimensions.L_req_ft, 1)}
                      </td>
                      <td className="ws-td font-mono text-amber-300">
                        {missing ? '—' : formatUnit(unitSystem, 'length', line.dimensions.G1_ft, 2)}
                      </td>
                      <td className="ws-td font-mono text-amber-300">
                        {missing ? '—' : formatUnit(unitSystem, 'length', line.dimensions.G2_ft, 2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
