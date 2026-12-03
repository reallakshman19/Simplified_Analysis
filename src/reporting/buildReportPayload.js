import { getWorstStatus, STATUS_RANK } from '../engineering-methods/statusSeverity.js';

/** Collect diagnostics stored on the report context, solver result and data lookups. */
export function collectReportDiagnostics(context) {
  const sources = [
    context?.diagnostics,
    context?.result?.diagnostics,
    context?.dataStatus?.diagnostics,
    context?.result?.dataStatus?.diagnostics,
    context?.componentDataStatus?.diagnostics,
    context?.result?.componentDataStatus?.diagnostics,
  ];
  return [...new Set(sources.flatMap((source) => Array.isArray(source) ? source : []))];
}

function recognizedStatus(value) {
  const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return Object.hasOwn(STATUS_RANK, normalized) ? normalized : null;
}

/** Preserve the solver verdict and apply any more severe declared diagnostics. */
export function getReportVerdict(result, diagnostics) {
  const solverStatus = recognizedStatus(result?.status);
  if (!solverStatus) return 'UNKNOWN';
  const diagnosticStatuses = diagnostics.map((diagnostic) => {
    const status = recognizedStatus(diagnostic?.status);
    const severity = String(diagnostic?.severity || '').trim().toUpperCase();
    if (severity === 'ERROR' || severity === 'FATAL') {
      return getWorstStatus([status, 'NOT_QUALIFIED']);
    }
    return status;
  });
  return getWorstStatus([solverStatus, ...diagnosticStatuses]);
}

/** Snapshot a calculation for report rendering with freshness independent of its verdict. */
export function buildReportPayload(activeReportContext, resultsStale) {
  const result = activeReportContext?.result || {};
  const diagnostics = collectReportDiagnostics(activeReportContext);
  const freshness = resultsStale === false ? 'CURRENT' : 'STALE';
  const methodology = activeReportContext?.input?.methodology || result?.methodology || result?.meta?.methodology;
  const methodologyLabel = result?.meta?.methodologyUsed || result?.methodologyUsed;

  return {
    title: activeReportContext?.title || 'Engineering Calculation Sheet',
    module: activeReportContext?.moduleId || 'unknown-module',
    status: getReportVerdict(result, diagnostics),
    freshness,
    resultsStale: freshness === 'STALE',
    runId: activeReportContext?.runId ?? null,
    methodId: activeReportContext?.methodId || result.methodId || 'UNKNOWN_METHOD',
    ...(methodology ? { methodology } : {}),
    ...(methodologyLabel ? { methodologyLabel } : {}),
    formulaIds: result.formulaIds || [],
    unitSystem: result.unitSystem || activeReportContext?.settings?.projectUnitSystem || 'imperial',
    benchmarkStatus: activeReportContext?.benchmarkStatus || 'NOT_RUN',
    input: activeReportContext?.input || {},
    result,
    settings: activeReportContext?.settings || {},
    settingsHash: activeReportContext?.settingsHash || null,
    reportTimestampPolicy: activeReportContext?.settings?.reportTimestampPolicy || 'exclude-from-deterministic-hash',
    createdSequence: activeReportContext?.createdSequence || null,
    componentDataStatus: activeReportContext?.componentDataStatus || result.componentDataStatus || null,
    engineeringDataSource: activeReportContext?.engineeringDataSource || result.engineeringDataSource || result.dataStatus || {},
    warnings: [
      ...(activeReportContext?.warnings || []),
      ...(freshness === 'STALE' ? [{ code: 'STALE_RESULTS', message: 'STALE — Recalculate before review or issue.' }] : []),
    ],
    diagnostics,
    substitutions: {
      settingsHash: activeReportContext?.settingsHash || null,
      createdSequence: activeReportContext?.createdSequence || null,
    },
  };
}
