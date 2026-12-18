import React from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { NOZZLE_LOAD_BASES } from './solvers/nozzleLoadBases.js';
import { useSolveModeView } from './methods/useSolveModeView.js';

/** Where the nozzle check takes its loads (step S3b), and whether the frame loads are still running. */
export default function NozzleLoadBasis({ nodeId }) {
  const basis = useAnalysisStore((s) => s.nozzleLoadBasis);
  const setBasis = useAnalysisStore((s) => s.setNozzleLoadBasis);
  const mode = useSolveModeView();
  const label = NOZZLE_LOAD_BASES.find((b) => b.id === basis)?.label;
  const note = useAnalysisStore((s) => s.solverDiagnostics.find((d) => d.data?.nodeId === nodeId && ['NOZZLE_LOADS_RUNNING', 'NOZZLE_CHECK_NOT_RUN'].includes(d.code)));
  return (
    <div className="grid gap-0.5">
      <label className="grid gap-0.5">
        <span className="ws-label">Nozzle loads from</span>
        {!mode.custom && <span data-testid="3d-simplified-nozzle-load-basis-mode">{label} <span className="text-slate-400">(set by {mode.label})</span></span>}
        <select data-testid="3d-simplified-nozzle-load-basis" className={`ws-input w-full ${mode.custom ? '' : 'hidden'}`} value={basis} onChange={(e) => setBasis(e.target.value)}>
          {NOZZLE_LOAD_BASES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>
      </label>
      <span className="text-[10px] text-slate-400 leading-snug">{NOZZLE_LOAD_BASES.find((b) => b.id === basis)?.note}</span>
      {note && (
        <span data-testid={note.code === 'NOZZLE_LOADS_RUNNING' ? '3d-simplified-nozzle-running' : '3d-simplified-nozzle-not-run'} className={`text-[11px] ${note.code === 'NOZZLE_LOADS_RUNNING' ? 'text-sky-300' : 'text-amber-300'}`}>
          {note.code === 'NOZZLE_LOADS_RUNNING' ? 'Running… the check appears when the frame solve ends.' : note.message}
        </span>
      )}
    </div>
  );
}
