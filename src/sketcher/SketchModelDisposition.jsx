import React, { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useSketchStore } from './SketcherStore.js';
import { useAppStore } from '../store/appStore.js';
import { sketchReadiness } from './adapters/sketchReadiness.js';
import { ModelDispositionBadge } from '../benchmarking/ModelDispositionBadge.jsx';
import { sketchModelDisposition } from '../benchmarking/qualificationPresentation.js';

// Do not turn every large-model edit into a second full model compilation.
// Large models are explicitly unassessed here; the on-demand Readiness tray
// remains authoritative. Never reuse a stale successful readiness badge.
const HEADER_MAX_MEMBERS = 256;
const HEADER_MAX_SOURCE_RECORDS = 512;
export function SketchModelDisposition() {
  const input = useSketchStore(useShallow(s => ({
    nodes: s.nodes, segments: s.segments, sourceModel: s.sourceModel,
    modelRevision: s.modelRevision, designTemperature: s.designTemperature,
    workingPlane: s.workingPlane, sketchCaseProfile: s.sketchCaseProfile,
    lastImportDiagnostics: s.lastImportDiagnostics,
  })));
  const up = useAppStore(s => s.projectFrame.upAxis);
  const readiness = useMemo(() => {
    if (input.segments.length > HEADER_MAX_MEMBERS ||
        (input.sourceModel?.records?.length ?? 0) > HEADER_MAX_SOURCE_RECORDS ||
        Object.keys(input.nodes).length > 2 * HEADER_MAX_MEMBERS
    ) return null;
    return sketchReadiness(input, 'FULL_MODEL', up).analysisStatus;
  }, [input, up]);
  return <ModelDispositionBadge disposition={sketchModelDisposition(readiness)} testId="sketcher-model-disposition" />;
}
