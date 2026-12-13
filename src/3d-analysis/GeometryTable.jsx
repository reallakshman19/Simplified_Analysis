import {useAppStore} from '../store/appStore.js';
import {lengthToDisplay,lengthFromDisplay} from '../core/geometry/projectFrame.js';
import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { SUPPORT_KINDS, supportKind } from './model/supportPresets.js';

/**
 * The model as tables, editable in place (owner request 2026-12-11).
 * Nodes: X, Y, Z (mm) and support type. Pieces: OD and wall (mm) and material; length is
 * worked out from the nodes. A value is committed on Enter or when the box loses focus; an
 * empty or bad entry puts the old value back. Every edit is one store edit and one run.
 */
const f = (v, d = 1) => (Number.isFinite(v) ? Number(v).toFixed(d) : '');
const ROWS_PER_PAGE = 100;

function Cell({ testId, value, digits = 1, onCommit, width = 'w-20' }) {
  const commit = (e) => {
    const v = Number(e.target.value);
    if (e.target.value.trim() === '' || !Number.isFinite(v)) { e.target.value = f(value, digits); return; }
    if (v===Number(f(value,digits))) return;
    if (Math.abs(v - value) > 1e-9) onCommit(v);
  };
  return (
    <input key={f(value, digits)} data-testid={testId} type="number" step="any" defaultValue={f(value, digits)}
      className={`ws-input ${width} py-0 px-1 text-[11px] font-mono`} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />
  );
}

export default function GeometryTable() {
  const unit=useAppStore(s=>s.projectFrame.lengthUnit),display=v=>lengthToDisplay(v,unit),internal=v=>lengthFromDisplay(v,unit);
  const digits=unit==='in'?4:1;
  const nodes = useAnalysisStore((s) => s.nodes);
  const segments = useAnalysisStore((s) => s.segments);
  const moveNode = useAnalysisStore((s) => s.moveNode);
  const setNodeSupport = useAnalysisStore((s) => s.setNodeSupport);
  const updateSegmentProperty = useAnalysisStore((s) => s.updateSegmentProperty);
  const setSelectedNode = useAnalysisStore((s) => s.setSelectedNode);
  const toggleSegmentSelection = useAnalysisStore((s) => s.toggleSegmentSelection);
  const [view, setView] = useState('nodes');
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const ids = Object.keys(nodes);
  if (!ids.length) return null;
  const renderRows = open || Math.max(ids.length, segments.length) <= ROWS_PER_PAGE;
  const total = view === 'nodes' ? ids.length : segments.length;
  const lastPage = Math.max(0, Math.ceil(total / ROWS_PER_PAGE) - 1);
  const currentPage = Math.min(page, lastPage);
  const firstRow = currentPage * ROWS_PER_PAGE;
  const setAxis = (id, i, v) => { const p = [...nodes[id].pos]; p[i] = v; moveNode(id, p); };
  const lengthOf = (s) => { const a = nodes[s.startNode]?.pos, b = nodes[s.endNode]?.pos; return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) : NaN; };
  return (
    <details data-testid="3d-simplified-geometry-table" onToggle={e => setOpen(e.currentTarget.open)}
      className="rounded border border-slate-800 bg-slate-950/70 px-2.5 py-1.5">
      <summary className="cursor-pointer text-[11px] font-semibold text-sky-300 select-none flex items-center justify-between">
        <span>Geometry table ({ids.length} nodes, {segments.length} pieces)</span>
        <ChevronDown size={12} className="text-slate-400" />
      </summary>
      {renderRows && <>
      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px]">
        {['nodes', 'pieces'].map((v) => (
          <button key={v} type="button" data-testid={`3d-simplified-geometry-view-${v}`} onClick={() => { setView(v); setPage(0); }}
            className={`ws-btn ws-btn-sm ${view === v ? 'ws-btn-primary' : ''}`}>{v === 'nodes' ? 'Nodes' : 'Pieces'}</button>
        ))}
        {lastPage > 0 && <>
          <button type="button" className="ws-btn ws-btn-sm" aria-label="Previous geometry page" disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}>‹</button>
          <span>{firstRow + 1}–{Math.min(total, firstRow + ROWS_PER_PAGE)} of {total}</span>
          <button type="button" className="ws-btn ws-btn-sm" aria-label="Next geometry page" disabled={currentPage === lastPage}
            onClick={() => setPage(currentPage + 1)}>›</button>
        </>}
      </div>
      <div className="ws-table-wrap max-h-72 mt-1.5">
        {view === 'nodes' ? (
          <table className="ws-table">
            <thead><tr><th className="ws-th">Node</th><th className="ws-th">X {unit}</th><th className="ws-th">Y {unit}</th><th className="ws-th">Z {unit}</th><th className="ws-th">Support</th></tr></thead>
            <tbody>
              {ids.slice(firstRow, firstRow + ROWS_PER_PAGE).map((id) => {
                const n = nodes[id], kind = supportKind(n.supportType || n.type) ?? '';
                const fitting = ['elbow', 'tee', 'olet'].includes(n.type);
                return (
                  <tr key={id} data-testid={`3d-simplified-geometry-node-${id}`}>
                    <td className="ws-td"><button type="button" className="text-sky-300 hover:underline" onClick={() => setSelectedNode(id)}>{n.label || id}</button></td>
                    {[0, 1, 2].map((i) => <td key={i} className="ws-td"><Cell testId={`3d-simplified-geometry-node-${id}-${'xyz'[i]}`} value={display(n.pos[i])} digits={digits} onCommit={(v) => setAxis(id, i, internal(v))} /></td>)}
                    <td className="ws-td">
                      <select data-testid={`3d-simplified-geometry-node-${id}-support`} className="ws-select py-0 px-1 text-[11px]" value={kind}
                        onChange={(e) => setNodeSupport(id, { type: e.target.value })} title={fitting ? `A ${n.type} node keeps its own type; a support adds to it` : undefined}>
                        <option value="">none</option>
                        {SUPPORT_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="ws-table">
            <thead><tr><th className="ws-th">Piece</th><th className="ws-th">From</th><th className="ws-th">To</th><th className="ws-th">Type</th><th className="ws-th">L {unit}</th><th className="ws-th">OD {unit}</th><th className="ws-th">Wall {unit}</th><th className="ws-th">Material</th></tr></thead>
            <tbody>
              {segments.slice(firstRow, firstRow + ROWS_PER_PAGE).map((s) => (
                <tr key={s.id} data-testid={`3d-simplified-geometry-piece-${s.id}`}>
                  <td className="ws-td"><button type="button" className="text-sky-300 hover:underline" onClick={() => toggleSegmentSelection(s.id, false)}>{s.id}</button></td>
                  <td className="ws-td">{nodes[s.startNode]?.label || s.startNode}</td>
                  <td className="ws-td">{nodes[s.endNode]?.label || s.endNode}</td>
                  <td className="ws-td">{s.compType || 'PIPE'}</td>
                  <td className="ws-td font-mono">{f(display(lengthOf(s)),digits)}</td>
                  <td className="ws-td"><Cell testId={`3d-simplified-geometry-piece-${s.id}-od`} value={display(Number.isFinite(s.od_in)?s.od_in*25.4:NaN)} digits={unit==='in'?4:2} width="w-16" onCommit={(v) => v > 0 && updateSegmentProperty(s.id, { od_in: internal(v) / 25.4 })} /></td>
                  <td className="ws-td"><Cell testId={`3d-simplified-geometry-piece-${s.id}-wall`} value={display(Number.isFinite(s.wt_in)?s.wt_in*25.4:NaN)} digits={unit==='in'?4:2} width="w-14" onCommit={(v) => v > 0 && updateSegmentProperty(s.id, { wt_in: internal(v) / 25.4 })} /></td>
                  <td className="ws-td">
                    <input key={s.material || ''} data-testid={`3d-simplified-geometry-piece-${s.id}-material`} defaultValue={s.material || ''} className="ws-input w-28 py-0 px-1 text-[11px]"
                      onBlur={(e) => { const m = e.target.value.trim(); if (m && m !== s.material) updateSegmentProperty(s.id, { material: m }); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      </>}
    </details>
  );
}
