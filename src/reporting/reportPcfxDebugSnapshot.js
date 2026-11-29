import { PCFX_ROUNDTRIP_SCHEMA_VERSION, PCFX_VERSION } from '../core/pcfx/pcfxRoundtripAdapter.js';
import { getReportRevisionMetadata } from './reportExportUtils.js';

export const REPORT_PCFX_DEBUG_SCHEMA_VERSION = 'report-pcfx-debug-snapshot-v1';

/** Preserve the report snapshot and review identity in a diagnostic PCFX document. */
export function createReportPCFXDebugSnapshot({ activeReportContext, reportPayload, jsonSnapshot, revision, reportReviewState } = {}) {
  const payload = jsonSnapshot ?? reportPayload ?? {};
  const result = payload.result ?? activeReportContext?.result ?? {};
  const revisionMetadata = getReportRevisionMetadata(revision);
  return {
    schemaVersion: PCFX_ROUNDTRIP_SCHEMA_VERSION,
    pcfxVersion: PCFX_VERSION,
    debugProfile: REPORT_PCFX_DEBUG_SCHEMA_VERSION,
    project: 'SIMPLIFIED_ANALYSIS_REPORT_DEBUG',
    units: { reportUnitSystem: payload.unitSystem ?? result.unitSystem ?? 'imperial' },
    nodes: {},
    segments: [],
    components: [],
    diagnostics: payload.diagnostics ?? activeReportContext?.diagnostics ?? [],
    lossContract: [],
    rawAttributes: {},
    normalized: {
      moduleId: payload.module ?? activeReportContext?.moduleId ?? null,
      methodId: payload.methodId ?? activeReportContext?.methodId ?? null,
      formulaIds: payload.formulaIds ?? result.formulaIds ?? [],
      settingsHash: payload.settingsHash ?? activeReportContext?.settingsHash ?? null,
      status: payload.status ?? result.status ?? null,
      freshness: payload.freshness ?? null,
      runId: payload.runId ?? revisionMetadata?.runId ?? activeReportContext?.runId ?? null,
      dataStatus: payload.engineeringDataSource ?? activeReportContext?.dataStatus ?? null,
      componentDataStatus: payload.componentDataStatus ?? activeReportContext?.componentDataStatus ?? null,
    },
    derived: {
      reportStableHash: revisionMetadata?.reportStableHash ?? null,
      revisionId: revisionMetadata?.revisionId ?? null,
      issueStatus: revisionMetadata?.issueStatus ?? 'DRAFT',
      issueType: revisionMetadata?.issueType ?? payload.issueType ?? reportReviewState?.issueType ?? null,
      reviewerChecker: revisionMetadata?.reviewerChecker ?? payload.reviewerChecker ?? null,
    },
    reportPayload: reportPayload || null,
    jsonSnapshot: jsonSnapshot || null,
    revision: revisionMetadata,
  };
}
