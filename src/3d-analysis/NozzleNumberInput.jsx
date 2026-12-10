import React from 'react';
import { UNITS } from './nozzleUnits.js';

/** A number in imperial storage, shown and typed in SI when isSI (split from NozzlePanel.jsx in S9a). */
export default function NozzleNumberInput({ testId, value, kind, isSI, onCommit, placeholder }) {
  const u = UNITS[kind];
  const k = u ? u.k : 1;
  const shown = value === null || value === undefined || value === '' ? '' : Number((isSI ? value * k : value).toPrecision(6));
  return (
    <input
      data-testid={testId}
      type="number"
      step="any"
      value={shown}
      placeholder={placeholder}
      onChange={(e) => {
        if (e.target.validity.badInput) return;
        if (e.target.value === '') { onCommit(null); return; }
        const raw = Number(e.target.value);
        if (Number.isFinite(raw)) onCommit(isSI ? raw / k : raw);
      }}
      className="ws-input w-full font-mono"
    />
  );
}
