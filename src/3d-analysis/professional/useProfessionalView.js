import { useMemo } from 'react';
import { useAnalysisStore } from '../AnalysisStore';
import { useResultView } from '../view/useResultView.js';
import { primaryRunState } from './runStatus.js';
import { sharedElbowPlan as planElbows } from '../view/elbowGeometry.js';
import { modelCheck } from '../model/modelCheck.js';
export function useProfessionalView() { const state = useAnalysisStore(), v = useResultView(); const run = primaryRunState(state); return { state, run, view: run.current ? v : { ...v, ds: null, current: null, cases: [], supportLoads: null } }; }
export function useModelChecks() {
    const nodes = useAnalysisStore(s => s.nodes), segments = useAnalysisStore(s => s.segments), verticalAxis = useAnalysisStore(s => s.verticalAxis), loadCases = useAnalysisStore(s => s.loadCases), calcMethod = useAnalysisStore(s => s.calcMethod), codeBasis = useAnalysisStore(s => s.codeBasis);
    return useMemo(() => modelCheck({ nodes, segments, verticalAxis, calcMethod, codeBasis, elbowPlan: planElbows({ nodes, segments, verticalAxis, loadCases }) }), [nodes, segments, verticalAxis, loadCases, calcMethod, codeBasis]);
}
