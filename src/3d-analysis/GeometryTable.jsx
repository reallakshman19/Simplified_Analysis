import {useAppStore} from '../store/appStore.js';
import {lengthToDisplay,lengthFromDisplay} from '../core/geometry/projectFrame.js';
import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { SUPPORT_KINDS, supportKind } from './model/supportPresets.js';
import {geometryWallEvidence} from './model/geometryWallEvidence.js';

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

const SOURCE_HEADINGS = ['Strain (µε)', 'E (GPa)', 'G (GPa)', 'Poisson'];
const sourceNumber = (v,d) => Number.isFinite(v) ? f(v,d) : '—';

function SourceCells({ row }) {
  const values = row ? [sourceNumber(row.strain*1e6,2),sourceNumber(row.E_MPa/1000,3),sourceNumber(row.G_MPa/1000,3),sourceNumber(row.poisson,4)] : ['—','—','—','—'];
  return values.map((value,i)=><td key={SOURCE_HEADINGS[i]} className="ws-td font-mono whitespace-nowrap">{value}</td>);
}

const WALL_HEADINGS=['Source corrosion (mm)','GC3D corrosion (mm)','GC3D mill tolerance (%)','GC3D effective wall (mm)','GC3D screening basis'];
function WallCells({segment,params}){
 const w=geometryWallEvidence(segment,params),vals=[sourceNumber(w.sourceCorrosion_mm,3),sourceNumber(w.corrosion_mm,3),sourceNumber(w.millTolerance_pct,3),sourceNumber(w.effectiveWall_mm,3),w.corrosionBasis+' / '+w.millBasis+' · '+(w.message??w.status)];
 return vals.map((v,i)=><td key={WALL_HEADINGS[i]} className="ws-td font-mono" data-wall-evidence={WALL_HEADINGS[i]} title={v}>{v}</td>);
}

export default function GeometryTable() {
  const unit=useAppStore(s=>s.projectFrame.lengthUnit),display=v=>lengthToDisplay(v,unit),internal=v=>lengthFromDisplay(v,unit);
  const digits=unit==='in'?4:1;
  const nodes = useAnalysisStore((s) => s.nodes);
  const segments = useAnalysisStore((s) => s.segments);
  const params = useAnalysisStore(s=>s.params);
  const moveNode = useAnalysisStore((s) => s.moveNode);
  const setNodeSupport = useAnalysisStore((s) => s.setNodeSupport);
  const updateSegmentProperty = useAnalysisStore((s) => s.updateSegmentProperty);
  const setSelectedNode = useAnalysisStore((s) => s.setSelectedNode);
  const toggleSegmentSelection = useAnalysisStore((s) => s.toggleSegmentSelection);
  const profile = useAnalysisStore(s=>s.loadCases?.sourceMechanics?.profile);
  const useProfile = useAnalysisStore(s=>s.loadCases?.sourceMechanics?.useProfile===true);
  const profileRows = useMemo(()=>{
    const pieces = new Map(segments.map(s=>[s.id,s]));
    const byPiece = new Map(), extra = [];
    for(const row of profile?.rows??[]){
      const piece=pieces.get(row.id);
      const source=piece?.rawProperties?.sourceProcess;
      const sameFile=!profile.sourceSha256||(source?.accdbSha256===profile.sourceSha256&&source?.sourceComponentId===row.identity?.[3]);
      if(piece&&sameFile&&piece.material===row.material)byPiece.set(piece.id,row);
      else extra.push(row);
    }
    return {byPiece,extra};
  },[segments,profile]);
  const [showSource,setShowSource]=useState(true);
  const [showWall,setShowWall]=useState(false);
  const [view, setView] = useState('nodes');
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const ids = Object.keys(nodes);
  if (!ids.length) return null;
  const renderRows = open || Math.max(ids.length, segments.length) <= ROWS_PER_PAGE;
  const sourceVisible=view==='pieces'&&!!profile&&showSource;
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
        {view==='pieces'&&profile&&<label className="ml-1 flex items-center gap-1">
          <input type="checkbox" data-testid="3d-geometry-source-columns" checked={showSource} onChange={e=>setShowSource(e.target.checked)}/> Imported source values
        </label>}
        {view==='pieces'&&<label className="ml-1 flex items-center gap-1">
          <input type="checkbox" data-testid="3d-geometry-wall-columns" checked={showWall} onChange={e=>setShowWall(e.target.checked)}/> GC3D screening wall evidence
        </label>}
        {lastPage > 0 && <>
          <button type="button" className="ws-btn ws-btn-sm" aria-label="Previous geometry page" disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}>‹</button>
          <span>{firstRow + 1}–{Math.min(total, firstRow + ROWS_PER_PAGE)} of {total}</span>
          <button type="button" className="ws-btn ws-btn-sm" aria-label="Next geometry page" disabled={currentPage === lastPage}
            onClick={() => setPage(currentPage + 1)}>›</button>
        </>}
      </div>
      {sourceVisible&&<p data-testid="3d-geometry-source-note" className="mt-1.5 text-[11px] text-slate-300">
        Read-only profile values. {useProfile?'Selected in Params; the run checks the source model before applying them.':'Not enabled in Params.'} Scroll right for geometry dimensions.
      </p>}
      {view==='pieces'&&showWall&&<p data-testid="3d-geometry-wall-note" className="mt-1.5 text-[11px] text-slate-300">
        Read-only existing GC3D wall input resolution. Edit wall deductions in Calc Params / Segment Properties. Source corrosion is separate. Not the PCD case's compiled wall or an engineering result.
      </p>}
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
            <thead><tr><th className="ws-th">Piece</th>{sourceVisible&&SOURCE_HEADINGS.map(h=><th key={h} scope="col" className="ws-th whitespace-nowrap" style={{textTransform:'none'}}>{h}</th>)}<th className="ws-th">From</th><th className="ws-th">To</th><th className="ws-th">Type</th><th className="ws-th">L {unit}</th><th className="ws-th">OD {unit}</th><th className="ws-th">Wall {unit}</th><th className="ws-th">Material</th>{showWall&&WALL_HEADINGS.map(h=><th scope="col" className="ws-th whitespace-nowrap" key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {segments.slice(firstRow, firstRow + ROWS_PER_PAGE).map((s) => (
                <tr key={s.id} data-testid={`3d-simplified-geometry-piece-${s.id}`}>
                  <td className="ws-td"><button type="button" className="text-sky-300 hover:underline" onClick={() => toggleSegmentSelection(s.id, false)}>{s.id}</button></td>
                  {sourceVisible&&<SourceCells row={profileRows.byPiece.get(s.id)}/>}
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
                  {showWall&&<WallCells segment={s} params={params}/>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {sourceVisible&&profileRows.extra.length>0&&<details data-testid="3d-geometry-source-extra" className="mt-2 text-[11px]">
        <summary className="cursor-pointer text-sky-300">Other source rows ({profileRows.extra.length})</summary>
        <p className="my-1 text-slate-300">Solver-only elbows or records without a matching geometry piece are listed separately.</p>
        <div className="ws-table-wrap max-h-48"><table className="ws-table" aria-label="Other source mechanics rows">
          <thead><tr><th className="ws-th" scope="col">Source element</th>{SOURCE_HEADINGS.map(h=><th key={h} scope="col" className="ws-th whitespace-nowrap" style={{textTransform:'none'}}>{h}</th>)}</tr></thead>
          <tbody>{profileRows.extra.map(r=><tr key={r.id} data-testid="3d-geometry-source-extra-row"><th scope="row" className="ws-td whitespace-nowrap text-left" title={r.id}>{r.owner}</th><SourceCells row={r}/></tr>)}</tbody>
        </table></div>
      </details>}
      </>}
    </details>
  );
}
