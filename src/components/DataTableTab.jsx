import React, { useState } from 'react';
import { useAppStore } from '../store/appStore';
import { Database, Download, TerminalSquare, Layers } from 'lucide-react';
import { detectDominantPlaneFromSegments, getSegmentEndpoints, projectPointToPlane } from '../core/geometry/planeDetection';
import { selectCanonicalSegments } from '../core/geometry/adapters/selectCanonicalSegments';
import { readFiniteNumber } from '../core/solvers/readFiniteNumber.js';
import { StatusBadge } from '../ui';

// Show the Viewer's geometry and commit only valid PCF coordinate edits.
export const DataTableTab = () => {
  const components = useAppStore((state) => state.components);
  const geometry = useAppStore((state) => state.canonicalGeometry);
  const selectedIds = useAppStore((state) => state.selectedIds);
  const updateComponentAttribute = useAppStore((state) => state.updateComponentAttribute);
  const updateComponentPoint = useAppStore((state) => state.updateComponentPoint);

  const [activeView, setActiveView] = useState('raw'); // 'raw', 'stage1', 'stage2'
  const [coordinateError, setCoordinateError] = useState('');
  const isSketcherModel = geometry.source === 'sketcher';

  const commitCoordinate = (input, componentIndex, pointIndex, axis, previousValue) => {
    if (isSketcherModel) return;
    const value = readFiniteNumber(input.value);
    if (value === null) {
      input.value = String(previousValue);
      setCoordinateError('Enter a finite coordinate. The previous value was kept.');
      return;
    }
    setCoordinateError('');
    if (value !== previousValue) updateComponentPoint(componentIndex, pointIndex, axis, value);
  };

  const exportCSV = () => {
    let csvContent = 'data:text/csv;charset=utf-8,';
    csvContent += 'ID,Type,Point1,Point2,Material\n';

    components.forEach((c) => {
      const p1 = c.points?.[0] ? `${c.points[0].x};${c.points[0].y};${c.points[0].z}` : '';
      const p2 = c.points?.[1] ? `${c.points[1].x};${c.points[1].y};${c.points[1].z}` : '';
      const mat = c.attributes?.MATERIAL || c.attributes?.['ITEM-CODE'] || '';
      csvContent += `${c.id},${c.type},${p1},${p2},${mat}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', 'pcf_data.csv');
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const renderStage1 = () => {
    const data = components.filter((component) => selectedIds.has(component.id));
    return (
      <div className="ws-card">
        <div className="ws-card-header">
          <span>Stage 1: Selected 3D Geometry ({data.length})</span>
        </div>
        {data.length === 0 ? (
          <p className="p-4 m-0 text-slate-400 text-xs">No geometry selected in 3D Viewer.</p>
        ) : (
          <div className="ws-table-wrap border-0 rounded-none">
            <table className="ws-table">
              <thead>
                <tr>
                  <th className="ws-th">ID</th>
                  <th className="ws-th">Type</th>
                  <th className="ws-th">3D Points</th>
                  <th className="ws-th">Material / Item</th>
                </tr>
              </thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-800/50 transition-colors">
                    <td className="ws-td text-sky-300 font-mono">{c.id}</td>
                    <td className="ws-td">
                      <span className="px-2 py-0.5 bg-[#091020] border border-slate-700 rounded text-[11px] text-slate-200 font-medium">
                        {c.type}
                      </span>
                    </td>
                    <td className="ws-td font-mono text-[11px]">{JSON.stringify(c.points)}</td>
                    <td className="ws-td">{c.attributes?.MATERIAL || c.attributes?.['ITEM-CODE']}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const renderStage2 = () => {
    const model = selectedIds.size ? selectCanonicalSegments(geometry, selectedIds) : geometry;
    if (!model?.segments?.length) {
      return (
        <div className="ws-card p-6 text-slate-400 text-xs">
          Load pipe geometry in 3D Viewer or select a pipe component to preview a projection.
        </div>
      );
    }
    // Project each segment independently so disconnected runs and branches keep their positions.
    const { plane } = detectDominantPlaneFromSegments(model.segments, { nodes: model.nodes });
    const nodesById = new Map(model.nodes.map((node) => [node.id, node]));
    const segments2D = model.segments.map((segment) => {
      const { start, end } = getSegmentEndpoints(segment, nodesById);
      return {
        id: segment.id,
        start2D: projectPointToPlane(start, plane).slice(0, 2),
        end2D: projectPointToPlane(end, plane).slice(0, 2),
        trueLength: Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z),
      };
    });

    return (
      <div className="ws-card">
        <div className="ws-card-header">
          <span>Stage 2: Orthographic Preview ({model.unit})</span>
          <span className="text-sky-300 font-mono text-[11px]">Target Plane: {plane}</span>
        </div>
        {!model.valid && (
          <div className="px-3 pt-2">
            <p role="status" className="m-0 rounded bg-amber-950/60 border border-amber-500/60 px-3 py-2 text-xs text-amber-200">
              Geometry validation found errors. Review the imported components before analysis.
            </p>
          </div>
        )}
        <div className="ws-table-wrap border-0 rounded-none">
          <table className="ws-table">
            <thead>
              <tr>
                <th className="ws-th">ID</th>
                <th className="ws-th">Start 2D</th>
                <th className="ws-th">End 2D</th>
                <th className="ws-th">True Length</th>
              </tr>
            </thead>
            <tbody>
              {segments2D.map((s) => (
                <tr key={s.id} className="hover:bg-slate-800/50 transition-colors">
                  <td className="ws-td text-sky-300 font-mono">{s.id}</td>
                  <td className="ws-td font-mono">[{s.start2D?.map((v) => v.toFixed(2)).join(', ')}]</td>
                  <td className="ws-td font-mono">[{s.end2D?.map((v) => v.toFixed(2)).join(', ')}]</td>
                  <td className="ws-td font-mono text-emerald-300">{s.trueLength?.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#020617] p-5 overflow-hidden text-slate-200">
      <div className="flex justify-between items-center mb-3">
        <h2 className="text-base font-bold text-slate-100 flex items-center gap-2 m-0">
          <Database size={18} className="text-sky-400" aria-hidden="true" />
          <span>2D Transform Datatable Debug</span>
        </h2>
        <div className="flex items-center gap-2">
          {geometry?.valid === false && <StatusBadge status="FAILED" label="Invalid Geometry" />}
          <button type="button" onClick={exportCSV} className="ws-btn ws-btn-sm">
            <Download size={13} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Sub-view Stage Tabs */}
      <div className="flex gap-1.5 mb-3 border-b border-slate-800 pb-2.5 shrink-0">
        <button
          type="button"
          onClick={() => setActiveView('raw')}
          className={`ws-btn ws-btn-sm ${activeView === 'raw' ? 'ws-btn-primary' : 'ws-btn-ghost'}`}
        >
          Raw PCF
        </button>
        <button
          type="button"
          onClick={() => setActiveView('stage1')}
          className={`ws-btn ws-btn-sm ${activeView === 'stage1' ? 'ws-btn-primary' : 'ws-btn-ghost'}`}
        >
          <Layers size={13} aria-hidden="true" /> Stage 1 (Selected 3D)
        </button>
        <button
          type="button"
          onClick={() => setActiveView('stage2')}
          className={`ws-btn ws-btn-sm ${activeView === 'stage2' ? 'ws-btn-primary' : 'ws-btn-ghost'}`}
        >
          <TerminalSquare size={13} aria-hidden="true" /> Stage 2 (2D Proj)
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pr-1 custom-scrollbar">
        {activeView === 'raw' && (
          <div className="ws-card">
            {isSketcherModel && (
              <p className="m-0 px-3 py-2 border-b border-slate-800 text-xs text-slate-300 bg-[#0b1120]">
                Edit this model in Sketcher.
              </p>
            )}
            {coordinateError && (
              <p role="status" className="m-0 px-3 py-2 border-b border-amber-500/40 bg-amber-950/50 text-xs text-amber-200">
                {coordinateError}
              </p>
            )}
            {components.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                No data loaded. Parse a PCF file in the Home/Viewer tab first.
              </div>
            ) : (
              <div className="ws-table-wrap border-0 rounded-none">
                <table className="ws-table">
                  <thead>
                    <tr>
                      <th className="ws-th w-24">ID</th>
                      <th className="ws-th w-32">Type</th>
                      <th className="ws-th">Points (XYZ, mm)</th>
                      <th className="ws-th">Attributes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {components.map((c, i) => (
                      <tr key={c.id || i} className="hover:bg-slate-800/50 transition-colors">
                        <td className="ws-td font-mono text-xs text-sky-300">{c.id}</td>
                        <td className="ws-td">
                          <span className="px-2 py-0.5 bg-[#091020] border border-slate-700 rounded text-[11px] text-slate-200 font-medium">
                            {c.type}
                          </span>
                        </td>
                        <td className="ws-td">
                          <div className="flex flex-col gap-1 text-xs font-mono text-slate-400">
                            {c.points?.map((pt, ptIdx) => (
                              <div key={ptIdx} className="flex gap-1.5 items-center">
                                <span className="text-slate-500 w-5">P{ptIdx + 1}</span>
                                {['x', 'y', 'z'].map((axis) => (
                                  <input
                                    key={`${axis}:${pt[axis]}`}
                                    type="number"
                                    step="any"
                                    aria-label={`${c.id} P${ptIdx + 1} ${axis.toUpperCase()}`}
                                    defaultValue={pt[axis]}
                                    readOnly={isSketcherModel}
                                    onBlur={(e) => commitCoordinate(e.currentTarget, i, ptIdx, axis, pt[axis])}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') e.currentTarget.blur();
                                    }}
                                    className="ws-input w-20 py-1 px-1.5 font-mono text-[11px]"
                                  />
                                ))}
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="ws-td">
                          <div className="flex flex-col gap-1 text-xs">
                            {Object.entries(c.attributes || {}).map(([k, v]) => (
                              <div key={k} className="flex items-center gap-2">
                                <span className="text-slate-400 w-24 truncate font-mono text-[11px]" title={k}>
                                  {k}:
                                </span>
                                <input
                                  type="text"
                                  value={v}
                                  readOnly={isSketcherModel}
                                  onChange={(e) => updateComponentAttribute(i, k, e.target.value)}
                                  className="ws-input flex-1 py-1 px-2 text-xs"
                                />
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        {activeView === 'stage1' && renderStage1()}
        {activeView === 'stage2' && renderStage2()}
      </div>
    </div>
  );
};
