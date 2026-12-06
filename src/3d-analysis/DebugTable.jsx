import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAnalysisStore } from './AnalysisStore';
import { displayValue } from './GC3DUnitConverter';
import { StatusBadge } from '../ui';

const RatioBar = ({ ratio }) => {
  const pct = Math.min(ratio * 100, 120);
  const color = ratio > 1.0 ? '#ef4444' : ratio > 0.95 ? '#f59e0b' : '#22c55e';
  return (
    <div className="relative h-1.5 bg-slate-800 rounded w-14 inline-block overflow-hidden">
      <div
        className="absolute left-0 top-0 h-full rounded transition-[width] duration-300"
        style={{ width: `${Math.min(pct, 100)}%`, background: color }}
      />
    </div>
  );
};

const NodeResultRow = ({ result, legResults, segments, onSelect, selectedNodeId, unitSystem }) => {
  const [expanded, setExpanded] = useState(false);
  const isSelected = selectedNodeId === result.nodeId;

  const ratioColor =
    result.ratio > 1.0 ? '#f87171' : result.ratio > 0.95 ? '#fbbf24' : '#4ade80';

  const connectedLegs = legResults.filter((l) => {
    const legSeg = segments.find((s) => s.id === l.legId);
    return legSeg && (legSeg.startNode === result.nodeId || legSeg.endNode === result.nodeId);
  });

  const maxF = connectedLegs.reduce((max, l) => Math.max(max, l.F_lbf || 0), 0);
  const maxM = connectedLegs.reduce((max, l) => Math.max(max, l.M_inlbf || 0), 0);
  const maxL = connectedLegs.reduce((max, l) => Math.max(max, l.L_in || 0), 0);

  return (
    <>
      <tr
        onClick={() => {
          onSelect(result.nodeId);
          setExpanded((prev) => !prev);
        }}
        className={`cursor-pointer transition-colors ${
          isSelected ? 'bg-blue-950/60' : 'hover:bg-slate-800/60'
        }`}
      >
        <td className="ws-td font-mono font-semibold text-sky-300">{result.nodeId}</td>
        <td className="ws-td font-mono">{displayValue(maxL, 'length', unitSystem, 1).split(' ')[0]}</td>
        <td className="ws-td font-mono text-amber-300">{displayValue(maxF, 'force', unitSystem, 0).split(' ')[0]}</td>
        <td className="ws-td font-mono text-amber-300">{displayValue(maxM, 'moment', unitSystem, 0).split(' ')[0]}</td>
        <td className="ws-td font-mono font-bold" style={{ color: ratioColor }}>
          {displayValue(result.SE_psi, 'stress', unitSystem, 0).split(' ')[0]}
        </td>
        <td className="ws-td font-mono">{displayValue(result.SA_psi, 'stress', unitSystem, 0).split(' ')[0]}</td>
        <td className="ws-td">
          <div className="flex items-center gap-1.5">
            <span className="font-mono font-bold text-[11px]" style={{ color: ratioColor }}>
              {((result.ratio || 0) * 100).toFixed(1)}%
            </span>
            <RatioBar ratio={result.ratio || 0} />
          </div>
        </td>
        <td className="ws-td">
          <div className="flex items-center gap-1">
            <StatusBadge status={result.result || 'UNKNOWN'} />
            <span className="text-slate-500">
              {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </span>
          </div>
        </td>
      </tr>
      {expanded && result.perAxisSE && (
        <tr className="bg-slate-950/70">
          <td colSpan={8} className="ws-td pl-6 text-[11px] font-mono text-slate-400">
            {Object.entries(result.perAxisSE).map(([axis, se]) => (
              <span key={axis} className="mr-4">
                SE<sub>{axis}</sub> = {displayValue(se, 'stress', unitSystem, 0)}
              </span>
            ))}
          </td>
        </tr>
      )}
    </>
  );
};

export const DebugTable = () => {
  const nodeResults = useAnalysisStore((s) => s.nodeResults);
  const legResults = useAnalysisStore((s) => s.legResults);
  const segments = useAnalysisStore((s) => s.segments);
  const setSelectedNode = useAnalysisStore((s) => s.setSelectedNode);
  const unitSystem = useAppStore((s) => (s.engineeringDefaults.projectUnitSystem === 'metric' ? 'si' : 'imperial'));
  const selectedNodeId = useAnalysisStore((s) => s.selectedNodeId);

  const getLabel = (base, quantity) => {
    const parts = displayValue(0, quantity, unitSystem, 0).split(' ');
    return `${base} (${parts[1]})`;
  };

  return (
    <div className="ws-table-wrap max-h-60">
      <table className="ws-table">
        <thead>
          <tr>
            <th className="ws-th">Node</th>
            <th className="ws-th">{getLabel('Len', 'length')}</th>
            <th className="ws-th">{getLabel('Force', 'force')}</th>
            <th className="ws-th">{getLabel('Mom', 'moment')}</th>
            <th className="ws-th">{getLabel('SE', 'stress')}</th>
            <th className="ws-th">{getLabel('SA', 'stress')}</th>
            <th className="ws-th">Ratio</th>
            <th className="ws-th">Status</th>
          </tr>
        </thead>
        <tbody>
          {nodeResults.length === 0 && (
            <tr>
              <td colSpan={8} className="ws-td text-center text-slate-400 py-4">
                Run analysis on valid piping geometry to generate nodal stress checks.
              </td>
            </tr>
          )}
          {nodeResults.map((r, i) => (
            <NodeResultRow
              key={r.nodeId || i}
              result={r}
              legResults={legResults}
              segments={segments}
              onSelect={(nodeId) => {
                useAnalysisStore.getState().setCameraViewMode('selected');
                setSelectedNode(nodeId);
              }}
              selectedNodeId={selectedNodeId}
              unitSystem={unitSystem}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};
