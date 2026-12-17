import { useMemo } from 'react';
import { useAnalysisStore } from '../AnalysisStore';
import {
  build3DSimplifiedModelContract,
  build3DSimplifiedModelSummary,
  build3DSimplifiedPropertySummary,
  validate3DSimplifiedModelContract,
} from './3dSimplifiedModelContract.js';

export function useScreeningModel() {
  const nodes = useAnalysisStore(state => state.nodes);
  const segments = useAnalysisStore(state => state.segments);
  const fittingData = useAnalysisStore(state => state.fittingData);
  const params = useAnalysisStore(state => state.params);
  const verticalAxis = useAnalysisStore(state => state.verticalAxis);
  const model = useMemo(
    () =>
      build3DSimplifiedModelContract({
        nodes,
        segments,
        fittingData,
        params,
        verticalAxis,
        source: '3d-analysis-store',
      }),
    [nodes, segments, fittingData, params, verticalAxis],
  );

  const validation = useMemo(() => validate3DSimplifiedModelContract(model), [model]);
  const summary = useMemo(() => build3DSimplifiedModelSummary(model), [model]);
  const propertySummary = useMemo(() => build3DSimplifiedPropertySummary(model), [model]);
  return { model, validation, summary, propertySummary };
}
