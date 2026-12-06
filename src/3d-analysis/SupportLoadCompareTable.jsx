import React, { useMemo, useState } from 'react';
import { compareSupportLoadMethods } from './solvers/supportLoadCompare.js';

const n0 = (v) => (v === null || v === undefined ? '—' : Math.round(v).toLocaleString('en-US'));
const pct = (v) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(1)} %`);

function Diff({ value, outside }) {
  return <td className={`ws-td font-mono ${outside ? 'text-amber-300' : 'text-slate-300'}`} title={outside ? 'Outside the tolerance against the frame result' : undefined}>{pct(value)}{outside ? ' ⚠' : ''}</td>;
}

/** All three support-load methods side by side, with each one's difference against the frame. */
export default function SupportLoadCompareTable({ model, verticalAxis, weightDefaults }) {
  const [open, setOpen] = useState(false);
  const compare = useMemo(() => (open ? compareSupportLoadMethods(model, { verticalAxis, weightDefaults }) : null), [open, model, verticalAxis, weightDefaults]);
  return (
    <div data-testid="3d-simplified-support-load-compare" className="mt-2 text-xs">
      <button type="button" className="ws-btn ws-btn-sm" onClick={() => setOpen(!open)} data-testid="3d-simplified-support-load-compare-toggle">
        {open ? 'Hide' : 'Compare'} the three methods
      </button>
      {compare && (
        <>
          <p className="mt-1 text-[10px] text-slate-400">
            Vertical load per support, axis {compare.verticalAxis} up. Difference against the frame (stiffness) solve; ⚠ = more than {compare.tolerancePct} % of max(|frame|, {compare.smallLoadFloor_N} N).
            Equal share outside: {compare.outside.equalShare}. Three-moment outside: {compare.outside.threeMoment}.
          </p>
          <div className="ws-table-wrap max-h-56">
            <table className="ws-table">
              <thead>
                <tr>
                  <th className="ws-th">Support</th>
                  <th className="ws-th">Equal share N</th>
                  <th className="ws-th">vs frame</th>
                  <th className="ws-th">Three-moment N</th>
                  <th className="ws-th">vs frame</th>
                  <th className="ws-th">Frame N</th>
                </tr>
              </thead>
              <tbody>
                {compare.rows.map((row) => (
                  <tr key={row.supportId} data-testid={`3d-simplified-support-compare-${row.supportId}`}>
                    <td className="ws-td font-mono text-sky-300">{row.supportId}{row.notVertical && <span className="ml-1 text-slate-400">not vertical</span>}</td>
                    <td className="ws-td font-mono">{n0(row.equalShare_N)}</td>
                    <Diff value={row.equalShareVsFrame_pct} outside={row.equalShareOutside} />
                    <td className="ws-td font-mono">{n0(row.threeMoment_N)}</td>
                    <Diff value={row.threeMomentVsFrame_pct} outside={row.threeMomentOutside} />
                    <td className="ws-td font-mono">{n0(row.frame_N)}</td>
                  </tr>
                ))}
                <tr>
                  <td className="ws-td text-slate-400">Total</td>
                  <td className="ws-td font-mono">{n0(compare.totals.equalShare_N)}</td>
                  <td className="ws-td" />
                  <td className="ws-td font-mono">{n0(compare.totals.threeMoment_N)}</td>
                  <td className="ws-td" />
                  <td className="ws-td font-mono">{n0(compare.totals.frame_N)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
