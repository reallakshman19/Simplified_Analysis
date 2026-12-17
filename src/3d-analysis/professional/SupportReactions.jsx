import React from 'react';
import { OccasionalAid } from './OccasionalAid.jsx';
import { SpringAid } from './SpringAid.jsx';
import { SupportScheduleButton } from './SupportScheduleButton.jsx';
import { SUPPORT_LOAD_METHODS } from '../solvers/supportLoadMethods.js';
import SupportLoadCompareTable from '../SupportLoadCompareTable.jsx';
import SupportLoadTable from '../SupportLoadTable.jsx';
import LoadCaseSupportTable from '../LoadCaseSupportTable.jsx';
import WeightDefaultsPanel from '../WeightDefaultsPanel.jsx';

export function SupportReactions({ model, state, current }) {
  const supportLoads = current ? state.viewSupportLoads : null;
  const supportSummary = supportLoads?.summary;
  const methodInfo = SUPPORT_LOAD_METHODS.find(method => method.id === state.supportLoadMethod);

  return (
    <section className="space-y-2 px-2 py-2 text-xs" id="calc3d-support-reactions" aria-labelledby="calc3d-support-reactions-title">
      <h3 id="calc3d-support-reactions-title" className="font-semibold">Support Reactions</h3>
      <div
        data-testid="3d-simplified-support-load-summary"
        className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300"
      >
        <span className="col-span-2 text-[11px] text-slate-300">By {methodInfo?.label ?? state.supportLoadMethod} (set in the toolbar)</span>
        {supportLoads?.pending && <span data-testid="3d-simplified-support-load-running" className="col-span-2 text-[11px] text-sky-300">Running… the loads appear when the solve ends.</span>}
        {supportLoads?.failed && <span data-testid="3d-simplified-support-load-failed" className="col-span-2 text-[11px] text-amber-300">{supportLoads.diagnostics.find((d) => d.code === 'SUPPORT_LOAD_BACKGROUND_FAILED')?.message}</span>}
        <span className="col-span-2 text-[10px] text-slate-400" title={supportLoads?.methodId}>{methodInfo?.note}</span>
        <WeightDefaultsPanel usedOnly settings={state.weightDefaults} onChange={state.setWeightDefaults} defaultsUsed={supportLoads?.defaultsUsed} />
        <span>Total weight N: {supportSummary?.totalSegmentWeight_N ?? 'Unresolved'}</span>
        <span>Total reaction N: {supportSummary?.totalReaction_N ?? 'Unresolved'}</span>
        <span>Imbalance N: {supportSummary?.imbalance_N ?? 'Unresolved'}</span>
        {supportSummary?.unresolvedSegmentCount > 0 && (
          <span className="col-span-2 text-amber-300">
            Known weight {supportSummary.knownSegmentWeight_N} N, known reaction {supportSummary.knownReaction_N} N
          </span>
        )}
        {supportSummary?.unallocatedSegmentCount > 0 && (
          <span className="col-span-2 text-amber-300">
            Unallocated known weight {supportSummary.unallocatedKnownWeight_N} N
          </span>
        )}
      </div>
      <SupportScheduleButton />
      <SpringAid />
      <OccasionalAid />
      {supportLoads && <SupportLoadTable supportLoads={supportLoads} open />}
      <LoadCaseSupportTable loadCases={supportLoads?.pending ? null : supportLoads?.loadCases} />
      <SupportLoadCompareTable model={model} verticalAxis={state.verticalAxis} weightDefaults={state.weightDefaults} />
    </section>
  );
}
