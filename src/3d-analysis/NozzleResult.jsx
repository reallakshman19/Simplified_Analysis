import {useAnalysisStore} from './AnalysisStore';
import {rowClick} from './view/meshInteraction.js';
import React from 'react';
import { StatusBadge } from '../ui';
import { NOZZLE_ALLOWABLE_KEYS, INTERACTION_LABELS } from '../core/solvers/gc3d/nozzleCheck.js';
import { UNITS, LOAD_KIND, LOAD_NOTE } from './nozzleUnits.js';
import NozzleFlangeResult from './NozzleFlangeResult.jsx';

const BASIS_TEXT = {
  PER_LEG: 'Loads from the per-leg result (heat only), as magnitudes. Screening only: signs are not tracked; torsion from adjacent legs is not included.',
  LUMPED_ROUTE: 'Loads from the lumped route result (heat only), as magnitudes. Screening only: signs are not tracked; torsion from adjacent legs is not included.',
  FRAME_PCD_OPERATING: 'Loads from the PCD frame, weight + heat + anchor movement: the load the pipe puts on the nozzle. The check uses their sizes; the signs are below.',
  LOAD_CASES_PCD_OPE: 'Loads from the OPE case of Load cases (PCD): weight + heat + anchor movement. Rests push up only and friction follows the toolbar setting. The signs are shown below.',
  TYPED: 'Typed loads at this nozzle, in its local axes, as the 3D Solver took its vendor nozzle loads. Parts left empty count as zero.',
  FLEXIBILITY_PCD_OPE: 'Loads from the OPE case of Flexibility (PCD): weight + heat + anchor movement by the force method; rests hold both ways (no lift-off, no friction). The check uses their sizes; the signs are below.',
};

/** The nozzle check result of one anchor (split out of NozzlePanel.jsx in step S3b). */
export default function NozzleResult({ check, isSI }) {
  const nodeId=useAnalysisStore(s=>s.selectedNodeId);
  const unit = (kind) => UNITS[kind][isSI ? 'si' : 'us'];
  const fmt = (v, kind, digits = 0) => (Number.isFinite(v) ? (isSI ? v * UNITS[kind].k : v).toFixed(digits) : '-');
  const { signed, heatOnly, hot } = check.loads;
  return (
    <div className="space-y-1" data-testid="3d-simplified-nozzle-result" data-basis={check.loads.basis}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-slate-300">Nozzle result</span>
        <StatusBadge status={check.status} />
      </div>
      <table className="w-full text-[11px] font-mono">
        <thead>
          <tr className="text-slate-400"><th className="text-left font-normal">Load</th><th className="text-right font-normal">Piping</th><th className="text-right font-normal">Ratio</th></tr>
        </thead>
        <tbody>
          {NOZZLE_ALLOWABLE_KEYS.map((key) => (
            <tr key={key} title={LOAD_NOTE[key]} data-node-id={nodeId} onClick={e=>rowClick(e,nodeId,'node')}>
              <td>{key} ({unit(LOAD_KIND[key])})</td>
              <td className="text-right">{fmt(check.local[key], LOAD_KIND[key])}</td>
              <td className="text-right">{Number.isFinite(check.vendor.ratios[key]) ? check.vendor.ratios[key].toFixed(2) : '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex justify-between text-[11px]">
        <span className="text-slate-400">MIST ratio</span>
        <span className="font-mono" data-testid="3d-simplified-nozzle-mist-ratio">{Number.isFinite(check.mist.interactionRatio) ? check.mist.interactionRatio.toFixed(2) : 'needs vessel data'}</span>
      </div>
      <div className="flex justify-between text-[11px]">
        <span className="text-slate-400">Vendor ratio ({(INTERACTION_LABELS[check.vendor.method || 'max'] || '').toLowerCase()}{check.vendor.smallerLimitUsed ? '; smaller limit where signs are unknown' : ''})</span>
        <span className="font-mono" data-testid="3d-simplified-nozzle-vendor-ratio">{check.vendor.status === 'NOT_GIVEN' ? 'not given' : check.vendor.ratio?.toFixed(2)}</span>
      </div>
      {signed && (
        <table className="w-full text-[11px] font-mono" data-testid="3d-simplified-nozzle-signed-loads">
          <thead>
            <tr className="text-slate-400"><th className="text-left font-normal">Global</th><th className="text-right font-normal">Weight + heat</th><th className="text-right font-normal">{['LOAD_CASES_PCD_OPE', 'FLEXIBILITY_PCD_OPE'].includes(check.loads.basis) ? 'OPE − SUS' : 'Heat only'}</th>{hot && <th className="text-right font-normal" title="Weight + heat part × Em/Ea (B31.3 319.5.1). Shown only; the check uses Weight + heat.">Hot (Em/Ea)</th>}</tr>
          </thead>
          <tbody>
            {['X', 'Y', 'Z'].map((a) => (
              <tr key={`F${a}`}><td>F{a.toLowerCase()} ({unit('force')})</td><td className="text-right" data-testid={`3d-simplified-nozzle-signed-F${a}`}>{fmt(signed.F_lbf[a], 'force')}</td><td className="text-right">{fmt(heatOnly.F_lbf[a], 'force')}</td>{hot && <td className="text-right" data-testid={`3d-simplified-nozzle-hot-F${a}`}>{fmt(hot.F_lbf[a], 'force')}</td>}</tr>
            ))}
            {['X', 'Y', 'Z'].map((a) => (
              <tr key={`M${a}`}><td>M{a.toLowerCase()} ({unit('moment')})</td><td className="text-right">{fmt(signed.M_inlbf[a], 'moment')}</td><td className="text-right">{fmt(heatOnly.M_inlbf[a], 'moment')}</td>{hot && <td className="text-right">{fmt(hot.M_inlbf[a], 'moment')}</td>}</tr>
            ))}
          </tbody>
        </table>
      )}
      {check.flange && <NozzleFlangeResult flange={check.flange} isSI={isSI} />}
      <p className="m-0 text-[11px] text-slate-400 leading-snug">{BASIS_TEXT[check.loads.basis]}</p>
    </div>
  );
}
