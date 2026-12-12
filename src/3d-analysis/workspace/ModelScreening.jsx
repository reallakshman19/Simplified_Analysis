import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAnalysisStore } from '../AnalysisStore';
import GeometryTable from '../GeometryTable.jsx';

export function ModelScreening({ summary, propertySummary, onJumpToProperties }) {
  const diagnostics = useAnalysisStore(state => state.solverDiagnostics);
  const selectSegments = useAnalysisStore(state => state.selectSegments);
  const missingSection = diagnostics.find(({ code }) => code === 'GC3D_PIPE_SECTION_MISSING');
  const statusGuidance = summary.segments === 0
    ? 'Open a project or load piping geometry to begin screening.'
    : missingSection
      ? 'Enter outside diameter and wall thickness for highlighted segments.'
      : 'Piping geometry is available for screening.';

  return (
    <div className="space-y-3 text-xs" data-testid="3d-simplified-screening-content">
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
                selectSegments([missingSection.data.segmentId]);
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
      {summary.segments > 0 && <GeometryTable />}
    </div>
  );
}
