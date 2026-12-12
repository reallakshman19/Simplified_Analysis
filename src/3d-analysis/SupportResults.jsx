import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Table } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAnalysisStore } from './AnalysisStore';
import { SUPPORT_LOAD_METHODS } from './solvers/supportLoadMethods.js';
import SupportLoadCompareTable from './SupportLoadCompareTable.jsx';
import SupportLoadTable from './SupportLoadTable.jsx';
import LoadCaseSupportTable from './LoadCaseSupportTable.jsx';
import WeightDefaultsPanel from './WeightDefaultsPanel.jsx';

export default function SupportResults() {
  const supportLoads = useAnalysisStore(state => state.supportLoads);
  const supportLoadMethod = useAnalysisStore(state => state.supportLoadMethod);
  const verticalAxis = useAnalysisStore(state => state.verticalAxis);
  const weightDefaults = useAnalysisStore(state => state.weightDefaults);
  const setWeightDefaults = useAnalysisStore(state => state.setWeightDefaults);
  const model = useAppStore(state => {
    const context = state.activeReportContext;
    return supportLoads && context?.result?.supportLoads === supportLoads ? context.input?.model : null;
  });
  const [supportsOpen, setSupportsOpen] = useState(true);
  const methodInfo = SUPPORT_LOAD_METHODS.find(method => method.id === supportLoadMethod);
  if (!supportLoads) return <p className="p-2 text-xs text-slate-400">Run 3D Calc to calculate support reactions.</p>;

  return (
    <section className="ws-card">
      <button type="button" onClick={() => setSupportsOpen(open => !open)} aria-expanded={supportsOpen}
        className="ws-card-header w-full cursor-pointer select-none">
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
      </button>

      <div className={supportsOpen ? 'p-3 space-y-2.5' : 'px-3 py-2'}>
        <div
          data-testid="3d-simplified-support-load-summary"
          className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300"
        >
          <span className="col-span-2 text-[11px] text-slate-300">By {methodInfo?.label ?? supportLoadMethod} (set in the toolbar)</span>
          {supportLoads.pending && <span data-testid="3d-simplified-support-load-running" className="col-span-2 text-[11px] text-sky-300">Running… the loads appear when the solve ends.</span>}
          {supportLoads.failed && <span data-testid="3d-simplified-support-load-failed" className="col-span-2 text-[11px] text-amber-300">{supportLoads.diagnostics.find((d) => d.code === 'SUPPORT_LOAD_BACKGROUND_FAILED')?.message}</span>}
          <span className="col-span-2 text-[10px] text-slate-400" title={supportLoads.methodId}>{methodInfo?.note}</span>
          <WeightDefaultsPanel usedOnly settings={weightDefaults} onChange={setWeightDefaults} defaultsUsed={supportLoads.defaultsUsed} />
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

        <SupportLoadTable supportLoads={supportLoads} open={supportsOpen} />
        {supportsOpen && <LoadCaseSupportTable loadCases={supportLoads.pending ? null : supportLoads.loadCases} />}
        {supportsOpen && model && <SupportLoadCompareTable model={model} verticalAxis={verticalAxis} weightDefaults={weightDefaults} />}
      </div>
    </section>
  );
}
