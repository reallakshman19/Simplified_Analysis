import { METHOD_REGISTRY } from '../engineering-methods/methodRegistry.js';
import { collectReportDiagnostics, getReportVerdict } from './buildReportPayload.js';

export const REPORT_ISSUE_SCHEMA_VERSION = 'report-issue-workflow-v1';

export const REPORT_ISSUE_STATUS = Object.freeze({
  DRAFT: 'DRAFT',
  CHECKED: 'CHECKED',
  ISSUED: 'ISSUED',
  VOID: 'VOID',
});

export const REPORT_ISSUE_TYPE = Object.freeze({
  SCREENING_ISSUE: 'SCREENING_ISSUE',
  FINAL_ISSUE: 'FINAL_ISSUE',
});

const REVIEWABLE_STATUSES = new Set(['PASSED', 'SCREENING_ONLY']);
const REVIEWABLE_DATA_STATUSES = new Set(['PASSED', 'USER_DEFINED', 'SCREENING_APPROXIMATION', 'VERIFIED_SCREENING']);
const REVIEWABLE_COMPONENT_STATUSES = new Set(['PASSED', 'USER_DEFINED', 'SCREENING_SAMPLE']);
const SCREENING_LEVELS = new Set(['SCREENING', 'BENCHMARKED_SCREENING', 'DESIGN_AID_SCREENING']);
const FIXTURE_BENCHMARK_STATUSES = new Set(['MOCK_LOADED', 'MANUAL_PAYLOAD']);

const hasReviewerName = (name) => typeof name === 'string' && name.trim().length > 0;
const readStatus = (value) => {
  const status = typeof value === 'object' ? value?.status : value;
  return typeof status === 'string' && status.trim() ? status.trim().toUpperCase() : null;
};

function fnvHash(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function canonicalize(value, exclude = new Set()) {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(v => canonicalize(v, exclude)).join(',') + ']';
  const keys = Object.keys(value).filter(k => value[k] !== undefined && !exclude.has(k)).sort();
  return '{' + keys.map(k => `${JSON.stringify(k)}:${canonicalize(value[k], exclude)}`).join(',') + '}';
}

export function stableReportWorkflowHash(input) {
  const exclude = new Set(['generatedAt', 'timestamp', 'createdAt']);
  const canonical = canonicalize(input, exclude);
  return 'rpt-' + fnvHash(canonical);
}

/**
 * Derive review and issue eligibility from the active solver snapshot, its freshness,
 * the applicable benchmark policy, and the reviewer fields. Drafts preserve any result.
 */
export function evaluateReportIssueEligibility({
  activeReportContext,
  reportPayload,
  resultsStale,
  targetStatus = REPORT_ISSUE_STATUS.DRAFT,
  issueType = REPORT_ISSUE_TYPE.SCREENING_ISSUE,
  reviewerChecker = {},
  benchmarkCertificationRequired = false,
} = {}) {
  const reviewBlockers = [];
  const warnings = [];

  const result = activeReportContext?.result;
  const diagnostics = collectReportDiagnostics(activeReportContext);
  const resultStatus = getReportVerdict(result, diagnostics);
  const dataStatuses = [result?.dataStatus, activeReportContext?.dataStatus, reportPayload?.engineeringDataSource].map(readStatus).filter(Boolean);
  const componentDataStatuses = [result?.componentDataStatus, activeReportContext?.componentDataStatus, reportPayload?.componentDataStatus].map(readStatus).filter(Boolean);
  const dataStatus = dataStatuses.find((status) => !REVIEWABLE_DATA_STATUSES.has(status)) || dataStatuses[0] || null;
  const componentDataStatus = componentDataStatuses.find((status) => !REVIEWABLE_COMPONENT_STATUSES.has(status)) || componentDataStatuses[0] || null;
  const benchmarkStatus = readStatus(activeReportContext?.benchmarkStatus) || 'NOT_RUN';
  const methodId = activeReportContext?.methodId || result?.methodId || null;
  const method = Object.hasOwn(METHOD_REGISTRY, methodId) ? METHOD_REGISTRY[methodId] : null;
  const engineeringLevel = readStatus(result?.engineeringLevel) || method?.qualificationLevel || null;
  const formulaIds = result?.formulaIds;
  const hasChecker = hasReviewerName(reviewerChecker.checkedBy);
  const requiresCertification = benchmarkCertificationRequired || activeReportContext?.settings?.benchmarkCertificationRequired === true;

  if (!activeReportContext) reviewBlockers.push({ code: 'NO_ACTIVE_REPORT', message: 'No active calculation report.' });
  if (!method || (result?.methodId && result.methodId !== methodId)) {
    reviewBlockers.push({ code: 'MISSING_METHOD_ID', message: 'A consistent, registered calculation method is required.' });
  }
  if (method && (!SCREENING_LEVELS.has(method.qualificationLevel) || !SCREENING_LEVELS.has(engineeringLevel))) {
    reviewBlockers.push({ code: 'METHOD_NOT_SCREENING', message: 'A screening calculation method is required.' });
  }
  if (!Array.isArray(formulaIds) || formulaIds.length === 0 || !formulaIds.every(hasReviewerName)) {
    reviewBlockers.push({ code: 'MISSING_FORMULA_IDS', message: 'Valid formula IDs are required.' });
  }
  if (resultsStale !== false) {
    reviewBlockers.push({ code: 'STALE_RESULTS', message: 'Results are stale or freshness is unknown. Recalculate before review or issue.' });
  }
  if (!REVIEWABLE_STATUSES.has(resultStatus)) {
    reviewBlockers.push({ code: 'SOLVER_NOT_QUALIFIED', message: `Calculation verdict ${resultStatus} blocks review and issue.` });
  }
  if (dataStatus && !REVIEWABLE_DATA_STATUSES.has(dataStatus)) {
    reviewBlockers.push({ code: 'DATA_NOT_QUALIFIED', message: `Data status ${dataStatus} blocks review and issue.` });
  }
  if (componentDataStatus && !REVIEWABLE_COMPONENT_STATUSES.has(componentDataStatus)) {
    reviewBlockers.push({ code: 'COMPONENT_DATA_NOT_QUALIFIED', message: `Component data status ${componentDataStatus} blocks review and issue.` });
  }
  if (FIXTURE_BENCHMARK_STATUSES.has(benchmarkStatus) || activeReportContext?.benchmarkId || activeReportContext?.input?.isBenchmarkMock === true) {
    reviewBlockers.push({ code: 'BENCHMARK_FIXTURE_REPORT', message: 'Benchmark and test inputs can be saved as draft evidence.' });
  }
  if (benchmarkStatus === 'FAILED' || (requiresCertification && benchmarkStatus !== 'PASSED')) {
    reviewBlockers.push({ code: 'BENCHMARK_NOT_CERTIFIED', message: 'Passing benchmark certification is required for this report.' });
  }

  const checkBlockers = [...reviewBlockers];
  if (!hasChecker) checkBlockers.push({ code: 'CHECKER_REQUIRED', message: 'Checked By is required for CHECKED status.' });

  const issueBlockers = [...reviewBlockers];
  if (!hasReviewerName(reviewerChecker.preparedBy)) issueBlockers.push({ code: 'PREPARED_BY_REQUIRED', message: 'Prepared By is required for ISSUED status.' });
  if (!hasChecker) issueBlockers.push({ code: 'CHECKED_BY_REQUIRED', message: 'Checked By is required for ISSUED status.' });
  if (!hasReviewerName(reviewerChecker.approvedBy)) issueBlockers.push({ code: 'APPROVED_BY_REQUIRED', message: 'Approved By is required for ISSUED status.' });
  if (issueType === REPORT_ISSUE_TYPE.FINAL_ISSUE) {
    issueBlockers.push({ code: 'SCREENING_LEVEL_NOT_FINAL', message: 'This application supports screening issue only.' });
  } else if (issueType !== REPORT_ISSUE_TYPE.SCREENING_ISSUE) {
    issueBlockers.push({ code: 'INVALID_ISSUE_TYPE', message: 'Select a recognized issue type.' });
  }

  let blockers = reviewBlockers;
  if (targetStatus === REPORT_ISSUE_STATUS.CHECKED) blockers = checkBlockers;
  if (targetStatus === REPORT_ISSUE_STATUS.ISSUED) blockers = issueBlockers;

  const canSaveDraft = !!activeReportContext;
  const canCheck = checkBlockers.length === 0;
  const canIssue = issueBlockers.length === 0;

  return { schemaVersion: REPORT_ISSUE_SCHEMA_VERSION, targetStatus, issueType, canSaveDraft, canCheck, canIssue, blockers, warnings, resultStatus, dataStatus, componentDataStatus, engineeringLevel, benchmarkStatus };
}

/** Bind revision and review metadata to the calculation payload captured at save time. */
export function createReportRevision({
  activeReportContext,
  reportPayload,
  jsonSnapshot,
  markdown,
  reviewerChecker = {},
  issueStatus = REPORT_ISSUE_STATUS.DRAFT,
  issueType = REPORT_ISSUE_TYPE.SCREENING_ISSUE,
  sequence = 1,
  eligibility,
} = {}) {
  const runId = activeReportContext?.runId ?? reportPayload?.runId ?? null;
  const reportStableHash = stableReportWorkflowHash(reportPayload ?? jsonSnapshot ?? activeReportContext ?? {});
  const revisionId = stableReportWorkflowHash({ runId, reportStableHash, reviewerChecker, sequence, issueStatus, issueType });
  return {
    schemaVersion: REPORT_ISSUE_SCHEMA_VERSION,
    revisionId,
    runId,
    sequence,
    issueStatus,
    issueType,
    title: activeReportContext?.title || reportPayload?.title || 'Engineering Calculation Sheet',
    moduleId: activeReportContext?.moduleId || reportPayload?.module || 'unknown-module',
    methodId: activeReportContext?.methodId || reportPayload?.methodId || 'UNKNOWN_METHOD',
    settingsHash: activeReportContext?.settingsHash || reportPayload?.settingsHash || null,
    calculationStatus: reportPayload?.status ?? activeReportContext?.result?.status ?? null,
    resultsStale: reportPayload?.resultsStale === true,
    unitSystem: reportPayload?.unitSystem ?? activeReportContext?.result?.unitSystem ?? null,
    reportStableHash,
    reviewerChecker: structuredClone(reviewerChecker),
    eligibility: eligibility || null,
    markdown: markdown || '',
    html: '',
    jsonSnapshot: jsonSnapshot ?? reportPayload ?? {},
  };
}
