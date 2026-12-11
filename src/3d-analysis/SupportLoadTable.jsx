import { rowClick } from './view/meshInteraction.js';
import {useAnalysisStore} from './AnalysisStore';
import React from 'react';

const PARTS = [['fx_N', 'Fx N'], ['fy_N', 'Fy N'], ['fz_N', 'Fz N'], ['mx_Nm', 'Mx N·m'], ['my_Nm', 'My N·m'], ['mz_Nm', 'Mz N·m']];
const part = (value) => (Number.isFinite(value) ? (Math.abs(value) < 0.05 ? 0 : value).toFixed(1) : '—');

/**
 * Support load table. A frame method also gives all six reaction parts at each support
 * (global axes, signed: the force the support puts on the pipe); they show as extra columns
 * once the loads are complete (step S3b).
 */
export default function SupportLoadTable({ supportLoads, open }) {
  const selectedNode=useAnalysisStore(s=>s.selectedNodeId);
  const rows = supportLoads.supportReactions;
  const sixParts = !supportLoads.pending && rows.some((r) => r.reactionComponents && Number.isFinite(r.reaction_N));
  const columns = 4 + (sixParts ? PARTS.length : 0);
  return (
    <div
      data-testid="3d-simplified-support-load-table"
      className={`ws-table-wrap ${open ? 'max-h-44' : 'max-h-0 border-0 overflow-hidden'}`}
    >
      <table className="ws-table">
        <thead>
          <tr>
            <th className="ws-th">Support</th>
            <th className="ws-th">Node</th>
            <th className="ws-th">Reaction N</th>
            <th className="ws-th">Reaction kgf</th>
            {sixParts && PARTS.map(([key, label]) => (
              <th key={key} className="ws-th" data-testid={`3d-simplified-support-part-${key}`} title="Signed, global axes: the load the support puts on the pipe (frame, weight case).">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns} className="ws-td text-slate-400 text-center py-3">
                No support reactions calculated.
              </td>
            </tr>
          ) : (
            rows.map((support) => (
              <tr
                key={support.supportId}
                data-testid={`3d-simplified-support-reaction-${support.supportId}`} data-node-id={support.nodeId} onClick={e=>rowClick(e,support.nodeId,'node')} className={selectedNode===support.nodeId?'bg-sky-900/40':'cursor-pointer'}
              >
                <td className="ws-td font-mono text-sky-300">{support.supportId}</td>
                <td className="ws-td font-mono">{support.nodeId}</td>
                <td className="ws-td font-mono">
                  {support.reaction_N ?? 'Unresolved'}
                  {support.released && <span className="ml-1 text-amber-300" title="This rest support would pull down, so it is released (the pipe lifts off it).">lifted off</span>}
                  {support.notVertical && <span className="ml-1 text-slate-400" title="This support is free in the vertical axis (for example a side guide), so it takes no weight.">not vertical</span>}
                  {support.pullsDown && <span className="ml-1 text-amber-300" title="The frame keeps this support two-way, and it pulls the pipe down. A rest support would lift off; compare three-moment.">pulls down</span>}
                </td>
                <td className="ws-td font-mono">{support.reaction_kgf ?? 'Unresolved'}</td>
                {sixParts && PARTS.map(([key]) => (
                  <td key={key} className="ws-td font-mono">{Number.isFinite(support.reaction_N) ? part(support.reactionComponents?.[key]) : '—'}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
