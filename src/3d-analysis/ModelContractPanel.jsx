import { useViewOptions } from './view/viewOptions.js';
import { reportPicture } from './professional/reportPicture.js';
import { isCurrentViewRun, runInputs } from './professional/runStatus.js';
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Eye, FileCode2, FileText, X } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import {
  create3DSimplifiedReport,
  create3DSimplifiedReportMarkdown,
} from './reporting/create3DSimplifiedReport.js';
import { CALC_METHODS, isCodeStressMethod } from '../core/solvers/gc3d/calcMethods.js';
import { isLargeModel } from './view/modelAppearance.js';
import {
  download3DSimplifiedReportText,
  make3DSimplifiedReportFilename,
} from './reporting/download3DSimplifiedReport.js';

export function ModelContractPanel({ contract, reportRef }) {
  const { model, validation, summary, propertySummary } = contract;
  // S10: modes go into the export only when solved for the model as it is now.
  const modesResult = useAnalysisStore((state) => (state.modesResult?.revision === state.analysisRevision && !state.modesResult?.pending ? state.modesResult : null));
  const gc3dStatus = useAnalysisStore((state) => state.overallResult);
  const gc3dDiagnostics = useAnalysisStore((state) => state.solverDiagnostics);
  const calcMethodId = useAnalysisStore((state) => state.calcMethod);
  const picture=useViewOptions(s=>s.picture),pictureState=useAnalysisStore();
  const currentPicture=useMemo(()=>reportPicture(picture,pictureState.analysisRevision,[...runInputs(pictureState),pictureState.codeStress,pictureState.viewSupportLoads]),[picture,pictureState]);
  const codeStress = useAnalysisStore((state) => isCurrentViewRun(state.viewRun, state) ? state.codeStress : null);
  const supportLoads = useAnalysisStore((state) => isCurrentViewRun(state.viewRun, state) ? state.viewSupportLoads ?? undefined : undefined);
  const equipmentLoads = useAnalysisStore((state) => isCurrentViewRun(state.viewRun, state) && state.equipmentLoads?.revision === state.analysisRevision ? state.equipmentLoads : null);
  const forceConvention = useAnalysisStore((state) => state.forceConvention);
  const nozzleChecks = useAnalysisStore((state) => state.nozzleChecks);
  const [previewsExpanded, setPreviewsExpanded] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const inputReceipt = useAnalysisStore((s) => s.inputReceipt?.status === 'current' ? s.inputReceipt : null);
  // Large imports: build the report text only when it is shown or downloaded.
  const renderReportPreview = previewsExpanded || previewModalOpen || !isLargeModel(summary.nodes, summary.segments);

  const supportSummary = supportLoads?.summary;

  const report = useMemo(
    () =>
      create3DSimplifiedReport({
        model,
        validation,
        summary,
        propertySummary,
        supportLoads: supportLoads ?? undefined,
        gc3dStatus,inputReceipt,
        gc3dDiagnostics,
        calcMethod: { id: calcMethodId, label: CALC_METHODS.find((m) => m.id === calcMethodId)?.label, short: CALC_METHODS.find((m) => m.id === calcMethodId)?.short, forceConvention },
        nozzleChecks: nozzleChecks || [],
        equipmentLoads,
        picture: currentPicture,
        modes: modesResult,
        codeStress: isCodeStressMethod(calcMethodId) ? codeStress : null,
      }),
    [model, validation, summary, propertySummary, supportLoads, gc3dStatus, gc3dDiagnostics, calcMethodId, forceConvention, nozzleChecks, modesResult, codeStress, currentPicture, equipmentLoads, inputReceipt],
  );

  const reportMarkdown = useMemo(
    () => renderReportPreview ? create3DSimplifiedReportMarkdown(report) : '',
    [report, renderReportPreview],
  );

  const handleDownloadMarkdown = () => {
    download3DSimplifiedReportText({
      filename: make3DSimplifiedReportFilename({ report, extension: 'md' }),
      content: reportMarkdown || create3DSimplifiedReportMarkdown(report),
      mimeType: 'text/markdown;charset=utf-8',
    });
  };

  const handleDownloadJson = () => {
    download3DSimplifiedReportText({
      filename: make3DSimplifiedReportFilename({ report, extension: 'json' }),
      content: JSON.stringify(report, null, 2),
      mimeType: 'application/json;charset=utf-8',
    });
  };

  const isEmpty = summary.segments === 0;
  const reportJsonString = useMemo(
    () =>
      renderReportPreview ? JSON.stringify(
        {
          schemaVersion: report.schemaVersion,
          reportId: report.reportId,
          status: report.status,
          gc3dStatus: report.gc3dStatus,
          inputReceipt:report.inputReceipt,
          methodIds: report.methodIds,
          formulaIds: report.formulaIds,
          supportLoadSummary: report.supportLoadSummary,
          masterDbProvenance: report.masterDbProvenance,
          componentPlacementTable: report.componentPlacementTable,
          diagnostics: report.diagnostics,
          supportLoadTable: report.supportLoadTable,
          equipmentTable: report.equipmentTable,
        },
        null,
        2,
      ) : '',
    [report, renderReportPreview],
  );

  const contractJsonString = useMemo(
    () =>
      renderReportPreview ? JSON.stringify(
        {
          schemaVersion: model.schemaVersion,
          summary,
          propertySummary,
          supportLoadSummary: supportSummary,
          reportSummary: {
            reportId: report.reportId,
            schemaVersion: report.schemaVersion,
            methodIds: report.methodIds,
            formulaIds: report.formulaIds,
            masterDbRows: report.masterDbProvenance.length,
          },
          status: validation.status,
          segments: model.segments.map((s) => ({
            id: s.id,
            provenance: s.provenance,
            pipe: s.pipe,
            contents: s.contents,
            insulation: s.insulation,
            operating: s.operating,
            lineClass: s.lineClass,
            component: s.component,
          })),
        },
        null,
        2,
      ) : '',
    [model, summary, propertySummary, supportSummary, report, validation.status, renderReportPreview],
  );

  if (isEmpty) {
    return (
      <div ref={reportRef} data-testid="3d-simplified-model-contract-panel" className="ws-card p-3 text-xs text-slate-400">
      <span hidden data-testid="3d-simplified-gc3d-status">{`${report.calcMethod?.short ?? 'GC3D'}: ${report.gc3dStatus}`}</span>
      <span hidden data-testid="3d-simplified-model-validation-status">{validation.status}</span>
        <div data-testid="3d-simplified-report-panel">
          <p>Open a model to generate a report.</p>
          <div hidden data-testid="3d-simplified-report-summary">Report ID: {report.reportId}</div>
          <pre hidden data-testid="3d-simplified-report-markdown">{reportMarkdown}</pre>
          <pre hidden data-testid="3d-simplified-report-json">{reportJsonString}</pre>
          <pre hidden data-testid="3d-simplified-model-contract-json">{contractJsonString}</pre>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="3d-simplified-model-contract-panel" className="space-y-3 text-xs text-slate-200">
      <span hidden data-testid="3d-simplified-gc3d-status">{`${report.calcMethod?.short ?? 'GC3D'}: ${report.gc3dStatus}`}</span>
      <span hidden data-testid="3d-simplified-model-validation-status">{validation.status}</span>
      <section ref={reportRef} data-testid="3d-simplified-report-panel" className="ws-card">
        <div className="ws-card-header flex-wrap">
          <span className="flex items-center gap-1.5">
            <FileText size={13} className="text-sky-400" aria-hidden="true" />
            <span>3D Simplified Report</span>
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              data-testid="3d-simplified-report-download-md"
              onClick={handleDownloadMarkdown}
              className="ws-btn ws-btn-sm ws-btn-primary"
            >
              <Download size={11} aria-hidden="true" />
              <span>Export MD</span>
            </button>
            <button
              type="button"
              data-testid="3d-simplified-report-download-json"
              onClick={handleDownloadJson}
              className="ws-btn ws-btn-sm ws-btn-success"
            >
              <Download size={11} aria-hidden="true" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewModalOpen(true)}
              title="Open full-screen report preview"
              className="ws-btn ws-btn-sm"
            >
              <Eye size={11} aria-hidden="true" />
              <span>Preview</span>
            </button>
            <span hidden data-testid="3d-simplified-report-status">{report.status}</span>
          </div>
        </div>

        <div className="p-3 space-y-2.5">
          <div
            data-testid="3d-simplified-report-summary"
            className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300"
          >
            <span className="truncate" title={report.reportId}>Report ID: {report.reportId}</span>
            <span className="truncate" title={report.schemaVersion}>Schema: {report.schemaVersion}</span>
            <span className="col-span-2 truncate" title={report.methodIds.join(', ') || 'UNSPECIFIED'}>
              Methods: {report.methodIds.join(', ') || 'UNSPECIFIED'}
            </span>
            <span>Formula count: {report.formulaIds.length}</span>
            <span>Support rows: {report.supportLoadTable.length}</span>
            <span>Segment rows: {report.segmentLoadTable.length}</span>
            <span>Master DB rows: {report.masterDbProvenance.length}</span>
            <span>Diagnostics: {report.diagnostics.length}</span>
          </div>

          <details className="rounded border border-slate-800 bg-slate-950/70 px-2.5 py-1.5">
            <summary className="cursor-pointer text-[11px] font-semibold text-sky-300 select-none">
              Validation Diagnostics ({validation.diagnostics.length})
            </summary>
            <ul
              data-testid="3d-simplified-model-diagnostics"
              className="pl-4 mt-1.5 mb-0 space-y-1 text-[11px] text-slate-300"
            >
              {validation.diagnostics.length === 0 ? (
                <li>No model-contract diagnostics.</li>
              ) : (
                validation.diagnostics.slice(0, 8).map((item, index) => (
                  <li key={`${item.code}-${index}`}>
                    {item.severity} / {item.code}: {item.message}
                  </li>
                ))
              )}
            </ul>
          </details>

          {/* Compact / Expandable Raw Payloads (kept visible in DOM for .innerText() & E2E checks) */}
          <div className="rounded border border-slate-800 bg-[#091020] overflow-hidden">
            <div className="flex items-center justify-between px-2.5 py-1.5 bg-slate-900 border-b border-slate-800">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                <FileCode2 size={12} className="text-slate-400" aria-hidden="true" />
                <span>Report &amp; Schema Payloads</span>
              </span>
              <button
                type="button"
                onClick={() => setPreviewsExpanded((prev) => !prev)}
                className="ws-btn ws-btn-sm ws-btn-ghost py-0.5 px-1.5 text-[10px]"
              >
                {previewsExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                <span>{previewsExpanded ? 'Compact' : 'Expand'}</span>
              </button>
            </div>

            <div className={`p-2 space-y-2 overflow-y-auto ${previewsExpanded ? 'max-h-80' : 'max-h-24'}`}>
              <pre
                data-testid="3d-simplified-report-markdown"
                className={`m-0 rounded border border-slate-800/80 bg-slate-950 p-2 font-mono text-[10px] text-slate-300 whitespace-pre-wrap overflow-auto ${
                  previewsExpanded ? 'max-h-44' : 'max-h-14'
                }`}
              >
                {reportMarkdown}
              </pre>

              <pre
                data-testid="3d-simplified-report-json"
                className={`m-0 rounded border border-slate-800/80 bg-slate-950 p-2 font-mono text-[10px] text-slate-400 overflow-auto ${
                  previewsExpanded ? 'max-h-36' : 'max-h-12'
                }`}
              >
                {reportJsonString}
              </pre>

              <pre
                data-testid="3d-simplified-model-contract-json"
                className={`m-0 rounded border border-slate-800/80 bg-slate-950 p-2 font-mono text-[10px] text-slate-400 overflow-auto ${
                  previewsExpanded ? 'max-h-36' : 'max-h-12'
                }`}
              >
                {contractJsonString}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* Report Preview Modal */}
      {previewModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="3D Simplified Calculation Report Preview"
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="ws-card w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl">
            <div className="ws-card-header">
              <span className="flex items-center gap-2">
                <FileText size={14} className="text-sky-400" />
                <span>3D Simplified Calculation Report Preview</span>
              </span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={handleDownloadMarkdown} className="ws-btn ws-btn-sm ws-btn-primary">
                  <Download size={12} /> Export MD
                </button>
                <button type="button" onClick={handleDownloadJson} className="ws-btn ws-btn-sm ws-btn-success">
                  <Download size={12} /> Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModalOpen(false)}
                  aria-label="Close preview"
                  className="ws-btn ws-btn-sm ws-btn-ghost p-1"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-[#091020] space-y-4 custom-scrollbar">
              <pre className="m-0 rounded-lg border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-200 whitespace-pre-wrap">
                {reportMarkdown}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
