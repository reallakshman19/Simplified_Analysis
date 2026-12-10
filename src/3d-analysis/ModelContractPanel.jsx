import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  Eye,
  FileCode2,
  FileText,
  FolderOpen,
  PenTool,
  Table,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAnalysisStore } from './AnalysisStore';
import {
  build3DSimplifiedModelContract,
  build3DSimplifiedModelSummary,
  build3DSimplifiedPropertySummary,
  validate3DSimplifiedModelContract,
} from './model/3dSimplifiedModelContract.js';
import { SUPPORT_LOAD_METHODS, VERTICAL_AXES } from './solvers/supportLoadMethods.js';
import { solveSupportLoadsCached } from './solvers/supportLoadCache.js';
import { METHOD_GROUPS, methodsOf } from './methods/registry.js';
import SupportLoadCompareTable from './SupportLoadCompareTable.jsx';
import WeightDefaultsPanel from './WeightDefaultsPanel.jsx';
import {
  create3DSimplifiedReport,
  create3DSimplifiedReportMarkdown,
} from './reporting/create3DSimplifiedReport.js';
import { CALC_METHODS } from '../core/solvers/gc3d/calcMethods.js';
import {
  download3DSimplifiedReportText,
  make3DSimplifiedReportFilename,
} from './reporting/download3DSimplifiedReport.js';
import { StatusBadge } from '../ui';

export function ModelContractPanel({
  onJumpToProperties,
  sectionRefs = {},
  propertiesSection = null,
  stressSection = null,
}) {
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const nodes = useAnalysisStore((state) => state.nodes);
  const segments = useAnalysisStore((state) => state.segments);
  const fittingData = useAnalysisStore((state) => state.fittingData);
  const params = useAnalysisStore((state) => state.params);
  const supportLoadMethod = useAnalysisStore((state) => state.supportLoadMethod);
  const verticalAxis = useAnalysisStore((state) => state.verticalAxis);
  const setSupportLoadMethod = useAnalysisStore((state) => state.setSupportLoadMethod);
  const setVerticalAxis = useAnalysisStore((state) => state.setVerticalAxis);
  const weightDefaults = useAnalysisStore((state) => state.weightDefaults);
  const backgroundRun = useAnalysisStore((state) => state.backgroundRun);
  const setWeightDefaults = useAnalysisStore((state) => state.setWeightDefaults);
  const gc3dStatus = useAnalysisStore((state) => state.overallResult);
  const gc3dDiagnostics = useAnalysisStore((state) => state.solverDiagnostics);
  const calcMethodId = useAnalysisStore((state) => state.calcMethod);
  const forceConvention = useAnalysisStore((state) => state.forceConvention);
  const nozzleChecks = useAnalysisStore((state) => state.nozzleChecks);
  const toggleSegmentSelection = useAnalysisStore((state) => state.toggleSegmentSelection);
  const [previewsExpanded, setPreviewsExpanded] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [supportsOpen, setSupportsOpen] = useState(true);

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
  const supportLoads = useMemo(
    () => solveSupportLoadsCached(model, { method: supportLoadMethod, verticalAxis, weightDefaults }),
    // backgroundRun: read again when Frame (PCD) ends; its result is then in the cache.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, supportLoadMethod, verticalAxis, weightDefaults, backgroundRun],
  );
  const methodInfo = SUPPORT_LOAD_METHODS.find((m) => m.id === supportLoadMethod);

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
        calcMethod: { id: calcMethodId, label: CALC_METHODS.find((m) => m.id === calcMethodId)?.label, short: CALC_METHODS.find((m) => m.id === calcMethodId)?.short, forceConvention },
        nozzleChecks: nozzleChecks || [],
      }),
    [model, validation, summary, propertySummary, supportLoads, gc3dStatus, gc3dDiagnostics, calcMethodId, forceConvention, nozzleChecks],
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

  const isEmpty = summary.segments === 0;
  const statusGuidance = isEmpty
    ? 'Awaiting piping model — import from Home/Viewer, Sketcher, or PCF.'
    : missingSection
      ? 'Action required — enter outside diameter and wall thickness for highlighted segments.'
      : 'Geometry and model contract loaded for screening.';

  const reportJsonString = useMemo(
    () =>
      JSON.stringify(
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
      ),
    [report],
  );

  const contractJsonString = useMemo(
    () =>
      JSON.stringify(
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
      ),
    [model, summary, propertySummary, supportLoads.summary, report, validation.status],
  );

  if (isEmpty) {
    return (
      <div data-testid="3d-simplified-model-contract-panel" className="space-y-3 text-xs text-slate-200">
        <section ref={sectionRefs.summaryRef} className="ws-card">
          <div className="ws-card-header">
            <span className="flex items-center gap-1.5">
              <ClipboardList size={13} className="text-sky-400" aria-hidden="true" />
              <span>Model Intake Guide</span>
            </span>
            <StatusBadge status="NOT_RUN" label="Awaiting Model" />
          </div>
          <div className="p-3 space-y-3">
            <p className="m-0 text-[11.5px] text-slate-300 leading-relaxed">
              Import piping geometry from <strong className="text-slate-100">Home/Viewer</strong>, draw in{' '}
              <strong className="text-slate-100">Sketcher</strong>, or load a <strong className="text-slate-100">PCF</strong> file to run 3D guided-cantilever screening and support reactions.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="ws-btn ws-btn-sm ws-btn-primary"
              >
                <FolderOpen size={12} aria-hidden="true" />
                <span>Home / Viewer</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('sketcher')}
                className="ws-btn ws-btn-sm"
              >
                <PenTool size={12} aria-hidden="true" />
                <span>Sketcher</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('pcf')}
                className="ws-btn ws-btn-sm"
              >
                <Table size={12} aria-hidden="true" />
                <span>PCF Table</span>
              </button>
            </div>
            <div
              data-testid="3d-simplified-imported-model-summary"
              className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-800"
            >
              <div className="ws-kpi">
                <span className="ws-kpi-value text-xs font-semibold text-slate-300">Nodes: 0</span>
              </div>
              <div className="ws-kpi">
                <span className="ws-kpi-value text-xs font-semibold text-slate-300">Segments: 0</span>
              </div>
              <div className="ws-kpi">
                <span className="ws-kpi-value text-xs font-semibold text-slate-300">Components: 0</span>
              </div>
              <div className="ws-kpi">
                <span className="ws-kpi-value text-xs font-semibold text-slate-300">Supports: 0</span>
              </div>
            </div>
          </div>
        </section>

        {propertiesSection}
        {stressSection}

        {/* Quiet collapsed contract details when no model is loaded */}
        <details className="ws-card">
          <summary className="ws-card-header cursor-pointer select-none list-none">
            <span className="text-slate-400">Schema &amp; Contract Placeholders (No Model)</span>
            <ChevronDown size={13} className="text-slate-400" />
          </summary>
          <div className="p-3 space-y-2 text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5 flex-wrap">
              <StatusBadge
                data-testid="3d-simplified-gc3d-status"
                status={report.gc3dStatus}
                label={`${report.calcMethod?.short ?? 'GC3D'}: ${report.gc3dStatus}`}
              />
              <StatusBadge
                data-testid="3d-simplified-model-validation-status"
                status={validation.status}
                label={validation.status}
              />
            </div>
            <div data-testid="3d-simplified-property-contract-summary" className="grid grid-cols-2 gap-1">
              <span>Pipe segments: {propertySummary.pipeSegments}</span>
              <span>Component segments: {propertySummary.componentSegments}</span>
            </div>
            <div data-testid="3d-simplified-support-load-summary" ref={sectionRefs.supportRef}>
              <span>Support-load method: {supportLoads.methodId}</span>
            </div>
            <div data-testid="3d-simplified-support-load-table" />
            <div ref={sectionRefs.reportRef} data-testid="3d-simplified-report-panel">
              <div data-testid="3d-simplified-report-summary">Report ID: {report.reportId}</div>
              <pre data-testid="3d-simplified-report-markdown" className="hidden">{reportMarkdown}</pre>
              <pre data-testid="3d-simplified-report-json" className="hidden">{reportJsonString}</pre>
              <pre data-testid="3d-simplified-model-contract-json" className="hidden">{contractJsonString}</pre>
            </div>
          </div>
        </details>
      </div>
    );
  }

  return (
    <div data-testid="3d-simplified-model-contract-panel" className="space-y-3 text-xs text-slate-200">
      {/* 1. Status & Model Summary Card */}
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
              label={`${report.calcMethod?.short ?? 'GC3D'}: ${report.gc3dStatus}`}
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

      {/* 2. Support Reactions Card */}
      <section ref={sectionRefs.supportRef} className="ws-card">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setSupportsOpen((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSupportsOpen((prev) => !prev);
            }
          }}
          className="ws-card-header cursor-pointer select-none"
        >
          <span className="flex items-center gap-1.5">
            <Table size={13} className="text-sky-400" aria-hidden="true" />
            <span>Support Reactions</span>
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] text-slate-400">
              {supportLoads.supportReactions.length} support{supportLoads.supportReactions.length === 1 ? '' : 's'}
            </span>
            {supportsOpen ? <ChevronUp size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
          </div>
        </div>

        <div className={supportsOpen ? 'p-3 space-y-2.5' : 'px-3 py-2'}>
          <div
            data-testid="3d-simplified-support-load-summary"
            className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300"
          >
            <label className="col-span-2 flex items-center gap-2">
              <span className="text-slate-400">Method</span>
              <select
                data-testid="3d-simplified-support-load-method"
                className="ws-select flex-1 py-1 px-2 text-xs"
                value={supportLoadMethod}
                onChange={(e) => setSupportLoadMethod(e.target.value)}
                onClick={(e) => e.stopPropagation()}
              >
                {METHOD_GROUPS.map((group) => {
                  const options = methodsOf('supportLoad').filter((m) => m.group === group);
                  return options.length ? (
                    <optgroup key={group} label={group}>
                      {options.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                    </optgroup>
                  ) : null;
                })}
              </select>
            </label>
            {supportLoadMethod !== 'EQUAL_SHARE' && (
              <label className="col-span-2 flex items-center gap-2">
                <span className="text-slate-400">Vertical axis (up)</span>
                <select
                  data-testid="3d-simplified-support-load-vertical-axis"
                  className="ws-select w-16 py-1 px-2 text-xs"
                  value={verticalAxis}
                  onChange={(e) => setVerticalAxis(e.target.value)}
                >
                  {VERTICAL_AXES.map((axis) => <option key={axis} value={axis}>{axis}</option>)}
                </select>
                <span className="text-[10px] text-slate-500">default Z (PCF up); change if your model is Y-up</span>
              </label>
            )}
            {supportLoads.pending && <span data-testid="3d-simplified-support-load-running" className="col-span-2 text-[11px] text-sky-300">Running… the loads appear when the solve ends.</span>}
            {supportLoads.failed && <span data-testid="3d-simplified-support-load-failed" className="col-span-2 text-[11px] text-amber-300">{supportLoads.diagnostics.find((d) => d.code === 'SUPPORT_LOAD_BACKGROUND_FAILED')?.message}</span>}
            <span className="col-span-2 text-[10px] text-slate-400" title={supportLoads.methodId}>{methodInfo?.note}</span>
            <WeightDefaultsPanel settings={weightDefaults} onChange={setWeightDefaults} defaultsUsed={supportLoads.defaultsUsed} />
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

          <div
            data-testid="3d-simplified-support-load-table"
            className={`ws-table-wrap ${supportsOpen ? 'max-h-44' : 'max-h-0 border-0 overflow-hidden'}`}
          >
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
                      <td className="ws-td font-mono">
                        {support.reaction_N ?? 'Unresolved'}
                        {support.released && <span className="ml-1 text-amber-300" title="This rest support would pull down, so it is released (the pipe lifts off it).">lifted off</span>}
                        {support.notVertical && <span className="ml-1 text-slate-400" title="This support is free in the vertical axis (for example a side guide), so it takes no weight.">not vertical</span>}
                        {support.pullsDown && <span className="ml-1 text-amber-300" title="The frame keeps this support two-way, and it pulls the pipe down. A rest support would lift off; compare three-moment.">pulls down</span>}
                      </td>
                      <td className="ws-td font-mono">{support.reaction_kgf ?? 'Unresolved'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {supportsOpen && <SupportLoadCompareTable model={model} verticalAxis={verticalAxis} weightDefaults={weightDefaults} />}
        </div>
      </section>

      {/* 3. Properties & Nodal Stress (docked cleanly before Export & Console) */}
      {propertiesSection}
      {stressSection}

      {/* 4. Report & Export Card */}
      <section ref={sectionRefs.reportRef} data-testid="3d-simplified-report-panel" className="ws-card">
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
