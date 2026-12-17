import React from 'react';
import { useAnalysisStore } from '../AnalysisStore';
import { usesBeamElementFEA } from '../model/solverWorkflow.js';
import { selectResult } from '../view/resultNavigation.js';

export function RigidsPanel() {
  const segments = useAnalysisStore(state => state.segments);
  const selected = useAnalysisStore(state => state.selectedSegmentIds);
  const setRigid = useAnalysisStore(state => state.setSegmentRigid);
  const beamElementFEA = useAnalysisStore(usesBeamElementFEA);
  const members = segments.filter(segment => segment.rigid === true);

  return (
    <section id="calc3d-rigids" className="ws-card min-w-0" aria-label="Rigid members">
      <header className="ws-card-header">Rigid members <span className="text-slate-400">{members.length}</span></header>
      <div className="space-y-2 p-3 text-xs text-slate-300">
        {members.length === 0 ? <p>Right-click a straight pipe and choose Add rigid to insert a catalog valve or flange.</p> :
          <>
            <p>Beam-element FEA places each rigid member’s weight at its midpoint and solves it without deformation.</p>
            {!beamElementFEA && <p className="text-amber-300">Select Beam-element FEA to use rigid behavior for the full analysis.</p>}
            <ul className="divide-y divide-slate-700">
              {members.map(({ id, startNode, endNode, masterDbProvenance }) => (
                <li key={id} className="flex items-center gap-2 py-1.5">
                  <button type="button" className={`ws-btn ws-btn-sm min-w-0 flex-1 justify-start ${selected.has(id) ? 'ws-btn-primary' : ''}`}
                    onClick={() => selectResult(id, 'pipe')} title={`${startNode} → ${endNode}`}>
                    <span className="truncate">{masterDbProvenance?.displayName ?? id} · {startNode} → {endNode}</span>
                  </button>
                  <button type="button" className="ws-btn ws-btn-sm shrink-0" aria-label={`Clear rigid ${id}`}
                    title="Clear the rigid assignment and keep the member" onClick={() => setRigid(id, false)}>Clear rigid</button>
                </li>
              ))}
            </ul>
          </>}
      </div>
    </section>
  );
}
