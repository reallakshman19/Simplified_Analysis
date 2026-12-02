import React, { useMemo } from 'react';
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

const panelStyle = {
  borderBottom: '1px solid #334155',
  background: 'rgba(2, 6, 23, 0.72)',
  padding: '10px 12px',
  color: '#cbd5e1',
  fontSize: 12,
};

const badgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  border: '1px solid #475569',
  borderRadius: 999,
  padding: '2px 8px',
  fontSize: 11,
  color: '#e2e8f0',
  background: '#0f172a',
};

export function ModelContractPanel() {
  const nodes = useAnalysisStore((state) => state.nodes);
  const segments = useAnalysisStore((state) => state.segments);
  const fittingData = useAnalysisStore((state) => state.fittingData);
  const params = useAnalysisStore((state) => state.params);
  const gc3dStatus = useAnalysisStore((state) => state.overallResult);
  const gc3dDiagnostics = useAnalysisStore((state) => state.solverDiagnostics);
  const toggleSegmentSelection = useAnalysisStore((state) => state.toggleSegmentSelection);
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
    [nodes, segments, fittingData, params]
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
    [model, validation, summary, propertySummary, supportLoads, gc3dStatus, gc3dDiagnostics]
  );

  const reportMarkdown = useMemo(
    () => create3DSimplifiedReportMarkdown(report),
    [report]
  );

  const handleDownloadMarkdown = () => {
    download3DSimplifiedReportText({
      filename: make3DSimplifiedReportFilename({
        report,
        extension: 'md',
      }),
      content: reportMarkdown,
      mimeType: 'text/markdown;charset=utf-8',
    });
  };

  const handleDownloadJson = () => {
    download3DSimplifiedReportText({
      filename: make3DSimplifiedReportFilename({
        report,
        extension: 'json',
      }),
      content: JSON.stringify(report, null, 2),
      mimeType: 'application/json;charset=utf-8',
    });
  };

  return (
    <div data-testid="3d-simplified-model-contract-panel" style={panelStyle}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <strong style={{ color: '#e0f2fe' }}>Model Contract</strong>

        <span data-testid="3d-simplified-gc3d-status" style={badgeStyle}>GC3D: {report.gc3dStatus}</span>
        <span data-testid="3d-simplified-model-validation-status" style={badgeStyle}>
          {validation.status}
        </span>
      </div>
      {missingSection && (
        <div style={{ color: '#fde68a', margin: '8px 0' }}>
          <p role="alert">Pipe dimensions are missing. Enter the project outside diameter and wall thickness in Segment Properties.</p>
          <button type="button" style={badgeStyle} onClick={() => toggleSegmentSelection(missingSection.data.segmentId, false)}>
            Edit dimensions for {missingSection.data.segmentId}
          </button>
        </div>
      )}

      <div
        data-testid="3d-simplified-imported-model-summary"
        style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}
      >
        <span>Nodes: {summary.nodes}</span>
        <span>Segments: {summary.segments}</span>
        <span>Components: {summary.components}</span>
        <span>Supports: {summary.supports}</span>
      </div>

      <div
        data-testid="3d-simplified-property-contract-summary"
        style={{
          marginTop: 8,
          borderTop: '1px solid #1e293b',
          paddingTop: 8,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 4,
        }}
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

      <div
        data-testid="3d-simplified-support-load-summary"
        style={{
          marginTop: 8,
          borderTop: '1px solid #1e293b',
          paddingTop: 8,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 4,
        }}
      >
        <span>Support-load method: {supportLoads.methodId}</span>
        <span>Total weight N: {supportLoads.summary.totalSegmentWeight_N ?? 'Unresolved'}</span>
        <span>Total reaction N: {supportLoads.summary.totalReaction_N ?? 'Unresolved'}</span>
        <span>Imbalance N: {supportLoads.summary.imbalance_N ?? 'Unresolved'}</span>
        {supportLoads.summary.unresolvedSegmentCount > 0 && (
          <span>Known weight {supportLoads.summary.knownSegmentWeight_N} N, known reaction {supportLoads.summary.knownReaction_N} N</span>
        )}
        {supportLoads.summary.unallocatedSegmentCount > 0 && (
          <span>Unallocated known weight {supportLoads.summary.unallocatedKnownWeight_N} N</span>
        )}
      </div>

      <div
        data-testid="3d-simplified-support-load-table"
        style={{
          marginTop: 8,
          border: '1px solid #1e293b',
          borderRadius: 6,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr 1fr',
            background: '#0f172a',
            color: '#e2e8f0',
            padding: '4px 6px',
            fontWeight: 700,
          }}
        >
          <span>Support</span>
          <span>Node</span>
          <span>Reaction N</span>
          <span>Reaction kgf</span>
        </div>

        {supportLoads.supportReactions.length === 0 ? (
          <div style={{ padding: '6px', color: '#fca5a5' }}>
            No support reactions calculated.
          </div>
        ) : (
          supportLoads.supportReactions.map((support) => (
            <div
              key={support.supportId}
              data-testid={`3d-simplified-support-reaction-${support.supportId}`}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr 1fr',
                padding: '4px 6px',
                borderTop: '1px solid #1e293b',
              }}
            >
              <span>{support.supportId}</span>
              <span>{support.nodeId}</span>
              <span>{support.reaction_N ?? 'Unresolved'}</span>
              <span>{support.reaction_kgf ?? 'Unresolved'}</span>
            </div>
          ))
        )}
      </div>

      <div
        data-testid="3d-simplified-report-panel"
        style={{
          marginTop: 8,
          border: '1px solid #1e293b',
          borderRadius: 6,
          background: '#020617',
          padding: 8,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
          <strong style={{ color: '#e0f2fe' }}>3D Simplified Report</strong>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              data-testid="3d-simplified-report-download-md"
              onClick={handleDownloadMarkdown}
              style={{
                border: '1px solid #2563eb',
                borderRadius: 6,
                background: '#1d4ed8',
                color: '#e0f2fe',
                padding: '3px 8px',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              Export MD
            </button>

            <button
              type="button"
              data-testid="3d-simplified-report-download-json"
              onClick={handleDownloadJson}
              style={{
                border: '1px solid #0f766e',
                borderRadius: 6,
                background: '#0f766e',
                color: '#ccfbf1',
                padding: '3px 8px',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              Export JSON
            </button>

            <span data-testid="3d-simplified-report-status" style={badgeStyle}>
              {report.status}
            </span>
          </div>
        </div>

        <div
          data-testid="3d-simplified-report-summary"
          style={{
            marginTop: 8,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 4,
          }}
        >
          <span>Report ID: {report.reportId}</span>
          <span>Schema: {report.schemaVersion}</span>
          <span>Methods: {report.methodIds.join(', ') || 'UNSPECIFIED'}</span>
          <span>Formula count: {report.formulaIds.length}</span>
          <span>Support rows: {report.supportLoadTable.length}</span>
          <span>Segment rows: {report.segmentLoadTable.length}</span>
          <span>Master DB rows: {report.masterDbProvenance.length}</span>
          <span>Diagnostics: {report.diagnostics.length}</span>
        </div>

        <pre
          data-testid="3d-simplified-report-markdown"
          style={{
            marginTop: 8,
            maxHeight: 180,
            overflow: 'auto',
            background: '#0f172a',
            border: '1px solid #1e293b',
            borderRadius: 6,
            padding: 8,
            fontSize: 10,
            color: '#cbd5e1',
            whiteSpace: 'pre-wrap',
          }}
        >
          {reportMarkdown}
        </pre>

        <pre
          data-testid="3d-simplified-report-json"
          style={{
            marginTop: 8,
            maxHeight: 120,
            overflow: 'auto',
            background: '#0f172a',
            border: '1px solid #1e293b',
            borderRadius: 6,
            padding: 8,
            fontSize: 10,
            color: '#94a3b8',
          }}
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
            2
          )}
        </pre>
      </div>

      <details style={{ marginTop: 8 }}>
        <summary style={{ cursor: 'pointer', color: '#93c5fd' }}>Diagnostics</summary>
        <ul data-testid="3d-simplified-model-diagnostics" style={{ paddingLeft: 16, margin: '6px 0 0' }}>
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

      <pre
        data-testid="3d-simplified-model-contract-json"
        style={{
          marginTop: 8,
          maxHeight: 110,
          overflow: 'auto',
          background: '#020617',
          border: '1px solid #1e293b',
          borderRadius: 6,
          padding: 8,
          fontSize: 10,
          color: '#94a3b8',
        }}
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
            segments: model.segments.map(s => ({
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
          2
        )}
      </pre>
    </div>
  );
}
