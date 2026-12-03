import React, { useState } from 'react';
import { useAppStore } from '../store/appStore';
import { Database, Download, TerminalSquare, Layers } from 'lucide-react';
import { detectDominantPlaneFromSegments, getSegmentEndpoints, projectPointToPlane } from '../core/geometry/planeDetection';
import { selectCanonicalSegments } from '../core/geometry/adapters/selectCanonicalSegments';
import { readFiniteNumber } from '../core/solvers/readFiniteNumber.js';

// Show the Viewer's geometry and commit only valid PCF coordinate edits.
export const DataTableTab = () => {
  const components = useAppStore(state => state.components);
  const geometry = useAppStore(state => state.canonicalGeometry);
  const selectedIds = useAppStore(state => state.selectedIds);
  const updateComponentAttribute = useAppStore(state => state.updateComponentAttribute);
  const updateComponentPoint = useAppStore(state => state.updateComponentPoint);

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
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "ID,Type,Point1,Point2,Material\n";

    components.forEach(c => {
      const p1 = c.points?.[0] ? `${c.points[0].x};${c.points[0].y};${c.points[0].z}` : '';
      const p2 = c.points?.[1] ? `${c.points[1].x};${c.points[1].y};${c.points[1].z}` : '';
      const mat = c.attributes?.MATERIAL || c.attributes?.['ITEM-CODE'] || '';
      csvContent += `${c.id},${c.type},${p1},${p2},${mat}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "pcf_data.csv");
    document.body.appendChild(link);
    link.click();
  };

  const renderStage1 = () => {
     const data = components.filter(component => selectedIds.has(component.id));
     return (
         <div className="bg-slate-800 rounded-lg border border-slate-700 p-4">
             <h3 className="text-white mb-4 text-sm font-bold border-b border-slate-700 pb-2">Stage 1: Selected 3D Geometry ({data.length})</h3>
             {data.length === 0 ? <p className="text-slate-500 text-sm">No geometry selected in 3D Viewer.</p> : (
                 <div className="overflow-x-auto text-xs">
                    <table className="w-full text-left text-slate-300">
                        <thead className="bg-slate-900 text-slate-400">
                            <tr>
                                <th className="p-2">ID</th>
                                <th className="p-2">Type</th>
                                <th className="p-2">3D Points</th>
                                <th className="p-2">Material / Item</th>
                            </tr>
                        </thead>
                        <tbody>
                            {data.map(c => (
                                <tr key={c.id} className="border-b border-slate-700">
                                    <td className="p-2 text-blue-400 font-mono">{c.id}</td>
                                    <td className="p-2">{c.type}</td>
                                    <td className="p-2 font-mono">{JSON.stringify(c.points)}</td>
                                    <td className="p-2">{c.attributes?.MATERIAL || c.attributes?.['ITEM-CODE']}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                 </div>
             )}
         </div>
     )
  };

  const renderStage2 = () => {
     const model = selectedIds.size ? selectCanonicalSegments(geometry, selectedIds) : geometry;
     if (!model?.segments?.length) {
         return <div className="p-4 text-slate-500 text-sm">Load pipe geometry in 3D Viewer or select a pipe component to preview a projection.</div>;
     }
     // Project each segment independently so disconnected runs and branches keep their positions.
     const { plane } = detectDominantPlaneFromSegments(model.segments, { nodes: model.nodes });
     const nodesById = new Map(model.nodes.map(node => [node.id, node]));
     const segments2D = model.segments.map(segment => {
         const { start, end } = getSegmentEndpoints(segment, nodesById);
         return { id: segment.id, start2D: projectPointToPlane(start, plane).slice(0, 2), end2D: projectPointToPlane(end, plane).slice(0, 2), trueLength: Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) };
     });

     return (
         <div className="bg-slate-800 rounded-lg border border-slate-700 p-4">
             <h3 className="text-white mb-4 text-sm font-bold border-b border-slate-700 pb-2 flex justify-between">
                 <span>Stage 2: Orthographic Preview ({model.unit})</span>
                 <span className="text-blue-400 font-mono">Target Plane: {plane}</span>
             </h3>
             {!model.valid && <p role="status" className="mb-3 text-sm text-amber-300">Geometry validation found errors. Review the imported components before analysis.</p>}
             <div className="overflow-x-auto text-xs">
                <table className="w-full text-left text-slate-300">
                    <thead className="bg-slate-900 text-slate-400">
                        <tr>
                            <th className="p-2">ID</th>
                            <th className="p-2">Start 2D</th>
                            <th className="p-2">End 2D</th>
                            <th className="p-2">True Length</th>
                        </tr>
                    </thead>
                    <tbody>
                        {segments2D.map((s) => (
                            <tr key={s.id} className="border-b border-slate-700">
                                <td className="p-2 text-blue-400 font-mono">{s.id}</td>
                                <td className="p-2 font-mono">[{s.start2D?.map(v => v.toFixed(2)).join(', ')}]</td>
                                <td className="p-2 font-mono">[{s.end2D?.map(v => v.toFixed(2)).join(', ')}]</td>
                                <td className="p-2 font-mono text-green-400">{s.trueLength?.toFixed(2)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
             </div>

         </div>
     )
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#020617] p-5 overflow-hidden text-slate-200">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2 m-0">
          <Database size={18} className="text-sky-400" aria-hidden="true" />
          <span>2D Transform Datatable Debug</span>
        </h2>
        <button
          type="button"
          onClick={exportCSV}
          className="ws-btn"
        >
          <Download size={14} aria-hidden="true" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* TABS FOR STAGES */}
      <div className="flex gap-1.5 mb-4 border-b border-slate-800 pb-2.5">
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
          <div className="ws-card shadow-xl">
            {isSketcherModel && <p className="p-3 text-sm text-slate-300">Edit this model in Sketcher.</p>}
            {coordinateError && <p role="status" className="p-3 text-sm text-amber-300">{coordinateError}</p>}
            {components.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                No data loaded. Parse a PCF file in the 3D Viewer tab first.
                </div>
            ) : (
                <table className="w-full text-left border-collapse text-sm">
                <thead>
                    <tr className="bg-slate-900 border-b border-slate-700">
                    <th className="p-3 text-slate-400 font-semibold w-24">ID</th>
                    <th className="p-3 text-slate-400 font-semibold w-32">Type</th>
                    <th className="p-3 text-slate-400 font-semibold">Points (XYZ, mm)</th>
                    <th className="p-3 text-slate-400 font-semibold">Attributes</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-700">
                    {components.map((c, i) => (
                    <tr key={c.id || i} className="hover:bg-slate-700/50 transition-colors">
                        <td className="p-3 font-mono text-xs text-blue-400">{c.id}</td>
                        <td className="p-3">
                        <span className="px-2 py-1 bg-slate-900 rounded text-xs text-slate-300 font-medium">
                            {c.type}
                        </span>
                        </td>
                        <td className="p-3">
                        <div className="flex flex-col gap-1 text-xs font-mono text-slate-400">
                            {c.points?.map((pt, ptIdx) => (
                            <div key={ptIdx} className="flex gap-2 items-center">
                                <span className="text-slate-500 w-4">P{ptIdx + 1}</span>
                                {['x', 'y', 'z'].map(axis => (
                                    <input
                                        key={`${axis}:${pt[axis]}`}
                                        type="number"
                                        step="any"
                                        aria-label={`${c.id} P${ptIdx + 1} ${axis.toUpperCase()}`}
                                        defaultValue={pt[axis]}
                                        readOnly={isSketcherModel}
                                        onBlur={e => commitCoordinate(e.currentTarget, i, ptIdx, axis, pt[axis])}
                                        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                                        className="w-16 bg-slate-900 border border-slate-600 rounded px-1 text-slate-300"
                                    />
                                ))}
                            </div>
                            ))}
                        </div>
                        </td>
                        <td className="p-3">
                        <div className="flex flex-col gap-1 text-xs">
                            {Object.entries(c.attributes || {}).map(([k, v]) => (
                            <div key={k} className="flex items-center gap-2">
                                <span className="text-slate-500 w-24 truncate" title={k}>{k}:</span>
                                <input
                                type="text"
                                value={v}
                                readOnly={isSketcherModel}
                                onChange={(e) => updateComponentAttribute(i, k, e.target.value)}
                                className="flex-1 bg-slate-900 border border-slate-600 rounded px-2 py-0.5 text-slate-300 focus:border-blue-500 focus:outline-none"
                                />
                            </div>
                            ))}
                        </div>
                        </td>
                    </tr>
                    ))}
                </tbody>
                </table>
            )}
            </div>
        )}
        {activeView === 'stage1' && renderStage1()}
        {activeView === 'stage2' && renderStage2()}
      </div>
    </div>
  );
};
