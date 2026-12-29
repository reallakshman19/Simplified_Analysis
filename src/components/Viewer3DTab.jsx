import {browserReplacement} from '../sketcher/adapters/replacementProtection.js';
import React, { useEffect, useRef } from 'react';
import {
  Activity,
  Box,
  Crosshair,
  Download,
  FolderOpen,
  Maximize2,
  PenTool,
  Play,
  Scissors,
  Table,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { PcfViewer3D, setClippingBounds } from '../utils/viewer3d';
import { parsePcfWithDiagnostics } from '../pcf/pcfParser';
import { serializePcf } from '../pcf/pcfSerializer';
import { log } from '../utils/logger';
import { mock5LegData } from '../mocks/mock5Leg';
import { useSketchStore } from '../sketcher/SketcherStore';
import { canonicalGeometryToSketcher } from '../core/geometry/adapters/sketcherToCanonicalGeometry.js';

/** Read the canonical model behind the visible Viewer or its current selection. */
function getViewerHandoffGeometry() {
  const app = useAppStore.getState();
  const geometry = app.selectedIds.size ? app.getSelectedCanonicalGeometry() : app.canonicalGeometry;
  if (!geometry?.segments?.length || geometry.valid === false) {
    const error = geometry?.diagnostics?.find(({ severity }) => severity === 'error');
    alert(error?.message || 'No valid canonical pipe geometry in the selected model.');
    return null;
  }
  return geometry;
}

export const Viewer3DTab = () => {
  const components = useAppStore((state) => state.components);
  const setComponents = useAppStore((state) => state.setComponents);
  const pcfText = useAppStore((state) => state.pcfText);
  const setPcfText = useAppStore((state) => state.setPcfText);
  const toggleSelection = useAppStore((state) => state.toggleSelection);
  const selectedIds = useAppStore((state) => state.selectedIds);
  const setProcessingStage = useAppStore((state) => state.setProcessingStage);
  const canonicalGeometry = useAppStore((state) => state.canonicalGeometry);
  const geometryDiagnostics = canonicalGeometry?.diagnostics;

  const containerRef = useRef(null);
  const viewerRef = useRef(null);

  const [showSectionBox, setShowSectionBox] = React.useState(false);
  const [clipBounds, setClipBounds] = React.useState({
    minX: -1000000,
    maxX: 1000000,
    minY: -1000000,
    maxY: 1000000,
    minZ: -1000000,
    maxZ: 1000000,
  });

  const selectedComps = components.filter((c) => selectedIds.has(c.id));
  const numElements = selectedComps.length;
  const numBends = selectedComps.filter((c) => c.type === 'ELBOW' || c.type === 'BEND').length;
  const numTees = selectedComps.filter((c) => c.type === 'TEE').length;

  useEffect(() => {
    setProcessingStage('stage1', selectedComps);
  }, [selectedIds, components, setProcessingStage]);

  useEffect(() => {
    setClippingBounds(
      clipBounds.minX,
      clipBounds.maxX,
      clipBounds.minY,
      clipBounds.maxY,
      clipBounds.minZ,
      clipBounds.maxZ,
    );
  }, [clipBounds]);

  const handleClipChange = (axis, value) => {
    setClipBounds((prev) => ({ ...prev, [axis]: Number(value) }));
  };

  const loadMockData = () => {
    setComponents(mock5LegData);
    setPcfText('// Loaded Mock 5-Leg System');
    log('info', 'Viewer3DTab', 'Loaded mock5LegData for testing.');
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const text = await file.text();
    setPcfText(text);
    event.target.value = '';
  };

  const handleClear = () => {
    setPcfText('');
    setComponents([]);
  };

  const handleGenerate3D = () => {
    if (!pcfText.trim()) {
      setComponents([]);
      alert('Please paste or load PCF text first.');
      return;
    }
    const parseResult = parsePcfWithDiagnostics(pcfText);
    const parsedComponents = parseResult.components;
    log('info', 'Viewer3DTab', 'PCF parsed from text', {
      count: parsedComponents.length,
      diagnostics: parseResult.diagnostics,
      summary: parseResult.summary,
    });

    setComponents(parsedComponents);
    if (parsedComponents.length === 0) {
      const blockingDiagnostic = parseResult.diagnostics.find(({ severity }) => severity === 'error');
      alert(blockingDiagnostic?.message || 'No valid pipe components found in PCF text.');
    }
  };

  const handleExportPcf = () => {
    if (!components.length) {
      alert('No components are available to export. Generate or load PCF first.');
      return;
    }

    const text = serializePcf(components);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'simplified-analysis-export.pcf';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    log('info', 'Viewer3DTab', 'Exported PCF from parsed components.', {
      componentCount: components.length,
      canonicalSummary: canonicalGeometry?.summary,
      diagnosticCount: geometryDiagnostics?.length || 0,
    });
  };

  useEffect(() => {
    if (!containerRef.current) return;

    if (!viewerRef.current) {
      viewerRef.current = new PcfViewer3D(containerRef.current);
      viewerRef.current.onSelectToggle = (id) => {
        toggleSelection(id);
      };
    }

    if (viewerRef.current) {
      viewerRef.current.render(components);
      viewerRef.current.updateSelection(selectedIds);
    }
  }, [components]);

  useEffect(() => {
    return () => {
      if (viewerRef.current) {
        viewerRef.current.dispose();
        viewerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (viewerRef.current) {
      viewerRef.current.updateSelection(selectedIds);
    }
  }, [selectedIds]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#020617] overflow-hidden p-2.5 gap-2.5">
      <div className="flex flex-row gap-2.5 flex-1 min-h-0 w-full">
        {/* Left Dock: PCF Input Panel */}
        <aside className="w-[310px] xl:w-[330px] flex flex-col shrink-0 bg-[#0f172a] border border-slate-700/90 rounded-lg overflow-hidden shadow-lg">
          <div className="flex items-center gap-1.5 px-3 py-2 bg-[#1e293b] border-b border-slate-700">
            <span className="text-slate-200 font-bold text-xs tracking-wider uppercase mr-auto">
              PCF Input
            </span>

            <button
              type="button"
              title="Load 5-Leg Mock Data"
              className="ws-btn ws-btn-sm"
              onClick={loadMockData}
            >
              Mock
            </button>

            <label
              title="Open a .pcf file from disk"
              aria-label="Open PCF file"
              className="ws-btn ws-btn-sm cursor-pointer"
            >
              <FolderOpen size={13} aria-hidden="true" />
              <input type="file" accept=".pcf,.txt" className="hidden" onChange={handleFileUpload} />
            </label>

            <button
              type="button"
              title="Clear scene and reset"
              aria-label="Clear scene and reset"
              className="ws-btn ws-btn-sm"
              onClick={handleClear}
            >
              <Trash2 size={13} className="text-rose-400" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 flex flex-col bg-[#091020] relative min-h-0">
            <textarea
              value={pcfText}
              onChange={(e) => setPcfText(e.target.value)}
              placeholder="Paste PCF content here, or open a .pcf file..."
              className="absolute inset-0 w-full h-full bg-transparent text-sky-200 placeholder:text-slate-500 font-mono text-[11px] leading-relaxed p-3 outline-none resize-none custom-scrollbar whitespace-pre"
            />
          </div>

          <div className="p-2.5 border-t border-slate-800 bg-[#0f172a]">
            <button
              type="button"
              onClick={handleGenerate3D}
              className="ws-btn ws-btn-success w-full py-2"
            >
              <Play size={13} aria-hidden="true" />
              <span>Generate 3D</span>
            </button>
          </div>
        </aside>

        {/* Right Workspace: 3D Visualization Panel */}
        <section className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0f172a] border border-slate-700/90 rounded-lg shadow-lg overflow-hidden">
          {/* Top Viewer Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 bg-[#1e293b] border-b border-slate-700 shrink-0">
            <div className="flex items-center bg-[#091020] p-0.5 rounded-md border border-slate-700 gap-0.5">
              <button
                type="button"
                className="px-2.5 py-1 bg-amber-600 text-white shadow-sm rounded text-[11px] font-bold flex items-center gap-1.5 cursor-default"
              >
                <Box size={13} aria-hidden="true" />
                <span>3D View</span>
              </button>
              <button
                type="button"
                onClick={() => useAppStore.getState().setActiveTab('pcf')}
                className="px-2.5 py-1 text-slate-300 hover:text-white hover:bg-slate-800 rounded text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Table size={13} aria-hidden="true" />
                <span>3DV Data Table</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (viewerRef.current && typeof viewerRef.current._fitCamera === 'function') {
                    viewerRef.current._fitCamera();
                  } else if (viewerRef.current && typeof viewerRef.current.fitCamera === 'function') {
                    viewerRef.current.fitCamera();
                  }
                }}
                className="px-2.5 py-1 text-slate-300 hover:text-white hover:bg-slate-800 rounded text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Crosshair size={13} aria-hidden="true" />
                <span>Auto center</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSectionBox(!showSectionBox)}
                className={`px-2.5 py-1 text-[11px] font-medium flex items-center gap-1.5 rounded cursor-pointer transition-colors ${
                  showSectionBox
                    ? 'text-emerald-200 bg-emerald-900/60 border border-emerald-500/40'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Scissors size={13} aria-hidden="true" />
                <span>Section Box</span>
              </button>
            </div>

            <div className="ml-auto flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  if (containerRef.current) {
                    if (document.fullscreenElement) {
                      document.exitFullscreen();
                    } else {
                      containerRef.current.requestFullscreen();
                    }
                  }
                }}
                className="ws-btn ws-btn-sm"
              >
                <Maximize2 size={12} aria-hidden="true" />
                <span>Full Screen</span>
              </button>

              <button
                type="button"
                onClick={handleExportPcf}
                className="ws-btn ws-btn-sm ws-btn-success"
              >
                <Download size={12} aria-hidden="true" />
                <span>Export as PCF</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const canonical = getViewerHandoffGeometry();
                  if (!canonical) return;
                  // 3D Calc's store loads on first use, so the Home tab starts without the whole 3D Calc code.
                  const { useAnalysisStore } = await import('../3d-analysis/AnalysisStore');
                  const analysis = useAnalysisStore.getState();
                  if (canonical.source === 'sketcher') {
                    const sketch = canonicalGeometryToSketcher(canonical);
                    const archive=canonical.editableSource;
                    if(archive?.document?.sourceModel){
                      const {buildSketchAnalysisInput}=await import('../sketcher/adapters/sketchAnalysisInput.js');
                      const doc=archive.document;
                      const all=canonical.segments.length===doc.segments.length;
                      const scope=all?'FULL_MODEL':'CONNECTED_SELECTION';
                      const seeds=Object.keys(sketch.nodes);
                      const input=buildSketchAnalysisInput({...doc,modelRevision:null},scope,{verticalAxis:doc.projectFrame.upAxis,seeds:all?null:seeds});
                      if(!all&&input.segments.length!==canonical.segments.length){alert('Select the complete connected source system before sending to 3D Calc.');return;}
                      analysis.importFromSketcher(input.nodes,input.segments,{...input.settings,archivedSourceSketch:{scope,document:doc}});
                    }else analysis.importFromSketcher(sketch.nodes, sketch.segments, {
                      designTemperature: canonical.summary?.designTemperature_F,
                    });
                  } else if (!analysis.importFromCanonicalGeometry(canonical)) {
                    alert('3D Calc could not import the selected Viewer geometry.');
                    return;
                  }
                  useAppStore.getState().setActiveTab('3d-analysis');
                }}
                className="ws-btn ws-btn-sm ws-btn-primary"
                disabled={components.length === 0}
              >
                <Activity size={12} aria-hidden="true" />
                <span>Send to GC 3D</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const sketchStore = useSketchStore.getState();
                  const appState = useAppStore.getState();

                  const canonical = getViewerHandoffGeometry();
                  if (!canonical||sketchStore.interactionMode==='view') return;
                  if(!browserReplacement(sketchStore,appState.projectFrame,'Transferring current 3D Viewer model').ok)return;
                  sketchStore.importFromCanonicalGeometry(canonical);
                  sketchStore.triggerAutoCenter();
                  appState.setActiveTab('sketcher');
                }}
                className="ws-btn ws-btn-sm bg-violet-700 hover:bg-violet-600 border-violet-500 text-violet-50"
                disabled={components.length === 0}
              >
                <PenTool size={12} aria-hidden="true" />
                <span>Edit in 2D Sketcher</span>
              </button>
            </div>
          </div>

          {/* Status Strip */}
          <div className="px-3 py-1.5 bg-[#0b1120] border-b border-slate-800 flex items-center justify-between text-[11px] shrink-0">
            <div className="text-slate-300 font-medium flex gap-4 font-mono">
              <span>Selected: {numElements} Elements</span>
              <span>Bends: {numBends}</span>
              <span>Tees: {numTees}</span>
            </div>
            <span className="text-emerald-300 font-mono text-[11px]">
              {components.length} components rendered · {canonicalGeometry?.summary?.nodeCount || 0} nodes ·{' '}
              {canonicalGeometry?.summary?.segmentCount || 0} segments
              {geometryDiagnostics?.length ? ` · ${geometryDiagnostics.length} diagnostics` : ''}
            </span>
          </div>

          {/* 3D Canvas & Optional Floating Section Box / MTO Selection */}
          <div className="flex-1 relative bg-[#020617] overflow-hidden flex flex-row min-h-0">
            {showSectionBox && (
              <div
                className="absolute top-3 left-3 z-10 w-64 bg-slate-900/95 backdrop-blur border border-slate-700 rounded-lg p-3 flex flex-col gap-2 text-xs text-slate-200"
                style={{ boxShadow: 'var(--ws-shadow-popover)' }}
              >
                <div className="font-bold text-slate-100 mb-0.5">Section Box (Clipping Planes)</div>
                {[
                  ['Min X', 'Max X', 'minX', 'maxX'],
                  ['Min Y', 'Max Y', 'minY', 'maxY'],
                  ['Min Z', 'Max Z', 'minZ', 'maxZ'],
                ].map(([minLabel, maxLabel, minKey, maxKey]) => (
                  <div key={minKey} className="flex flex-col gap-1">
                    <div className="flex justify-between text-[11px] font-mono text-slate-300">
                      <span>{minLabel}: {clipBounds[minKey]}</span>
                      <span>{maxLabel}: {clipBounds[maxKey]}</span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="range"
                        min="-1000000"
                        max="1000000"
                        step="10"
                        value={clipBounds[minKey]}
                        onChange={(e) => handleClipChange(minKey, e.target.value)}
                        className="w-1/2 accent-blue-500"
                      />
                      <input
                        type="range"
                        min="-1000000"
                        max="1000000"
                        step="10"
                        value={clipBounds[maxKey]}
                        onChange={(e) => handleClipChange(maxKey, e.target.value)}
                        className="w-1/2 accent-blue-500"
                      />
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  className="ws-btn ws-btn-sm mt-1 w-full"
                  onClick={() =>
                    setClipBounds({
                      minX: -1000000,
                      maxX: 1000000,
                      minY: -1000000,
                      maxY: 1000000,
                      minZ: -1000000,
                      maxZ: 1000000,
                    })
                  }
                >
                  Reset Bounds
                </button>
              </div>
            )}

            <div ref={containerRef} className="flex-1 relative min-w-0">
              {components.length === 0 && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none p-4">
                  <span className="text-slate-300 text-xs font-medium bg-slate-900/90 border border-slate-700 px-3.5 py-2 rounded-md shadow">
                    Paste PCF or open file, then click Generate 3D.
                  </span>
                </div>
              )}
            </div>

            {selectedComps.length > 0 && (
              <aside className="w-[300px] border-l border-slate-700 bg-[#0f172a] text-slate-200 overflow-y-auto flex flex-col shrink-0 text-[11px] custom-scrollbar">
                <div className="p-2.5 border-b border-slate-700 font-bold bg-[#1e293b] sticky top-0 flex justify-between items-center text-slate-100">
                  <span>Selected Properties (MTO)</span>
                  <span className="font-mono text-[10px] text-sky-300">{selectedComps.length}</span>
                </div>
                <div className="p-2.5 flex flex-col gap-2">
                  {selectedComps.map((c, i) => (
                    <div key={c.id || i} className="bg-slate-950/80 border border-slate-800 p-2.5 rounded-md">
                      <div className="font-bold text-sky-300 border-b border-slate-800 pb-1 mb-1.5 font-mono">
                        {c.type} - {c.id || `C-${i}`}
                      </div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                        <span className="text-slate-400">Material:</span>
                        <span className="text-slate-200 truncate">
                          {c.attributes?.MATERIAL || c.attributes?.['ITEM-CODE'] || 'N/A'}
                        </span>
                        <span className="text-slate-400">Coords:</span>
                        <span className="truncate font-mono text-slate-300" title={JSON.stringify(c.points)}>
                          {c.points && c.points.length > 0
                            ? `[${c.points[0].x}, ${c.points[0].y}, ${c.points[0].z}]`
                            : 'N/A'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </aside>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
