import React from 'react';
import { NOZZLE_ALLOWABLE_KEYS } from '../core/solvers/gc3d/nozzleCheck.js';
import { UNITS, LOAD_KIND, LOAD_NOTE } from './nozzleUnits.js';
import NozzleNumberInput from './NozzleNumberInput.jsx';

/**
 * Typed loads at this nozzle, in its local axes (step S9b): MIST, the vendor comparison and the
 * flange use them instead of the method's loads, as the 3D Solver used its vendor nozzle loads.
 */
export default function NozzleTypedLoads({ nodeId, nozzle, isSI, setAnchorNozzle }) {
  const on = nozzle.loadsFrom === 'TYPED';
  const unit = (kind) => UNITS[kind][isSI ? 'si' : 'us'];
  return (
    <div className="space-y-1">
      <label className="flex items-center gap-1.5 text-[11px] text-slate-300" title="Loads from the vessel vendor or another analysis, instead of the method's loads">
        <input type="checkbox" data-testid="3d-simplified-nozzle-typed-loads" checked={on}
          onChange={(e) => setAnchorNozzle(nodeId, { loadsFrom: e.target.checked ? 'TYPED' : undefined })} />
        Typed loads at this nozzle (instead of the method)
      </label>
      {on && (
        <div className="grid grid-cols-3 gap-1.5">
          {NOZZLE_ALLOWABLE_KEYS.map((key) => (
            <label key={key} className="grid gap-0.5" title={LOAD_NOTE[key]}>
              <span className="ws-label">{key} ({unit(LOAD_KIND[key])})</span>
              <NozzleNumberInput testId={`3d-simplified-nozzle-load-${key}`} value={nozzle.typedLoads?.[key]} kind={LOAD_KIND[key]} isSI={isSI}
                placeholder="0" onCommit={(v) => setAnchorNozzle(nodeId, { typedLoads: { [key]: v } })} />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
