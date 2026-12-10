import React from 'react';
import { StatusBadge } from '../ui';
import { UNITS } from './nozzleUnits.js';

const STATUS = { WITHIN: 'PASS', EXCEEDS: 'FAIL', NEEDS_INPUT: 'NOT_QUALIFIED' };

/** The Koves flange screen at a nozzle (step S9a). */
export default function NozzleFlangeResult({ flange, isSI }) {
  const fmt = (v, kind, digits = 0) => (Number.isFinite(v) ? (isSI ? v * UNITS[kind].k : v).toFixed(digits) : '-');
  const unit = (kind) => UNITS[kind][isSI ? 'si' : 'us'];
  const row = (label, value, testId) => (
    <div className="flex justify-between text-[11px]"><span className="text-slate-400">{label}</span><span className="font-mono" data-testid={testId}>{value}</span></div>
  );
  return (
    <div className="space-y-0.5 pt-1 border-t border-slate-800" data-testid="3d-simplified-nozzle-flange-result" data-status={flange.status}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-slate-300">Flange (Koves)</span>
        <StatusBadge status={STATUS[flange.status]} />
      </div>
      {row('Ratio', Number.isFinite(flange.ratio) ? flange.ratio.toFixed(3) : '-', '3d-simplified-nozzle-flange-ratio')}
      {row(`Load 16M + 4FG (${unit('moment')})`, fmt(flange.equivalentLoad, 'moment'), '3d-simplified-nozzle-flange-load')}
      {row(`Capacity (${unit('moment')})`, fmt(flange.allowableCapacity, 'moment'), '3d-simplified-nozzle-flange-capacity')}
      {row(`G (${unit('length')})`, `${fmt(flange.G_in, 'length', 3)}${flange.G_typed ? ' typed' : ''}`, '3d-simplified-nozzle-flange-G')}
      {row(`Rating / design P (${unit('stress')})`, `${fmt(flange.rating_psi, 'stress', isSI ? 3 : 0)} / ${fmt(flange.pressure_psi, 'stress', isSI ? 3 : 0)}`, '3d-simplified-nozzle-flange-rating')}
      {flange.missing.length > 0 && <p className="m-0 text-[11px] text-amber-300" data-testid="3d-simplified-nozzle-flange-missing">Needs: {flange.missing.join('; ')}</p>}
      <p className="m-0 text-[11px] text-slate-400 leading-snug">16 M + 4 F G ≤ π G³ [(P_R − P_D) + F_M P_R], M = √(M_L² + M_C²), F = |F_r|. G by ASME VIII-1 App 2; rating B16.5 Group 1.1. Screening only.</p>
    </div>
  );
}
