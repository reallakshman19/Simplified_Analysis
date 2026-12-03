import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, ClipboardList, Download, FileCode2, FileText, Table } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import {
  build3DSimplifiedModelContract,
  build3DSimplifiedModelSummary,
  build3DSimplifiedPropertySummary,
  validate3DSimplifiedModelContract,
} from './model/3dSimplifiedModelContract.js';
import { solve3DSimplifiedSupportLoads } from './solvers/supportLoadSolver.js';
import {
  create3DSimplifiedReport,
  create3DSimplifiedReportMarkdown,
} from './reporting/create3DSimplifiedReport.js';
import {
  download3DSimplifiedReportText,
  make3DSimplifiedReportFilename,
} from './reporting/download3DSimplifiedReport.js';
import { StatusBadge } from '../ui';

export function ModelContractPanel({ onJumpToProperties, sectionRefs = {} }) {
  const nodes = useAnalysisStore((state) => state.nodes);
  const segments = useAnalysisStore((state) => state.segments);
  const fittingData = useAnalysisStore((state) => state.fittingData);
  const params = useAnalysisStore((state) => state.params);
  const gc3dStatus = useAnalysisStore((state) => state.overallResult);
  const gc3dDiagnostics = useAnalysisStore((state) => state.solverDiagnostics);
  const toggleSegmentSelection = useAnalysisStore((state) => state.toggleSegmentSelection);
  const [previewsExpanded, setPreviewsExpanded] = useState(false);

  const missingSection = gc3dDiagnostics.find(({ code }) => code === 'GC3D_PIPE_SECTION_MISSING');

  const model = useMemo(
    () =>
      build3DSimplifiedModelContract({
        nodes,
        segments,
        fittingData,
        params,
        source: '3d-analysis-store',
      }),
    [nodes, segments, fittingData, params],
  );

  const validation = useMemo(() => validate3DSimplifiedModelContract(model), [model]);
  const summary = useMemo(() => build3DSimplifiedModelSummary(model), [model]);
  const propertySummary = useMemo(() => build3DSimplifiedPropertySummary(model), [model]);
  const supportLoads = useMemo(() => solve3DSimplifiedSupportLoads(model), [model]);

  const report = useMemo(
    () =>
      create3DSimplifiedReport({
        model,
        validation,
        summary,
        propertySummary,
        supportLoads,
        gc3dStatus,
        gc3dDiagnostics,
      }),
    [model, validation, summary, propertySummary, supportLoads, gc3dStatus, gc3dDiagnostics],
  );

  const reportMarkdown = useMemo(
    () => create3DSimplifiedReportMarkdown(report),
    [report],
  );

  const handleDownloadMarkdown = () => {
    download3DSimplifiedReportText({
      filename: make3DSimplifiedReportFilename({ report, extension: 'md' }),
      content: reportMarkdown,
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

  const statusGuidance =
    summary.segments === 0
      ? 'Awaiting piping model — import from Home/Viewer, Sketcher, or PCF.'
      : missingSection
        ? 'Action required — enter outside diameter and wall thickness for highlighted segments.'
        : 'Geometry and model contract loaded for screening.';

  return (
    <div data-testid="3d-simplified-model-contract-panel" className="space-y-3 text-xs text-slate-200">
      {/* Status & Model Summary Card */}
      <section ref={sectionRefs.summaryRef} className="ws-card">
        <div className="ws-card-header flex-wrap">
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <ClipboardList size={13} className="text-sky-400" aria-hidden="true" />
            <span>Model &amp; Screening</span>
          </span>
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            <StatusBadge
              data-testid="3d-simplified-gc3d-status"
              status={report.gc3dStatus}
              label={`GC3D: ${report.gc3dStatus}`}
            />
            <StatusBadge
              data-testid="3d-simplified-model-validation-status"
              status={validation.status}
              label={validation.status}
            />
          </div>
        </div>

        <div className="p-3 space-y-2.5">
          <p className="m-0 text-[11px] text-slate-300 leading-snug">{statusGuidance}</p>

          {missingSection && (
            <div className="rounded-md bg-amber-950/60 border border-amber-500/60 p-2.5 text-amber-100 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle size={14} className="text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <p role="alert" className="m-0 text-[11px] leading-snug">
                  Pipe dimensions are missing. Enter the project outside diameter and wall thickness in Segment Properties.
                </p>
              </div>
              <button
                type="button"
                className="ws-btn ws-btn-sm ws-btn-primary"
                onClick={() => {
                  toggleSegmentSelection(missingSection.data.segmentId, false);
                  onJumpToProperties?.();
                }}
              >
                Edit dimensions for {missingSection.data.segmentId}
              </button>
            </div>
          )}

          {/* 4 KPI Tiles preserving exact text labels */}
          <div
            data-testid="3d-simplified-imported-model-summary"
            className="grid grid-cols-2 gap-1.5"
          >
            <div className="ws-kpi">
              <span className="ws-kpi-value text-xs font-semibold text-slate-100">Nodes: {summary.nodes}</span>
            </div>
            <div className="ws-kpi">
              <span className="ws-kpi-value text-xs font-semibold text-slate-100">Segments: {summary.segments}</span>
            </div>
            <div className="ws-kpi">
              <span className="ws-kpi-value text-xs font-semibold text-slate-100">Components: {summary.components}</span>
            </div>
            <div className="ws-kpi">
              <span className="ws-kpi-value text-xs font-semibold text-slate-100">Supports: {summary.supports}</span>
            </div>
          </div>

          {/* Property Contract Summary */}
          <div
            data-testid="3d-simplified-property-contract-summary"
            className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300"
          >
            <span>Pipe segments: {propertySummary.pipeSegments}</span>
            <span>Component segments: {propertySummary.componentSegments}</span>
            <span>Materials: {propertySummary.materials.join(', ') || 'UNSPECIFIED'}</span>
            <span>Schedules: {propertySummary.schedules.join(', ') || 'UNSPECIFIED'}</span>
            <span>Ratings: {propertySummary.ratings.join(', ') || 'UNSPECIFIED'}</span>
            <span>Fluid density assigned: {propertySummary.segmentsWithFluidDensity}</span>
            <span>Insulation assigned: {propertySummary.segmentsWithInsulation}</span>
            <span>Component weights assigned: {propertySummary.segmentsWithComponentWeight}</span>
          </div>
        </div>
      </section>

      {/* Support Reactions Card */}
      <section ref={sectionRefs.supportRef} className="ws-card">
        <div className="ws-card-header">
          <span className="flex items-center gap-1.5">
            <Table size={13} className="text-sky-400" aria-hidden="true" />
            <span>Support Reactions</span>
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {supportLoads.supportReactions.length} support{supportLoads.supportReactions.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="p-3 space-y-2.5">
          <div
            data-testid="3d-simplified-support-load-summary"
            className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300"
          >
            <span className="col-span-2 font-mono text-[10.5px] text-slate-400 truncate" title={supportLoads.methodId}>
              Support-load method: {supportLoads.methodId}
            </span>
            <span>Total weight N: {supportLoads.summary.totalSegmentWeight_N ?? 'Unresolved'}</span>
            <span>Total reaction N: {supportLoads.summary.totalReaction_N ?? 'Unresolved'}</span>
            <span>Imbalance N: {supportLoads.summary.imbalance_N ?? 'Unresolved'}</span>
            {supportLoads.summary.unresolvedSegmentCount > 0 && (
              <span className="col-span-2 text-amber-300">
                Known weight {supportLoads.summary.knownSegmentWeight_N} N, known reaction {supportLoads.summary.knownReaction_N} N
              </span>
            )}
            {supportLoads.summary.unallocatedSegmentCount > 0 && (
              <span className="col-span-2 text-amber-300">
                Unallocated known weight {supportLoads.summary.unallocatedKnownWeight_N} N
              </span>
            )}
          </div>

          <div data-testid="3d-simplified-support-load-table" className="ws-table-wrap max-h-44">
            <table className="ws-table">
              <thead>
                <tr>
                  <th className="ws-th">Support</th>
                  <th className="ws-th">Node</th>
                  <th className="ws-th">Reaction N</th>
                  <th className="ws-th">Reaction kgf</th>
                </tr>
              </thead>
              <tbody>
                {supportLoads.supportReactions.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="ws-td text-slate-400 text-center py-3">
                      No support reactions calculated.
                    </td>
                  </tr>
                ) : (
                  supportLoads.supportReactions.map((support) => (
                    <tr
                      key={support.supportId}
                      data-testid={`3d-simplified-support-reaction-${support.supportId}`}
                    >
                      <td className="ws-td font-mono text-sky-300">{support.supportId}</td>
                      <td className="ws-td font-mono">{support.nodeId}</td>
                      <td className="ws-td font-mono">{support.reaction_N ?? 'Unresolved'}</td>
                      <td className="ws-td font-mono">{support.reaction_kgf ?? 'Unresolved'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Report & Export Card */}
      <section ref={sectionRefs.reportRef} data-testid="3d-simplified-report-panel" className="ws-card">
        <div className="ws-card-header flex-wrap">
          <span className="flex items-center gap-1.5">
            <FileText size={13} className="text-sky-400" aria-hidden="true" />
            <span>3D Simplified Report</span>
          </span>
          <div className="flex items-center gap-1.5">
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
            <StatusBadge
              data-testid="3d-simplified-report-status"
              status={report.status}
              label={report.status}
            />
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
                <span>Report & Schema Payloads</span>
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
                {JSON.stringify(
                  {
                    schemaVersion: report.schemaVersion,
                    reportId: report.reportId,
                    status: report.status,
                    gc3dStatus: report.gc3dStatus,
                    methodIds: report.methodIds,
                    formulaIds: report.formulaIds,
                    supportLoadSummary: report.supportLoadSummary,
                    masterDbProvenance: report.masterDbProvenance,
                    componentPlacementTable: report.componentPlacementTable,
                    diagnostics: report.diagnostics,
                    supportLoadTable: report.supportLoadTable,
                  },
                  null,
                  2,
                )}
              </pre>

              <pre
                data-testid="3d-simplified-model-contract-json"
                className={`m-0 rounded border border-slate-800/80 bg-slate-950 p-2 font-mono text-[10px] text-slate-400 overflow-auto ${
                  previewsExpanded ? 'max-h-36' : 'max-h-12'
                }`}
              >
                {JSON.stringify(
                  {
                    schemaVersion: model.schemaVersion,
                    summary,
                    propertySummary,
                    supportLoadSummary: supportLoads.summary,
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
                )}
              </pre>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
