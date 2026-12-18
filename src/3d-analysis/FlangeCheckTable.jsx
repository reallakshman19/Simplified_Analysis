import { rowClick, selectResult } from './view/meshInteraction.js';

import React from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { FLANGE_BASES } from './model/flangeCheck.js';
import { useSolveModeView } from './methods/useSolveModeView.js';
import { GASKET_LABELS, GASKET_TYPES } from './flanges/gasketSeating.js';

const num = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');
const ratioClass = (r) => (!Number.isFinite(r) ? 'text-slate-400' : r > 1 ? 'text-red-300' : r > 0.9 ? 'text-amber-300' : 'text-emerald-300');
const STATUS = { WITHIN: 'within', EXCEEDS: 'exceeds', NEEDS_INPUT: 'needs input' };

/** A number typed for one flange: committed on blur or Enter, empty clears it. */
function Typed({ testId, value, placeholder, onCommit }) {
  const commit = (e) => {
    const raw = e.target.value.trim();
    if (raw === '') { if (value != null) onCommit(null); return; }
    const v = Number(raw);
    if (Number.isFinite(v) && v > 0 && v !== value) onCommit(v);
  };
  return (
    <input key={value ?? 'none'} data-testid={testId} type="number" step="any" defaultValue={value ?? ''} placeholder={placeholder}
      className="ws-input w-16 py-0 px-1 text-[11px] font-mono" onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />
  );
}

/**
 * The flange check at every FLANGE (step S8a): Koves-style screen (UG-44(b) form) and the
 * B16.5 pressure-temperature rating, forces from a PCD solver, G by ASME VIII-1 App 2.
 */
export default function FlangeCheckTable() {
  const selectedPipes=useAnalysisStore(s=>s.selectedSegmentIds);
  const result = useAnalysisStore((s) => s.flangeChecks);
  const settings = useAnalysisStore((s) => s.flangeCheck);
  const edit = useAnalysisStore((s) => s.setFlangeCheck);
  const mode = useSolveModeView();
  if (!result) return null;
  const per = settings.perFlange || {};
  return (
    <div data-testid="3d-simplified-flange-table" className="space-y-1 text-[11px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-300">Flange check</span>
        {!mode.custom && <span data-testid="3d-simplified-flange-basis-mode">{FLANGE_BASES.find((b) => b.id === settings.basis)?.label} <span className="text-slate-400">(set by {mode.label})</span></span>}
        <select data-testid="3d-simplified-flange-basis" className={`ws-select py-0.5 px-1 text-[11px] ${mode.custom ? '' : 'hidden'}`} value={settings.basis} onChange={(e) => edit({ basis: e.target.value })}>
          {FLANGE_BASES.map((b) => <option key={b.id} value={b.id} title={b.note}>{b.label}</option>)}
        </select>
        <label className="flex items-center gap-1 text-slate-400">Gasket
          <select data-testid="3d-simplified-flange-gasket-default" className="ws-select py-0.5 px-1 text-[11px]" value={settings.gasket} onChange={(e) => edit({ gasket: e.target.value })}>
            {GASKET_TYPES.map((t) => <option key={t} value={t}>{GASKET_LABELS[t]}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1 text-slate-400" title="Moment factor F_M of UG-44(b); 1 unless your code book gives another value for the class">F_M
          <Typed testId="3d-simplified-flange-fm" value={settings.F_M} placeholder="1" onCommit={(v) => edit({ F_M: v ?? 1 })} />
        </label>
        {result.pending && <span data-testid="3d-simplified-flange-running" className="text-sky-300">Running…</span>}
        {!result.pending && Number.isFinite(result.maxRatio) && (
          <span data-testid="3d-simplified-flange-max" className={ratioClass(result.maxRatio)}>worst {num(result.maxRatio, 2)} at {result.worst}</span>
        )}
        {result.message && <span data-testid="3d-simplified-flange-message" className="text-amber-300">{result.message}</span>}
      </div>
      {!result.pending && result.rows.length > 0 && (
        <div className="ws-table-wrap max-h-52">
          <table className="ws-table">
            <thead>
              <tr>
                <th className="ws-th">Flange</th>
                <th className="ws-th">NPS / class</th>
                <th className="ws-th">Gasket</th>
                <th className="ws-th" title="Gasket reaction diameter, ASME VIII-1 App 2; type a value to override">G mm</th>
                <th className="ws-th" title="B16.5 rating at the operating temperature; type a value to override">P_R psig</th>
                <th className="ws-th">Case</th>
                <th className="ws-th" title="Largest axial force along the flange member">F N</th>
                <th className="ws-th" title="Largest bending moment along the flange member (torsion left out)">M N·m</th>
                <th className="ws-th" title="(16 M + 4 F G) / (π G³ [(P_R − P_D) + F_M P_R])">Koves</th>
                <th className="ws-th" title="Design pressure / rating">P / P_R</th>
                <th className="ws-th">Result</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((r) => (
                <tr key={r.segmentId} data-testid={`3d-simplified-flange-row-${r.segmentId}`} data-segment-id={r.segmentId} onClick={e=>rowClick(e,r.segmentId,'pipe')} className={selectedPipes.has(r.segmentId)?'bg-sky-900/40':'cursor-pointer'}>
                  <td className="ws-td font-mono text-sky-300"><button type="button" className="underline" onClick={()=>selectResult(r.segmentId,'pipe')} aria-label={`Locate ${r.segmentId}`}>{r.segmentId}</button></td>
                  <td className="ws-td font-mono" title={r.classAssumed ? 'Class from the weight defaults (the model gives none)' : 'Class from the model'}>{r.nps ?? '?'} / {r.ratingClass}{r.classAssumed ? '*' : ''}</td>
                  <td className="ws-td">
                    <select data-testid={`3d-simplified-flange-gasket-${r.segmentId}`} className="ws-select py-0 px-1 text-[11px]" value={per[r.segmentId]?.gasket ?? ''} onChange={(e) => edit({ segmentId: r.segmentId, gasket: e.target.value || null })}>
                      <option value="">Default ({GASKET_LABELS[settings.gasket].split(' (')[0]})</option>
                      {GASKET_TYPES.map((t) => <option key={t} value={t}>{GASKET_LABELS[t]}</option>)}
                    </select>
                  </td>
                  <td className="ws-td" title={[r.gasketSource, r.gasketRule].filter(Boolean).join('; ')}>
                    <Typed testId={`3d-simplified-flange-G-${r.segmentId}`} value={per[r.segmentId]?.G_mm ?? null} placeholder={num(r.G_typed ? null : r.G_mm, 1)} onCommit={(v) => edit({ segmentId: r.segmentId, G_mm: v })} />
                  </td>
                  <td className="ws-td" title={r.ratingSource ?? ''}>
                    <Typed testId={`3d-simplified-flange-rating-${r.segmentId}`} value={per[r.segmentId]?.rating_psi ?? null} placeholder={num(r.rating_typed ? null : r.rating_psi, 0)} onCommit={(v) => edit({ segmentId: r.segmentId, rating_psi: v })} />
                  </td>
                  <td className="ws-td font-mono">{r.governing?.caseId ?? '—'}</td>
                  <td className="ws-td font-mono">{num(r.governing?.F_N, 0)}</td>
                  <td className="ws-td font-mono">{num(r.governing?.M_Nm, 0)}</td>
                  <td className={`ws-td font-mono ${ratioClass(r.governing?.ratio)}`} data-testid={`3d-simplified-flange-ratio-${r.segmentId}`}>{num(r.governing?.ratio, 2)}</td>
                  <td className={`ws-td font-mono ${ratioClass(r.ptRatio)}`}>{num(r.ptRatio, 2)}</td>
                  <td className={`ws-td ${r.status === 'EXCEEDS' ? 'text-red-300' : r.status === 'WITHIN' ? 'text-emerald-300' : 'text-amber-300'}`} title={r.missing.join('; ')}>{STATUS[r.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[10px] text-slate-500">
        Koves-style screen in the UG-44(b) form, a screening check, not a code flange design. F and M are the largest along each flange member in the governing case; P_D is the case editor's design pressure; the rating is B16.5 Group 1.1 for a carbon steel line (A105 assumed), else type it. * class from the weight defaults.
      </p>
    </div>
  );
}
