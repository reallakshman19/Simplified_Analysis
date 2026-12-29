import { rowClick } from './view/meshInteraction.js';
import {useAnalysisStore} from './AnalysisStore';
import React from 'react';
import { useViewOptions } from './view/viewOptions.js';
import { useResultView } from './view/useResultView.js';
import { pickStressCategory } from './view/resultView.js';

const num = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');
const ratioClass = (r) => (!Number.isFinite(r) ? 'text-slate-400' : r > 1 ? 'text-red-300' : r > 0.9 ? 'text-amber-300' : 'text-emerald-300');

/**
 * B31.3 code stress from Load cases (PCD), step S6b: SUS (S_L vs Sh), EXP (S_E vs S_A) and OCC
 * (S_L vs 1.33 Sh), one row per pipe member, its highest point. No ratio until the allowables have a source.
 */
export default function CodeStressTable({ code }) {
  const selectedNode=useAnalysisStore(s=>s.selectedNodeId),selectedPipes=useAnalysisStore(s=>s.selectedSegmentIds);
  const picked = useViewOptions(state => state.stressCategory);
  const setPicked = useViewOptions(state => state.setStressCategory);
  const view = useResultView();
  if (!code?.length) return null;
  const current = pickStressCategory(code, view.current?.id, picked);
  return (
    <div data-testid="3d-simplified-code-table" className="space-y-1">
      <div className="flex items-center gap-1 text-[11px]">
        <span className="text-slate-400">Code stress:</span>
        {code.map((c) => (
          <button key={c.id} type="button" data-testid={`3d-simplified-code-pick-${c.id}`}
            aria-pressed={c.id === current.id}
            className={`px-1.5 py-0.5 rounded border ${c.id === current.id ? 'border-sky-400 text-sky-200' : 'border-slate-600 text-slate-400'}`}
            onClick={() => setPicked(c.id)}>
            {c.id} <span className={ratioClass(c.maxRatio)}>{num(c.maxRatio, 2)}</span>
          </button>
        ))}
        <span className="text-slate-400 ml-1">{current.label}{current.codeEdition?' · '+current.codeEdition:''}</span>
        {current.id === 'EXP' && <span className="text-slate-400">· OPE − SUS</span>}
      </div>
      {current.excludedComponents?.length>0&&(
        <p className="m-0 text-[11px] text-amber-300" data-testid="3d-code-stiffness-only">
          Component stiffness only; no local code stress for {current.excludedComponents.join(', ')}. Overall ratio withheld; {Number.isFinite(current.assessedMaxRatio)?'assessed members only '+num(current.assessedMaxRatio,2):'assessed ratio unavailable'}.
        </p>
      )}
      <div className="ws-table-wrap max-h-52">
        <table className="ws-table">
          <thead>
            <tr>
              <th className="ws-th">Member</th>
              <th className="ws-th">Stress MPa</th>
              <th className="ws-th" title="Distance along the solved member from its start">Station mm</th>
              <th className="ws-th">Allowable MPa</th>
              <th className="ws-th">Ratio</th>
              <th className="ws-th" title="Stress intensification used (in-plane = out-of-plane)">SIF</th>
              <th className="ws-th">Note</th>
            </tr>
          </thead>
          <tbody>
            {current.rows.map((r) => (
              <tr key={r.segmentId} data-testid={`3d-simplified-code-row-${current.id}-${r.segmentId}`} data-segment-id={r.segmentId} onClick={e=>rowClick(e,r.segmentId,'code')} className={(selectedPipes.has(r.segmentId)||`elbow ${selectedNode}`===r.segmentId)?'bg-sky-900/40':'cursor-pointer'}>
                <td className="ws-td font-mono text-sky-300" title={`${r.equation}; at ${num(r.position_mm, 0)} mm from its start`}>{r.segmentId}</td>
                <td className="ws-td font-mono">{num(r.stress_MPa)}</td>
                <td className="ws-td font-mono" title={r.meshMemberId??''}>{num(r.position_mm)}</td>
                <td className="ws-td font-mono">{num(r.allowable_MPa)}</td>
                <td className={`ws-td font-mono ${ratioClass(r.ratio)}`} data-testid={`3d-simplified-code-ratio-${current.id}-${r.segmentId}`}>{num(r.ratio, 2)}</td>
                <td className="ws-td font-mono">{num(r.sif, 2)}</td>
                <td className={`ws-td ${/reads low/u.test(r.note ?? '') ? 'text-amber-300' : 'text-slate-400'}`} title={r.warnings.join(' ')}>{r.note ?? (r.warnings.length ? 'see notes' : '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="m-0 text-[10px] text-slate-400 leading-snug">ASME B31.3-2022 eq. (23a–d) and (17), evaluated by PipeComponentData on the solved cases. Stations follow the solved member geometry, including the full arc length of a bend. Each row is the governing result for that member, not necessarily an endpoint.</p>
    </div>
  );
}
