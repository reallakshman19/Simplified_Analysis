import React from 'react';
import { NOZZLE_FLANGE_LOADS, NOZZLE_FLANGE_LOAD_LABELS } from '../core/solvers/gc3d/nozzleCheck.js';
import { GASKET_TYPES, GASKET_LABELS, DEFAULT_GASKET } from './flanges/gasketSeating.js';
import { UNITS } from './nozzleUnits.js';
import NozzleNumberInput from './NozzleNumberInput.jsx';

const CLASSES = [150, 300, 600, 900, 1500, 2500];

/**
 * Flange at a vessel nozzle (step S9a): the Koves screen the former 3D Solver ran there. G is ASME
 * App 2 from the gasket table and the rating B16.5 Group 1.1 unless typed; the design pressure is
 * the load-case pressure unless typed.
 */
export default function NozzleFlangeEditor({ nodeId, nozzle, check, isSI, setAnchorNozzle }) {
  const flange = nozzle.flange;
  const unit = (kind) => UNITS[kind][isSI ? 'si' : 'us'];
  const set = (patch) => setAnchorNozzle(nodeId, { flange: patch });
  const shown = check?.flange;
  const hint = (v, kind, digits) => (Number.isFinite(v) ? String(Number((isSI ? v * UNITS[kind].k : v).toFixed(digits))) : '');
  const field = (key, label, kind, placeholder = '') => (
    <label className="grid gap-0.5">
      <span className="ws-label">{label}{kind ? ` (${unit(kind)})` : ''}</span>
      <NozzleNumberInput testId={`3d-simplified-nozzle-flange-${key}`} value={flange[key]} kind={kind} isSI={isSI} placeholder={placeholder} onCommit={(v) => set({ [key]: v })} />
    </label>
  );
  return (
    <div className="space-y-1 pt-1 border-t border-slate-800">
      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
        <input type="checkbox" data-testid="3d-simplified-nozzle-flange-enabled" checked={Boolean(flange)}
          onChange={(e) => setAnchorNozzle(nodeId, { flange: e.target.checked ? { ratingClass: 150 } : null })} />
        Flange at the nozzle (Koves, P–T rating)
      </label>
      {flange && (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            <label className="grid gap-0.5">
              <span className="ws-label">Class</span>
              <select data-testid="3d-simplified-nozzle-flange-class" className="ws-input w-full" value={flange.ratingClass ?? 150} onChange={(e) => set({ ratingClass: Number(e.target.value) })}>
                {CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="grid gap-0.5 col-span-2">
              <span className="ws-label">Gasket</span>
              <select data-testid="3d-simplified-nozzle-flange-gasket" className="ws-input w-full" value={flange.gasket ?? DEFAULT_GASKET} onChange={(e) => set({ gasket: e.target.value })}>
                {GASKET_TYPES.map((g) => <option key={g} value={g}>{GASKET_LABELS[g]}</option>)}
              </select>
            </label>
          </div>
          <label className="grid gap-0.5">
            <span className="ws-label">Loads on the flange</span>
            <select data-testid="3d-simplified-nozzle-flange-loads" className="ws-input w-full" value={flange.loads ?? 'METHOD'} onChange={(e) => set({ loads: e.target.value })}>
              {NOZZLE_FLANGE_LOADS.map((l) => <option key={l} value={l}>{NOZZLE_FLANGE_LOAD_LABELS[l]}</option>)}
            </select>
          </label>
          {flange.loads === 'TYPED' && (
            <div className="grid grid-cols-3 gap-1.5">
              {[['F_r', 'force'], ['M_L', 'moment'], ['M_C', 'moment']].map(([key, kind]) => (
                <label key={key} className="grid gap-0.5">
                  <span className="ws-label">{key} ({unit(kind)})</span>
                  <NozzleNumberInput testId={`3d-simplified-nozzle-flange-typed-${key}`} value={flange.typed?.[key]} kind={kind} isSI={isSI} onCommit={(v) => set({ typed: { [key]: v } })} />
                </label>
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-1.5">
            {field('designPress_psi', 'Design P', 'stress', shown && !Number.isFinite(flange.designPress_psi) ? hint(shown.pressure_psi, 'stress', isSI ? 3 : 1) : '')}
            {field('G_in', 'G', 'length', shown && !flange.G_in ? hint(shown.G_in, 'length', 3) : '')}
            {field('rating_psi', 'Rating', 'stress', shown && !flange.rating_psi ? hint(shown.rating_psi, 'stress', isSI ? 3 : 0) : '')}
            {field('F_M', 'F_M', null, '1')}
            {flange.loads === 'ARM' && field('momentArm_in', 'Moment arm', 'length')}
          </div>
        </>
      )}
    </div>
  );
}
