import React from 'react';
import { AlertTriangle, CheckCircle2, Download, FileCode2, FileText, History, Save } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { createEngineeringCalculationReport, renderMarkdownCalculationSheet } from './index';
import { buildReportPayload } from './buildReportPayload.js';
import {
  evaluateReportIssueEligibility,
  REPORT_ISSUE_STATUS,
  REPORT_ISSUE_TYPE,
} from './reportIssueWorkflow.js';
import {
  createReportExportBundle,
  renderHtmlPrintCalculationSheet,
} from './reportExportUtils.js';
import { createReportPCFXDebugSnapshot } from './reportPcfxDebugSnapshot.js';
import { serializePCFX, downloadTextFile } from '../core/pcfx/pcfxFileUtils.js';
import { StatusBadge } from '../ui';

/** Render each export from one calculation and its captured review metadata. */
function renderRevision({ revision, reportPayload, activeReportContext }) {
  const jsonSnapshot = {
    ...reportPayload,
    issueStatus: revision?.issueStatus ?? REPORT_ISSUE_STATUS.DRAFT,
    issueType: revision?.issueType ?? REPORT_ISSUE_TYPE.SCREENING_ISSUE,
    reviewerChecker: revision?.reviewerChecker ?? reportPayload.reviewerChecker,
    ...(revision && { revisionId: revision.revisionId }),
  };
  const report = createEngineeringCalculationReport(jsonSnapshot);
  const markdown = renderMarkdownCalculationSheet(report);
  return {
    markdown,
    html: renderHtmlPrintCalculationSheet(report, markdown),
    jsonSnapshot,
    pcfxDebug: createReportPCFXDebugSnapshot({ activeReportContext, reportPayload: jsonSnapshot, jsonSnapshot, revision }),
  };
}

function ReportHistorySection({ reportHistory, inspectedRevisionId, onToggleInspect, onExportRevision }) {
  const inspectedRevision = reportHistory.find((rev) => rev.revisionId === inspectedRevisionId) || null;
  return (
    <section className="ws-card mb-4">
      <div className="ws-card-header">
        <span className="flex items-center gap-1.5">
          <History size={14} className="text-sky-400" aria-hidden="true" />
          <span>Report History</span>
        </span>
        <span className="font-mono text-[11px] text-slate-400">{reportHistory.length} revision{reportHistory.length === 1 ? '' : 's'}</span>
      </div>

      <div className="p-3">
        {reportHistory.length === 0 ? (
          <div data-testid="report-history-empty" className="text-slate-400 text-xs">
            No revisions saved yet.
          </div>
        ) : (
          <div data-testid="report-history" className="ws-table-wrap">
            <table className="ws-table">
              <thead>
                <tr>
                  <th className="ws-th">Revision</th>
                  <th className="ws-th">Run ID</th>
                  <th className="ws-th">Status</th>
                  <th className="ws-th">Method</th>
                  <th className="ws-th">Prepared</th>
                  <th className="ws-th">Checked</th>
                  <th className="ws-th">Approved</th>
                  <th className="ws-th">Provenance</th>
                  <th className="ws-th">Actions</th>
                </tr>
              </thead>
              <tbody>
                {reportHistory.map((rev) => {
                  const isInspected = inspectedRevisionId === rev.revisionId;
                  return (
                    <tr key={rev.revisionId} data-testid={`report-history-row-${rev.revisionId}`}>
                      <td className="ws-td font-mono text-[11px] text-sky-300">{rev.revisionId}</td>
                      <td className="ws-td font-mono text-[11px]">{rev.runId || '-'}</td>
                      <td className="ws-td">
                        <StatusBadge
                          status={rev.issueStatus === 'ISSUED' ? 'PASSED' : rev.issueStatus === 'VOID' ? 'FAILED' : 'SCREENING_ONLY'}
                          label={rev.issueStatus}
                        />
                      </td>
                      <td className="ws-td text-xs">{rev.methodId}</td>
                      <td className="ws-td text-[11px]">{rev.reviewerChecker?.preparedBy || '-'}</td>
                      <td className="ws-td text-[11px]">{rev.reviewerChecker?.checkedBy || '-'}</td>
                      <td className="ws-td text-[11px]">{rev.reviewerChecker?.approvedBy || '-'}</td>
                      <td className="ws-td font-mono text-[10px] text-slate-400">
                        {[
                          rev.inputHash ? `in:${rev.inputHash}` : null,
                          rev.settingsHash ? `cfg:${rev.settingsHash}` : null,
                          rev.reportStableHash ? `rep:${rev.reportStableHash}` : null,
                        ]
                          .filter(Boolean)
                          .join(' ') || '-'}
                      </td>
                      <td className="ws-td">
                        <div className="flex gap-1.5 flex-wrap">
                          <button
                            type="button"
                            data-testid={`report-history-view-${rev.revisionId}`}
                            onClick={() => onToggleInspect(rev.revisionId)}
                            className={`ws-btn ws-btn-sm ${isInspected ? 'ws-btn-primary' : ''}`}
                          >
                            {isInspected ? 'Hide' : 'View'}
                          </button>
                          <button
                            type="button"
                            data-testid={`report-history-export-json-${rev.revisionId}`}
                            onClick={() => onExportRevision(rev)}
                            className="ws-btn ws-btn-sm ws-btn-success"
                          >
                            Export JSON
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {inspectedRevision && (
          <div data-testid="historical-report-viewer" className="mt-3">
            <div className="bg-slate-800/80 border border-slate-700 text-slate-200 px-3 py-2 rounded-md mb-2 text-xs">
              Saved Historical Revision <strong>{inspectedRevision.revisionId}</strong> (Read-Only · Run ID: {inspectedRevision.runId || 'N/A'})
            </div>
            <pre
              data-testid="historical-report-preview"
              className="m-0 bg-[#091020] text-slate-200 border border-slate-700 rounded-lg p-4 whitespace-pre-wrap font-mono text-xs overflow-auto max-h-96"
            >
              {inspectedRevision.markdown || JSON.stringify(inspectedRevision.jsonSnapshot || inspectedRevision, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </section>
  );
}

export const ReportsTab = () => {
  const activeReportContext = useAppStore((state) => state.activeReportContext);
  const resultsStale = useAppStore((state) => state.resultsStale);
  const reportReviewState = useAppStore((state) => state.reportReviewState);
  const updateReview = useAppStore((state) => state.updateReportReviewState);
  const reportHistory = useAppStore((state) => state.reportHistory);
  const saveReportRevision = useAppStore((state) => state.saveReportRevision);
  const [inspectedRevisionId, setInspectedRevisionId] = React.useState(null);

  const toggleInspectRevision = (revisionId) => {
    setInspectedRevisionId((current) => (current === revisionId ? null : revisionId));
  };

  const handleExportHistoricalRevision = (revision) => {
    const bundle = createReportExportBundle({ revision });
    downloadTextFile(bundle.json.filename, bundle.json.content, bundle.json.mimeType);
  };

  if (!activeReportContext) {
    return (
      <div data-testid="reports-tab" className="ws-page custom-scrollbar">
        <div className="max-w-5xl space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <FileText size={18} className="text-sky-400" aria-hidden="true" />
            <h2 className="m-0 text-lg font-bold text-slate-100">Reports</h2>
          </div>

          <div
            data-testid="no-active-report"
            className="ws-card p-6 text-slate-300 text-sm flex items-center gap-3"
          >
            <FileText size={18} className="text-slate-400 shrink-0" aria-hidden="true" />
            <span>No active calculation report is available. Run a calculation first.</span>
          </div>

          {reportHistory.length > 0 && (
            <ReportHistorySection
              reportHistory={reportHistory}
              inspectedRevisionId={inspectedRevisionId}
              onToggleInspect={toggleInspectRevision}
              onExportRevision={handleExportHistoricalRevision}
            />
          )}
        </div>
      </div>
    );
  }

  const { runId } = activeReportContext;
  const reportPayload = buildReportPayload(activeReportContext, resultsStale);
  const { preparedBy, checkedBy, approvedBy, checkerNotes } = reportReviewState;
  const reviewerChecker = { preparedBy, checkedBy, approvedBy, checkerNotes };
  const updateReportReviewState = (updates) => updateReview(updates, runId);

  const eligibility = evaluateReportIssueEligibility({
    activeReportContext,
    reportPayload,
    resultsStale,
    targetStatus: reportReviewState.issueStatus,
    issueType: reportReviewState.issueType,
    reviewerChecker,
    benchmarkCertificationRequired: activeReportContext?.settings?.benchmarkCertificationRequired === true,
  });

  const canSaveRevision = eligibility.targetStatus === REPORT_ISSUE_STATUS.ISSUED
    ? eligibility.canIssue
    : eligibility.targetStatus === REPORT_ISSUE_STATUS.CHECKED
      ? eligibility.canCheck
      : eligibility.canSaveDraft;

  const savedRevision = reportHistory.find((revision) => revision.runId === runId);
  const source = savedRevision ?? renderRevision({ revision: null, reportPayload: { ...reportPayload, reviewerChecker }, activeReportContext });
  const exportBundle = createReportExportBundle({
    report: reportPayload,
    markdown: source.markdown,
    html: source.html,
    jsonSnapshot: source.jsonSnapshot,
    revision: savedRevision,
  });

  const handleExport = ({ filename, content, mimeType }) => downloadTextFile(filename, content, mimeType);

  const exportReportPCFXDebug = () => {
    const filename = exportBundle.json.filename.replace(/\.json$/, '.pcfx.json');
    downloadTextFile(filename, serializePCFX(source.pcfxDebug), 'application/json');
  };

  return (
    <div data-testid="reports-tab" className="ws-page custom-scrollbar">
      <div className="max-w-5xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h2 className="m-0 text-lg font-bold text-slate-100 flex items-center gap-2">
              <FileText size={18} className="text-sky-400" aria-hidden="true" />
              <span>Reports</span>
            </h2>
            <p className="m-0 mt-1 text-xs text-slate-400">
              Reports include method ID, formula IDs, unit system, benchmark status, warnings, diagnostics, and reviewer/checker fields.
            </p>
          </div>
          {eligibility.resultStatus && <StatusBadge status={eligibility.resultStatus} />}
        </div>

        {resultsStale && (
          <div className="rounded-lg bg-red-950/70 border border-red-500/70 text-red-200 px-3.5 py-2.5 text-sm font-semibold flex items-center gap-2">
            <AlertTriangle size={16} className="text-red-400 shrink-0" aria-hidden="true" />
            <span>STALE — Recalculate before issue.</span>
          </div>
        )}

        {/* Checker Workflow Panel */}
        <section data-testid="report-checker-workflow" className="ws-card">
          <div className="ws-card-header">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 size={14} className="text-sky-400" aria-hidden="true" />
              <span>Checker Workflow</span>
            </span>
            <span className="font-mono text-[11px] text-slate-400">Run ID: {runId}</span>
          </div>

          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="ws-label block mb-1">Prepared By</label>
                <input
                  data-testid="report-prepared-by"
                  type="text"
                  value={reportReviewState.preparedBy}
                  onChange={(e) => updateReportReviewState({ preparedBy: e.target.value })}
                  className="ws-input w-full"
                  placeholder="Engineer name"
                />
              </div>
              <div>
                <label className="ws-label block mb-1">Checked By</label>
                <input
                  data-testid="report-checked-by"
                  type="text"
                  value={reportReviewState.checkedBy}
                  onChange={(e) => updateReportReviewState({ checkedBy: e.target.value })}
                  className="ws-input w-full"
                  placeholder="Checker name"
                />
              </div>
              <div>
                <label className="ws-label block mb-1">Approved By</label>
                <input
                  data-testid="report-approved-by"
                  type="text"
                  value={reportReviewState.approvedBy}
                  onChange={(e) => updateReportReviewState({ approvedBy: e.target.value })}
                  className="ws-input w-full"
                  placeholder="Approver name"
                />
              </div>
              <div>
                <label className="ws-label block mb-1">Issue Status</label>
                <select
                  data-testid="report-issue-status"
                  value={reportReviewState.issueStatus}
                  onChange={(e) => updateReportReviewState({ issueStatus: e.target.value })}
                  className="ws-select w-full"
                >
                  <option value="DRAFT">DRAFT</option>
                  <option value="CHECKED">CHECKED</option>
                  <option value="ISSUED">ISSUED</option>
                  <option value="VOID">VOID</option>
                </select>
              </div>
              <div>
                <label className="ws-label block mb-1">Issue Type</label>
                <select
                  data-testid="report-issue-type"
                  value={reportReviewState.issueType}
                  onChange={(e) => updateReportReviewState({ issueType: e.target.value })}
                  className="ws-select w-full"
                >
                  <option value="SCREENING_ISSUE">SCREENING_ISSUE</option>
                  <option value="FINAL_ISSUE">FINAL_ISSUE</option>
                </select>
              </div>
            </div>

            <div>
              <label className="ws-label block mb-1">Checker Notes</label>
              <textarea
                data-testid="report-checker-notes"
                value={reportReviewState.checkerNotes}
                onChange={(e) => updateReportReviewState({ checkerNotes: e.target.value })}
                className="ws-textarea w-full min-h-[64px] font-mono"
                placeholder="Notes for review"
              />
            </div>

            {/* Eligibility Status */}
            <div
              data-testid="report-issue-eligibility"
              className="rounded-md bg-[#091020] border border-slate-800 p-3 grid grid-cols-2 md:grid-cols-3 gap-2 text-xs"
            >
              <div>
                <span className="text-slate-400">Can Save Draft: </span>
                <span className={eligibility.canSaveDraft ? 'text-emerald-300 font-semibold' : 'text-red-300 font-semibold'}>
                  {eligibility.canSaveDraft ? 'YES' : 'NO'}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Can Check: </span>
                <span className={eligibility.canCheck ? 'text-emerald-300 font-semibold' : 'text-red-300 font-semibold'}>
                  {eligibility.canCheck ? 'YES' : 'NO'}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Can Issue: </span>
                <span className={eligibility.canIssue ? 'text-emerald-300 font-semibold' : 'text-red-300 font-semibold'}>
                  {eligibility.canIssue ? 'YES' : 'NO'}
                </span>
              </div>
              {eligibility.resultStatus && (
                <div>
                  <span className="text-slate-400">Result Status: </span>
                  <span className="text-slate-100 font-mono">{eligibility.resultStatus}</span>
                </div>
              )}
              {eligibility.dataStatus && (
                <div>
                  <span className="text-slate-400">Data Status: </span>
                  <span className="text-slate-100 font-mono">{eligibility.dataStatus}</span>
                </div>
              )}
              {eligibility.engineeringLevel && (
                <div>
                  <span className="text-slate-400">Engineering Level: </span>
                  <span className="text-slate-100 font-mono">{eligibility.engineeringLevel}</span>
                </div>
              )}
            </div>

            {eligibility.blockers.length > 0 && (
              <div
                data-testid="report-issue-blockers"
                className="rounded-md bg-red-950/70 border border-red-500/60 p-3 text-xs text-red-200 space-y-1"
              >
                <div className="font-bold text-red-100">Blockers:</div>
                {eligibility.blockers.map((blocker, idx) => (
                  <div key={idx}>
                    {blocker.code}: {blocker.message}
                  </div>
                ))}
              </div>
            )}

            {eligibility.warnings.length > 0 && (
              <div
                data-testid="report-issue-warnings"
                className="rounded-md bg-amber-950/60 border border-amber-500/60 p-3 text-xs text-amber-200 space-y-1"
              >
                <div className="font-bold text-amber-100">Warnings:</div>
                {eligibility.warnings.map((warning, idx) => (
                  <div key={idx}>
                    {warning.code}: {warning.message}
                  </div>
                ))}
              </div>
            )}

            <p data-testid="report-export-source" className="m-0 text-xs text-slate-300">
              {savedRevision
                ? `Exports use saved revision ${savedRevision.revisionId}. Save a new revision to include review edits.`
                : 'Exports use the current unsaved draft.'}
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="report-save-revision"
                onClick={() => saveReportRevision(runId, renderRevision)}
                disabled={!canSaveRevision}
                className="ws-btn ws-btn-primary"
              >
                <Save size={13} aria-hidden="true" />
                <span>Save Revision</span>
              </button>
              <button
                type="button"
                data-testid="report-export-markdown"
                onClick={() => handleExport(exportBundle.markdown)}
                className="ws-btn ws-btn-success"
              >
                <Download size={13} aria-hidden="true" />
                <span>Export Markdown</span>
              </button>
              <button
                type="button"
                data-testid="report-export-json"
                onClick={() => handleExport(exportBundle.json)}
                className="ws-btn ws-btn-success"
              >
                <Download size={13} aria-hidden="true" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                data-testid="report-export-html"
                onClick={() => handleExport(exportBundle.html)}
                className="ws-btn ws-btn-success"
              >
                <Download size={13} aria-hidden="true" />
                <span>Export HTML</span>
              </button>
              <button
                type="button"
                data-testid="report-export-pcfx-debug"
                onClick={exportReportPCFXDebug}
                className="ws-btn bg-violet-700 hover:bg-violet-600 border-violet-500 text-violet-50"
              >
                <FileCode2 size={13} aria-hidden="true" />
                <span>Export Report PCFX Debug</span>
              </button>
            </div>
          </div>
        </section>

        <ReportHistorySection
          reportHistory={reportHistory}
          inspectedRevisionId={inspectedRevisionId}
          onToggleInspect={toggleInspectRevision}
          onExportRevision={handleExportHistoricalRevision}
        />

        <section className="ws-card">
          <div className="ws-card-header">
            <span>Calculation Sheet</span>
          </div>
          <div className="p-3">
            <pre
              data-testid="report-preview"
              className="m-0 bg-[#091020] text-slate-200 border border-slate-800 rounded-lg p-4 whitespace-pre-wrap font-mono text-xs overflow-x-auto"
            >
              {source.markdown}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
};
