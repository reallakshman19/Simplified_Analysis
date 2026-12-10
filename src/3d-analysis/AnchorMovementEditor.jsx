import React from 'react';
import { useAnalysisStore } from './AnalysisStore';

/** Imposed movement of an anchor (nozzle growth or settlement). Split out of ComponentPanel.jsx (S4a). */
export default function AnchorMovementEditor({ nodeId, node, isSI }) {
  const setAnchorMovement = useAnalysisStore((s) => s.setAnchorMovement);
  return (
    <div className="pt-2 border-t border-slate-800 space-y-1.5" data-testid="3d-simplified-anchor-movement">
      <span className="text-[11px] font-semibold text-slate-300">Imposed movement ({isSI ? 'mm' : 'in'})</span>
      <p className="m-0 text-[11px] text-slate-400 leading-snug">
        Nozzle growth or settlement at this anchor, global axes. Used by every method.
      </p>
      <div className="grid grid-cols-3 gap-1.5">
        {['x', 'y', 'z'].map((axis) => {
          const value_in = node.imposedMovement_in?.[axis] ?? 0;
          return (
            <label key={axis} className="grid gap-0.5">
              <span className="ws-label">{axis.toUpperCase()}</span>
              <input
                data-testid={`3d-simplified-anchor-movement-${axis}`}
                type="number"
                step="any"
                value={isSI ? Number((value_in * 25.4).toFixed(3)) : value_in}
                onChange={(e) => {
                  if (e.target.validity.badInput) return;
                  const raw = e.target.value === '' ? 0 : Number(e.target.value);
                  if (!Number.isFinite(raw)) return;
                  setAnchorMovement(nodeId, { [axis]: isSI ? raw / 25.4 : raw });
                }}
                className="ws-input w-full font-mono"
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}
