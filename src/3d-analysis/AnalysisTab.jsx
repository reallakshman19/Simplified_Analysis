import React, { useEffect, useRef, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, PanelRightClose, PanelRightOpen, Play } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { AnalysisCanvas } from './AnalysisCanvas';
import { ComponentPanel } from './ComponentPanel';
import { DebugConsole } from './DebugConsole';
import { DebugTable } from './DebugTable';
import { ModelContractPanel } from './ModelContractPanel';
import { StatusBadge } from '../ui';

const MIN_DOCK_WIDTH = 340;
const MAX_DOCK_WIDTH = 560;

export const AnalysisTab = () => {
  const {
    segments,
    overallResult,
    includeSIF,
    setIncludeSIF,
    colorMode,
    setColorMode,
    dataGridCollapsed,
    toggleDataGrid,
    runAnalysis,
    selectedSegmentIds,
    selectedNodeId,
  } = useAnalysisStore();

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [dockWidth, setDockWidth] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1400 ? 420 : 380,
  );
  const resizingRef = useRef(false);

  const summaryRef = useRef(null);
  const supportRef = useRef(null);
  const propertiesRef = useRef(null);
  const stressRef = useRef(null);
  const reportRef = useRef(null);
  const consoleRef = useRef(null);

  const scrollToSection = (ref) => {
    if (dockCollapsed) setDockCollapsed(false);
    requestAnimationFrame(() => {
      ref?.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  useEffect(() => {
    const handleMouseMove = (event) => {
      if (!resizingRef.current) return;
      const nextWidth = Math.min(
        MAX_DOCK_WIDTH,
        Math.max(MIN_DOCK_WIDTH, window.innerWidth - event.clientX),
      );
      setDockWidth(nextWidth);
    };
    const handleMouseUp = () => {
      resizingRef.current = false;
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const hasGeometry = segments.length > 0;
  const headerBadgeStatus = overallResult || (hasGeometry ? 'READY' : 'NOT_RUN');

  return (
    <div
      data-testid="3d-simplified-analysis-tab"
      className="flex flex-1 min-h-0 flex-col overflow-hidden bg-[#020617] text-slate-100"
    >
      {/* Unified Action & Analysis Toolbar */}
      <div className="ws-toolbar justify-between">
        <div
          data-testid="3d-simplified-analysis-header"
          className="flex items-center gap-2.5 min-w-0"
        >
          <Activity size={18} className="text-sky-400 shrink-0" aria-hidden="true" />
          <h2 className="m-0 text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
            3D Simplified Calculation
          </h2>
          <StatusBadge
            status={headerBadgeStatus}
            label={overallResult || (hasGeometry ? 'Model Loaded' : 'Awaiting Model')}
          />
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={runAnalysis}
            disabled={!hasGeometry}
            className="ws-btn ws-btn-sm ws-btn-primary"
            title={hasGeometry ? 'Run 3D guided cantilever & support load screening' : 'Load piping geometry first'}
          >
            <Play size={12} aria-hidden="true" />
            <span>Run</span>
          </button>

          <label className="flex items-center gap-1.5 text-xs text-slate-200">
            <span className="text-slate-400">Color Mode:</span>
            <select
              data-testid="3d-simplified-color-mode"
              value={colorMode}
              onChange={(e) => setColorMode(e.target.value)}
              className="ws-select py-1 px-2 text-xs"
            >
              <option value="type">Component Type</option>
              <option value="stress">Stress Heatmap</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer select-none">
            <input
              data-testid="3d-simplified-include-sif"
              type="checkbox"
              checked={includeSIF}
              onChange={(e) => setIncludeSIF(e.target.checked)}
              className="accent-blue-500 cursor-pointer"
            />
            <span>Include SIF &amp; k</span>
          </label>

          <button
            type="button"
            onClick={() => setDockCollapsed((prev) => !prev)}
            title={dockCollapsed ? 'Expand Inspector Dock' : 'Collapse Inspector Dock'}
            className="ws-btn ws-btn-sm"
          >
            {dockCollapsed ? <PanelRightOpen size={14} /> : <PanelRightClose size={14} />}
            <span className="hidden lg:inline">{dockCollapsed ? 'Show Dock' : 'Hide Dock'}</span>
          </button>
        </div>
      </div>

      {/* True CAD Split Workspace: Viewport (Left/Center) + Docked Inspector (Right) */}
      <div className="flex-1 min-h-0 flex flex-row overflow-hidden">
        <AnalysisCanvas />

        {!dockCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Inspector Dock"
            onMouseDown={() => {
              resizingRef.current = true;
            }}
            title="Drag to resize Inspector Dock"
            className="w-1.5 shrink-0 cursor-col-resize bg-slate-800/80 hover:bg-blue-500/70 transition-colors"
          />
        )}

        <aside
          data-testid="3d-simplified-results-panel"
          style={{ width: dockCollapsed ? 40 : dockWidth }}
          className="shrink-0 flex flex-col min-h-0 bg-[#0f172a] border-l border-slate-700/90 overflow-hidden"
        >
          {dockCollapsed ? (
            <div className="flex flex-col items-center py-3 gap-3">
              <button
                type="button"
                onClick={() => setDockCollapsed(false)}
                title="Expand 3D Calc Inspector"
                className="ws-btn ws-btn-sm ws-btn-ghost p-1.5"
              >
                <PanelRightOpen size={15} />
              </button>
            </div>
          ) : (
            <>
              {/* Sticky Dock Jump Bar */}
              <div className="flex items-center justify-between gap-0.5 px-2 py-1.5 bg-[#0b1120] border-b border-slate-800 shrink-0">
                {[
                  ['Summary', summaryRef],
                  ['Supports', supportRef],
                  ['Properties', propertiesRef],
                  ['Stress', stressRef],
                  ['Export', reportRef],
                  ['Console', consoleRef],
                ].map(([label, targetRef]) => {
                  const isPropsActive =
                    label === 'Properties' && (selectedSegmentIds.size > 0 || Boolean(selectedNodeId));
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => scrollToSection(targetRef)}
                      className={`px-1.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        isPropsActive
                          ? 'bg-blue-600/30 text-sky-300 border border-blue-500/50'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800 border border-transparent'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Scrollable Inspector Stack */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 custom-scrollbar">
                <ModelContractPanel
                  onJumpToProperties={() => scrollToSection(propertiesRef)}
                  sectionRefs={{ summaryRef, supportRef, reportRef }}
                />

                <div ref={propertiesRef}>
                  <ComponentPanel />
                </div>

                <section ref={stressRef} className="ws-card">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={toggleDataGrid}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleDataGrid();
                      }
                    }}
                    className="ws-card-header cursor-pointer select-none"
                  >
                    <span>Results Summary</span>
                    {dataGridCollapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </div>
                  {!dataGridCollapsed && (
                    <div className="p-2">
                      <DebugTable />
                    </div>
                  )}
                </section>

                <div ref={consoleRef}>
                  <DebugConsole />
                </div>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
};
