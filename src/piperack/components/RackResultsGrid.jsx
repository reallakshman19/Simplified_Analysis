import React, { useState } from 'react';

const styles = {
  header: { cursor: 'pointer', display: 'flex', alignItems: 'center', fontSize: '14px', fontWeight: 'bold', color: '#38bdf8', marginBottom: '16px', borderBottom: '1px solid #1e293b', paddingBottom: '8px' }
};

import { usePipeRackStore } from '../store/usePipeRackStore';
import { useAppStore } from '../../store/appStore';
import { pipeSolverReportInput, usePipeSolverMockSession, usePipeSolverSettings } from '../../calc-extended/store/usePipeSolverMockSession.js';
import { getUnitLabel, formatUnit } from '../../calc-extended/utils/units';
import { createCalculationReport } from '../../core/reporting/createCalculationReport';
import { exportMarkdownReport } from '../../core/reporting/exportMarkdownReport';
import { exportJsonSnapshot } from '../../core/reporting/exportJsonSnapshot';

export default function RackResultsGrid({ expanded, onToggle }) {
  const { results, lines, globalSettings, structuralSettings } = usePipeRackStore();
  const resultsStale = useAppStore(state => state.resultsStale);
  const settings = usePipeSolverSettings();
  const unitSystem = settings.projectUnitSystem === 'metric' ? 'Metric' : 'Imperial';
  const fixture = usePipeSolverMockSession(state => state.subtab === 'piperack' ? state.fixture : null);
  const blockingDiagnostics = results?.diagnostics?.filter(({ severity }) => severity === 'ERROR') ?? [];

  const buildReport = () => createCalculationReport({
    title: 'Pipe Rack Screening Calculation Report',
    module: 'piperack',
    input: pipeSolverReportInput({ lines, globalSettings, structuralSettings, methodology: results.meta.methodology }, fixture),
    result: results,
    settings,
    notes: fixture
      ? ['[SIMULATED] Mock screening calculation. Draft evidence.']
      : [`Simplified screening calculation (Pipe Rack Loop Order${results?.meta?.methodology === '2D_BUNDLE' ? ' + 2D Bundle friction' : ''}); not for final code compliance.`],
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
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={styles.header} onClick={onToggle}>
        <span style={{ marginRight: '8px' }}>{expanded ? '▼' : '▶'}</span>
        Pipe Rack Screening Analysis Data
        {results && resultsStale && <span style={{color:'#fbbf24'}}>STALE — recalculate before export</span>}
        {results && <span data-testid="pipe-rack-result-status" style={{ marginLeft: '12px' }}>{results.status}</span>}
        {results && <span style={{ marginLeft: '12px', color: '#10b981', fontSize: '12px' }}>— Method: {results.methodologyUsed}</span>}
        {results && !resultsStale && (
          <span style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
            <button onClick={handleExportMarkdown} style={{ background: '#334155', color: '#e2e8f0', border: '1px solid #475569', borderRadius: '4px', padding: '4px 8px', cursor: 'pointer' }}>Export MD</button>
            <button onClick={handleExportJson} style={{ background: '#334155', color: '#e2e8f0', border: '1px solid #475569', borderRadius: '4px', padding: '4px 8px', cursor: 'pointer' }}>Export JSON</button>
          </span>
        )}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', display: expanded ? 'block' : 'none' }}>
        {!results && <div style={{color: '#64748b'}}>Awaiting loop calculation...</div>}
        {blockingDiagnostics.length > 0 && (
          <div role="alert" style={{ color: '#fca5a5', paddingBottom: '8px' }}>
            {blockingDiagnostics.map(({ code, message }, index) => <div key={code + '-' + index}>{message}</div>)}
          </div>
        )}

        {results?.lines.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
          <thead>
            <tr style={{ background: '#1e293b', color: '#94a3b8', textAlign: 'left' }}>
              <th style={{ padding: '8px' }}>Line ID</th>
              <th style={{ padding: '8px' }}>Size</th>
              <th style={{ padding: '8px' }}>Temp ({getUnitLabel(unitSystem, 'temp')})</th>
              <th style={{ padding: '8px' }}>Free Exp ({getUnitLabel(unitSystem, 'shortLength')})</th>
              <th style={{ padding: '8px' }}>Loop Order</th>
              <th style={{ padding: '8px' }}>Nesting Pos</th>
              <th style={{ padding: '8px' }}>Loop Width ({getUnitLabel(unitSystem, 'length')})</th>
              <th style={{ padding: '8px' }}>Loop Height ({getUnitLabel(unitSystem, 'length')})</th>
              <th style={{ padding: '8px' }}>Req. Leg ({getUnitLabel(unitSystem, 'length')})</th>
              <th style={{ padding: '8px' }}>Guide 1 ({getUnitLabel(unitSystem, 'length')})</th>
              <th style={{ padding: '8px' }}>Guide 2 ({getUnitLabel(unitSystem, 'length')})</th>
            </tr>
          </thead>
          <tbody>
            {results.lines.map((line, i) => {
              const missing = line.status === 'MISSING_DATA' || line.status === 'NOT_QUALIFIED';
              return (
              <tr key={line.id} style={{ borderBottom: '1px solid #1e293b', background: i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)' }}>
                <td style={{ padding: '8px', color: '#38bdf8', fontWeight: 'bold' }}>{line.id}</td>
                <td style={{ padding: '8px' }}>{line.sizeNps}"</td>
                <td style={{ padding: '8px' }}>{formatUnit(unitSystem, 'temp', line.tOperate, 1)}</td>
                <td style={{ padding: '8px' }}>{missing ? '—' : formatUnit(unitSystem, 'shortLength', line.deltaIn, 2)}</td>
                <td style={{ padding: '8px', color: '#a78bfa' }}>{missing || !Number.isFinite(line.loopOrder) ? '—' : line.loopOrder.toFixed(1)}</td>
                <td style={{ padding: '8px' }}>
                  {missing ? '—' : results.lines.length === 1 ? 'Standalone (1)' : line.nestingPosition === 1 ? 'Outermost (1)' : line.nestingPosition === results.lines.length ? `Innermost (${line.nestingPosition})` : `Pos ${line.nestingPosition}`}
                </td>
                <td style={{ padding: '8px' }}>{missing ? '—' : formatUnit(unitSystem, 'length', line.dimensions.W_ft, 1)}</td>
                <td style={{ padding: '8px' }}>{missing ? '—' : formatUnit(unitSystem, 'length', line.dimensions.H_ft, 1)}</td>
                <td style={{ padding: '8px' }}>{missing ? '—' : formatUnit(unitSystem, 'length', line.dimensions.L_req_ft, 1)}</td>
                <td style={{ padding: '8px', color: '#f59e0b' }}>{missing ? '—' : formatUnit(unitSystem, 'length', line.dimensions.G1_ft, 2)}</td>
                <td style={{ padding: '8px', color: '#f59e0b' }}>{missing ? '—' : formatUnit(unitSystem, 'length', line.dimensions.G2_ft, 2)}</td>
              </tr>
              );
            })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
