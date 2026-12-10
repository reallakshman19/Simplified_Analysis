import React from 'react';

/** One label/value row in the properties inspector. */
const Field = ({ label, value, unit }) => (
  <div className="flex justify-between items-center py-0.5 text-xs">
    <span className="text-slate-400">{label}</span>
    <span className="font-mono text-slate-100">
      {value != null ? value : '—'}
      {unit && <span className="text-slate-500 ml-1">{unit}</span>}
    </span>
  </div>
);

export default Field;
