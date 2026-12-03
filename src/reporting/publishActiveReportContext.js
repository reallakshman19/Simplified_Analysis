import { useAppStore } from '../store/appStore.js';
import { hashEngineeringSettings, normalizeEngineeringDefaults } from '../data/engineeringDefaults/defaults.js';

function normalizeFormulaIds(result = {}) {
  if (Array.isArray(result.formulaIds)) return result.formulaIds;
  if (Array.isArray(result.results?.formulaIds)) return result.results.formulaIds;
  return [];
}

function normalizeMethodId(result = {}, fallback = 'UNKNOWN_METHOD') {
  return result.methodId || result.results?.methodId || fallback;
}

function normalizeDiagnostics(result = {}) {
  return [
    ...(Array.isArray(result.diagnostics) ? result.diagnostics : []),
    ...(Array.isArray(result.dataStatus?.diagnostics) ? result.dataStatus.diagnostics : []),
  ];
}

/** Describe the completed calculation and hash the settings actually used. */
export function buildActiveReportContext({
  moduleId,
  title,
  input,
  result,
  settings,
  benchmarkStatus = 'NOT_RUN',
  fallbackMethodId = 'UNKNOWN_METHOD',
} = {}) {
  const app = useAppStore.getState();
  const resolved = app.getResolvedEngineeringSettings?.() || app.resolvedEngineeringSettings;

  const effectiveSettings = settings ?? (resolved?.settings ?? (resolved ? normalizeEngineeringDefaults(resolved) : app.engineeringDefaults));
  const formulaIds = normalizeFormulaIds(result);

  return {
    schemaVersion: 'active-report-context-v1',
    moduleId: moduleId || result?.moduleId || 'unknown-module',
    methodId: normalizeMethodId(result, fallbackMethodId),
    title: title || `${moduleId || 'Calculation'} — ${normalizeMethodId(result, fallbackMethodId)}`,
    input: input || {},
    result: {
      ...result,
      formulaIds,
      methodId: normalizeMethodId(result, fallbackMethodId),
    },
    settings: effectiveSettings,
    settingsHash: hashEngineeringSettings(effectiveSettings),
    diagnostics: normalizeDiagnostics(result),
    warnings: result?.warnings || [],
    benchmarkStatus,
    dataStatus: result?.dataStatus || null,
    componentDataStatus: result?.componentDataStatus || result?.results?.componentDataStatus || null,
    engineeringDataSource: result?.engineeringDataSource || null,
  };
}

export function publishActiveReportContext(payload = {}) {
  return useAppStore.getState().setActiveReportContext(buildActiveReportContext(payload));
}
