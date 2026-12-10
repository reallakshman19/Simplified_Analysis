import React, { useState } from 'react';

const AXES = ['X', 'Y', 'Z'];
const num = (value, digits = 1) => (Number.isFinite(value) ? (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value).toFixed(digits) : '—');
const STATE_CLASS = { holding: 'text-emerald-300', sliding: 'text-sky-300', 'lifted off': 'text-amber-300' };

/**
 * Load cases (PCD), step S6a: each support's six load parts, its contact state and how its point
 * moves, one case at a time (SUS, OPE, OCC). Signed, global axes: the load the support puts on the pipe.
 */
export default function LoadCaseSupportTable({ loadCases }) {
  const [picked, setPicked] = useState('SUS');
  if (!loadCases) return null;
  if (!loadCases.cases.length) {
    return <p data-testid="3d-simplified-case-table-message" className="m-0 text-[11px] text-amber-300">Load cases (PCD) gave no result: {loadCases.message}</p>;
  }
  const current = loadCases.cases.find((c) => c.id === picked) ?? loadCases.cases[0];
  return (
    <div data-testid="3d-simplified-case-table" className="space-y-1">
      <div className="flex items-center gap-1 text-[11px]">
        <span className="text-slate-400">Case:</span>
        {loadCases.cases.map((c) => (
          <button key={c.id} type="button" data-testid={`3d-simplified-case-pick-${c.id}`}
            className={`px-1.5 py-0.5 rounded border ${c.id === current.id ? 'border-sky-400 text-sky-200' : 'border-slate-600 text-slate-400'}`}
            onClick={() => setPicked(c.id)} title={c.label}>{c.id}</button>
        ))}
        <span className="text-slate-400 ml-1">{current.label}</span>
      </div>
      <div className="ws-table-wrap max-h-52">
        <table className="ws-table">
          <thead>
            <tr>
              <th className="ws-th">Support</th>
              <th className="ws-th">State</th>
              {AXES.map((a) => <th key={`F${a}`} className="ws-th">F{a.toLowerCase()} N</th>)}
              {AXES.map((a) => <th key={`M${a}`} className="ws-th">M{a.toLowerCase()} N·m</th>)}
              {AXES.map((a) => <th key={`d${a}`} className="ws-th" title="How the support point moves in this case">d{a.toLowerCase()} mm</th>)}
            </tr>
          </thead>
          <tbody>
            {current.rows.map((r) => (
              <tr key={r.supportId} data-testid={`3d-simplified-case-row-${current.id}-${r.supportId}`}>
                <td className="ws-td font-mono text-sky-300" title={`${r.type} at node ${r.nodeId}`}>{r.supportId}</td>
                <td className={`ws-td ${STATE_CLASS[r.state] ?? 'text-slate-400'}`} data-testid={`3d-simplified-case-state-${current.id}-${r.supportId}`}
                  title={r.state ? `Friction limit ${num(r.frictionLimit_N)} N; gap ${num(r.gap_mm, 2)} mm; clearance now ${num(r.clearance_mm, 2)} mm` : 'Rigid in the directions it holds'}>
                  {r.state ?? 'rigid'}
                </td>
                {AXES.map((a) => <td key={`F${a}`} className="ws-td font-mono">{num(r.F_N[a])}</td>)}
                {AXES.map((a) => <td key={`M${a}`} className="ws-td font-mono">{num(r.M_Nm[a])}</td>)}
                {AXES.map((a) => <td key={`d${a}`} className="ws-td font-mono">{num(r.move_mm[a], 2)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {loadCases.notes.map((note) => <p key={note} className="m-0 text-[10px] text-slate-400 leading-snug">{note}</p>)}
    </div>
  );
}
