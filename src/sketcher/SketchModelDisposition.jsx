import React, { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useSketchStore } from './SketcherStore.js';
import { useAppStore } from '../store/appStore.js';
import { sketchHeaderReadiness } from './adapters/sketchHeaderReadiness.js';
import { ModelDispositionBadge } from '../benchmarking/ModelDispositionBadge.jsx';
import { sketchModelDisposition } from '../benchmarking/qualificationPresentation.js';

export function SketchModelDisposition() {
  const input = useSketchStore(useShallow(s => ({
    nodes: s.nodes, segments: s.segments, sourceModel: s.sourceModel,
    modelRevision: s.modelRevision, designTemperature: s.designTemperature,
    workingPlane: s.workingPlane, sketchCaseProfile: s.sketchCaseProfile,
    lastImportDiagnostics: s.lastImportDiagnostics,
  })));
  const up = useAppStore(s => s.projectFrame.upAxis);
  const readiness = useMemo(() => sketchHeaderReadiness(input, up), [input, up]);
  return <ModelDispositionBadge disposition={sketchModelDisposition(readiness)} testId="sketcher-model-disposition" />;
}
