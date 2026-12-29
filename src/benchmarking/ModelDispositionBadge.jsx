import React from 'react';

export function ModelDispositionBadge({ disposition, testId }) {
  const { state, label, tone } = disposition;
  return (
    <span
      data-testid={testId}
      data-model-state={state}
      title={label + '. Not engineering certification or plant suitability.'}
      className={'inline-flex shrink-0 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-semibold ' +
        (tone === 'warning' ? 'border-amber-500/70 bg-amber-950/40 text-amber-100' : 'border-slate-600 bg-slate-800 text-slate-200')}
    >
      {label} <span className="sr-only"> (not engineering certification)</span>
    </span>
  );
}
