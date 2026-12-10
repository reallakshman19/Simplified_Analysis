import React from 'react';
import { NOZZLE_ALLOWABLE_KEYS, INTERACTION_METHODS, INTERACTION_LABELS } from '../core/solvers/gc3d/nozzleCheck.js';
import { UNITS, LOAD_KIND, LOAD_NOTE } from './nozzleUnits.js';
import NozzleNumberInput from './NozzleNumberInput.jsx';

/**
 * How the vendor ratios combine, and limits for loads in the negative direction (step S9a, from
 * Pipe Solver › Equipment Loads). Methods that give loads without signs use the smaller limit.
 */
export default function NozzleVendorExtras({ nodeId, nozzle, isSI, setAnchorNozzle }) {
  const unit = (kind) => UNITS[kind][isSI ? 'si' : 'us'];
  const signed = Boolean(nozzle.allowablesNegative && Object.keys(nozzle.allowablesNegative).length) || nozzle.signedLimits;
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-2 gap-1.5 items-end">
        <label className="grid gap-0.5">
          <span className="ws-label">Combine ratios</span>
          <select data-testid="3d-simplified-nozzle-interaction" className="ws-input w-full" value={nozzle.interaction || 'max'}
            onChange={(e) => setAnchorNozzle(nodeId, { interaction: e.target.value })}>
            {INTERACTION_METHODS.map((m) => <option key={m} value={m}>{INTERACTION_LABELS[m]}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-slate-300" title="A different limit for a load in the negative direction of its global axis">
          <input type="checkbox" data-testid="3d-simplified-nozzle-signed" checked={Boolean(signed)}
            onChange={(e) => setAnchorNozzle(nodeId, e.target.checked ? { signedLimits: true } : { signedLimits: undefined, allowablesNegative: null })} />
          Negative-direction limits
        </label>
      </div>
      {signed && (
        <div className="grid grid-cols-3 gap-1.5">
          {NOZZLE_ALLOWABLE_KEYS.map((key) => (
            <label key={key} className="grid gap-0.5" title={`${LOAD_NOTE[key]}, negative direction`}>
              <span className="ws-label">−{key} ({unit(LOAD_KIND[key])})</span>
              <NozzleNumberInput testId={`3d-simplified-nozzle-allow-neg-${key}`} value={nozzle.allowablesNegative?.[key]} kind={LOAD_KIND[key]} isSI={isSI}
                onCommit={(v) => setAnchorNozzle(nodeId, { allowablesNegative: { [key]: v } })} />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
