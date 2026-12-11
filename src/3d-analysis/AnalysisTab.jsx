import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  FileInput,
  FolderOpen,
  PanelRightClose,
  PenLine,
  PanelRightOpen,
  Play,
  Save,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { EXPANSION_RULES } from '../core/solvers/gc3d/expansionRules.js';
import { CALC_METHODS, isLumpedMethod, isCodeStressMethod } from '../core/solvers/gc3d/calcMethods.js';
import { METHOD_GROUPS, methodsOf } from './methods/registry.js';
import CodeStressCard from './CodeStressCard.jsx';
import { LumpedRouteResultPanel } from './LumpedRouteResultPanel';
import { MOCK_MODELS, loadMockModel } from './mockModels.js';
import { buildCalc3DProject, parseCalc3DProject } from './project/calc3DProject.js';
import { downloadTextFile } from '../core/pcfx/pcfxFileUtils.js';
import { ResultCaseControl } from './view/Legend.jsx';
import { useResultView } from './view/useResultView.js';
import { ModelCheckCard } from './ModelCheckCard.jsx';
import { useModelChecks } from './professional/useProfessionalView.js';
import { ResultsDrawer } from './professional/ResultsDrawer.jsx';
import { StatusBar } from './professional/StatusBar.jsx';
import { StressSummary } from './professional/StressSummary.jsx';
import { BatchInspector } from './workspace/BatchInspector.jsx';
import { WorkspacePrefs } from './workspace/WorkspacePrefs.jsx';
import { loadPrefs } from './workspace/preferences.js';
import { useViewOptions } from './view/viewOptions.js';
import { ModelBrowser } from './browser/ModelBrowser.jsx';
import { fitDocks } from './browser/dockLayout.js';
import { ElementInput } from './professional/ElementInput.jsx';
import { MeasurementPanel } from './advanced/MeasurementPanel.jsx';
import { ComparePanel } from './advanced/ComparePanel.jsx';
import { PcfExportButton } from './advanced/PcfExportButton.jsx';
import { AnalysisCanvas } from './AnalysisCanvas';
import { ComponentPanel } from './ComponentPanel';
import { ConfigPanel } from './ConfigPanel';
import { DebugConsole } from './DebugConsole';
import { DebugTable } from './DebugTable';
import { ModelContractPanel } from './ModelContractPanel';
import SupportLoadToolbar from './SupportLoadToolbar.jsx';
import { analysisToSketcher } from './project/analysisToSketcher.js';
import { sketcherToCanonicalGeometry } from '../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { useAppStore } from '../store/appStore.js';
import { useSketchStore } from '../sketcher/SketcherStore';
import { statusWords } from './run/statusWords.js';

const MIN_DOCK_WIDTH = 340;
const MAX_DOCK_WIDTH = 560;

export const AnalysisTab = () => {
  const {
    segments,
    nodeResults,
    overallResult,
    includeSIF,
    setIncludeSIF,
    expansionRule,
    setExpansionRule,
    calcMethod,
    setCalcMethod,
    colorMode,
    setColorMode,
    dataGridCollapsed,
    toggleDataGrid,
    runAnalysis,
    selectedSegmentIds,
    selectedNodeId,
  } = useAnalysisStore();

  const browserSupportLoads=useAnalysisStore(s=>s.viewSupportLoads);
  const resultView=useResultView();
  useEffect(()=>{if(colorMode==='disp'&&!resultView.current)setColorMode('type');},[colorMode,resultView.current,setColorMode]);
  const findings=useModelChecks();
  const errorCount=findings.filter(f=>f.level==='error').length;
  const [prefs]=useState(()=>loadPrefs(()=>window.localStorage));
  const [dockCollapsed, setDockCollapsed] = useState(prefs.rightClosed??false);
  const [resultNav,setResultNav]=useState(null),[resultHeight,setResultHeight]=useState(prefs.resultHeight??240),[resultsOpen,setResultsOpen]=useState(prefs.resultsOpen??false);
  useEffect(()=>{const fields=['labels','labelBudget','showPipeLabels','showSupportTags'];useViewOptions.setState(Object.fromEntries(fields.filter(k=>prefs[k]!==undefined).map(k=>[k,prefs[k]])));},[prefs]);
  const navigateResult=(tab,caseId,category)=>{if(caseId)useViewOptions.getState().setResultCase(caseId);setResultNav(n=>({tab,category,seq:(n?.seq??0)+1}));setResultsOpen(true);};
  const [paramsOpen, setParamsOpen] = useState(false);
  const [projectMessage, setProjectMessage] = useState(null);
  const editWarnings=useAnalysisStore(s=>s.propertyEditWarnings);
  // S9b: a 3D Solver project opened from Pipe Solver lands here with its notes.
  const openNotice = useAnalysisStore((s) => s.openNotice);
  useEffect(() => {
    if (!openNotice) return;
    setProjectMessage({ error: false, text: openNotice });
    useAnalysisStore.setState({ openNotice: null });
  }, [openNotice]);
  const projectInputRef = useRef(null);
  const saveProject = () => {
    const state = useAnalysisStore.getState();
    if (!state.segments.length) { setProjectMessage({ error: true, text: 'Nothing to save: the model is empty.' }); return; }
    downloadTextFile('3d-calc-project.json', `${JSON.stringify(buildCalc3DProject(state), null, 2)}
`, 'application/json');
    setProjectMessage({ error: false, text: 'Saved 3d-calc-project.json.' });
  };
  // UXML from GLB-PCF-2.5-Editor ("Export UXML"): geometry only. The reader loads on first use.
  const uxmlInputRef = useRef(null);
  const importUxml = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const { uxmlToCanonical } = await import('../core/geometry/adapters/uxmlToCanonical.js');
      const result = uxmlToCanonical(await file.text(), { verticalAxis: useAnalysisStore.getState().verticalAxis });
      if (!result.geometry.segments.length) throw new Error('the file has no pipe 3D Calc can use.');
      if (!useAnalysisStore.getState().importFromUxmlResult(result)) throw new Error('the route did not pass the geometry check.');
      const { nodeCount, segmentCount, supports } = result.geometry.summary;
      setProjectMessage({ error: false, text: [`Imported ${file.name}: ${segmentCount} pieces, ${nodeCount} nodes, ${supports} supports.`, ...result.notes].join(' ') });
    } catch (error) {
      setProjectMessage({ error: true, text: `Could not import ${file.name}: ${error.message}` });
    }
  };
  const openProject = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const project = parseCalc3DProject(await file.text());
      if (!useAnalysisStore.getState().loadCalc3DProject(project)) throw new Error('The project has no route to load.');
      setProjectMessage({ error: false, text: [`Opened ${file.name}.`, ...project.notes].join(' ') });
    } catch (error) {
      setProjectMessage({ error: true, text: `Could not open ${file.name}: ${error.message}` });
    }
  };
  const [dockWidth, setDockWidth] = useState(() =>
    prefs.rightWidth??(typeof window !== 'undefined' && window.innerWidth >= 1400 ? 420 : 380),
  );
  const resizingRef = useRef(false);
  const workspaceRef=useRef(null),[workspaceWidth,setWorkspaceWidth]=useState(()=>window.innerWidth);
  const [browserClosed,setBrowserClosed]=useState(prefs.leftClosed??false),[browserWidth,setBrowserWidth]=useState(prefs.leftWidth??240),[dockPriority,setDockPriority]=useState(prefs.priority??'right');
  const layout=fitDocks(workspaceWidth,browserWidth,dockWidth,browserClosed,dockCollapsed,dockPriority);
  const inspectorClosed=layout.rightCollapsed;
  const showInspector=()=>{setDockPriority('right');setDockCollapsed(false);};
  useEffect(()=>{const el=workspaceRef.current;if(!el)return;const read=()=>setWorkspaceWidth(el.clientWidth);read();const observer=new ResizeObserver(read);observer.observe(el);return()=>observer.disconnect();},[]);

  const summaryRef = useRef(null);
  const supportRef = useRef(null);
  const propertiesRef = useRef(null);
  const stressRef = useRef(null);
  const reportRef = useRef(null);
  const consoleRef = useRef(null);

  const scrollToSection = (ref) => {
    if (inspectorClosed) showInspector();
    requestAnimationFrame(() => {
      ref?.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  useEffect(() => {
    const handleMouseMove = (event) => {
      if (!resizingRef.current) return;
      const nextWidth = Math.min(
        MAX_DOCK_WIDTH,
        Math.max(MIN_DOCK_WIDTH, (workspaceRef.current?.getBoundingClientRect().right??window.innerWidth) - event.clientX),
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

  useEffect(() => {
    if (!paramsOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setParamsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paramsOpen]);

  const hasGeometry = segments.length > 0;
  const headerBadgeStatus = overallResult || (hasGeometry ? 'READY' : 'NOT_RUN');
  const headerWords = overallResult ? statusWords(overallResult) : null; // S3 passes the missing items

  const propertiesSection = (
    <div ref={propertiesRef}>
      {selectedSegmentIds.size>1?<BatchInspector/>:<ComponentPanel />}
    </div>
  );

  const stressSection = (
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
        <span className="flex items-center gap-1.5">
          <span>Nodal Stress Summary</span>
          {nodeResults.length > 0 && (
            <span className="font-mono text-[10px] text-slate-400">({nodeResults.length})</span>
          )}
        </span>
        {dataGridCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
      </div>
      {!dataGridCollapsed && (
        <div className="p-2 space-y-2">
          <StressSummary />
          {isCodeStressMethod(calcMethod) && <CodeStressCard />}
          {isCodeStressMethod(calcMethod) && (
            <div className="text-[11px] text-slate-400">Per-leg screen (runs underneath for the nozzle check):</div>
          )}
          <DebugTable />
        </div>
      )}
    </section>
  );

  return (
    <div
      data-testid="3d-simplified-analysis-tab"
      className="flex flex-1 min-h-0 flex-col overflow-hidden bg-[#020617] text-slate-100 relative"
    >
      {/* Unified Action & Analysis Toolbar */}
      <div className="ws-toolbar justify-between flex-wrap gap-y-1.5">
        <div
          data-testid="3d-simplified-analysis-header"
          className="flex items-center gap-2.5 min-w-0"
        >
          <Activity size={18} className="text-sky-400 shrink-0" aria-hidden="true" />
          <h2 className="m-0 text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
            3D Simplified Calculation
          </h2>
          {/* No pass / qualified label here (owner 2026-12-11); the status stays for tests and the report. */}
          <span hidden data-testid="3d-simplified-header-status" title={headerWords?.title || undefined}>{headerWords?.label || headerBadgeStatus}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={runAnalysis}
            disabled={!hasGeometry}
            className="ws-btn ws-btn-sm ws-btn-primary"
            title={hasGeometry ? 'Run 3D guided cantilever & support load screening' : 'Load piping geometry first'}
          >
            <Play size={12} aria-hidden="true" />
            <span>Run</span>{errorCount>0&&<span className="bg-red-800 text-white rounded px-1" data-testid="3d-simplified-run-errors" title="Model errors; Run is still available">{errorCount}</span>}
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
              {resultView.current&&<option value="disp">Movement</option>}
            </select>
          </label>
          <ResultCaseControl />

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

          <label className="flex items-center gap-1.5 text-xs text-slate-200" title={CALC_METHODS.find((m) => m.id === calcMethod)?.note}>
            <span className="text-slate-400">Stress:</span>
            <select
              data-testid="3d-simplified-calc-method"
              value={calcMethod}
              onChange={(e) => setCalcMethod(e.target.value)}
              className="ws-select py-1 px-2 text-xs"
              aria-label="Calculation method"
            >
              {METHOD_GROUPS.map((group) => {
                const options = methodsOf('calc').filter((m) => m.group === group);
                return options.length ? (
                  <optgroup key={group} label={group}>
                    {options.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </optgroup>
                ) : null;
              })}
            </select>
          </label>

          <SupportLoadToolbar />
          <button type="button" className="ws-btn ws-btn-sm" onClick={()=>{setParamsOpen(true);requestAnimationFrame(()=>document.querySelector('[data-testid="3d-simplified-load-cases"]')?.scrollIntoView({block:'start'}));}}>Load cases</button>
          <WorkspacePrefs snapshot={{leftWidth:browserWidth,rightWidth:dockWidth,leftClosed:browserClosed,rightClosed:dockCollapsed,priority:dockPriority,resultHeight,resultsOpen}}/>

          {!isLumpedMethod(calcMethod) && (
          <label className="flex items-center gap-1.5 text-xs text-slate-200" title={EXPANSION_RULES.find((r) => r.id === expansionRule)?.note}>
            <span className="text-slate-400">Expansion:</span>
            <select
              data-testid="3d-simplified-expansion-rule"
              value={expansionRule}
              onChange={(e) => setExpansionRule(e.target.value)}
              className="ws-select py-1 px-2 text-xs"
              aria-label="Thermal expansion rule"
            >
              {EXPANSION_RULES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
          </label>
          )}

          <button
            type="button"
            data-testid="3d-simplified-save-project"
            onClick={saveProject}
            title="Save the 3D Calc model and settings as a project file"
            className="ws-btn ws-btn-sm"
          >
            <Save size={13} aria-hidden="true" />
            <span>Save</span>
          </button>
          <button
            type="button"
            data-testid="3d-simplified-open-project"
            onClick={() => projectInputRef.current?.click()}
            title="Open a 3D Calc project, or an old Pipe Solver 3D Solver project"
            className="ws-btn ws-btn-sm"
          >
            <FolderOpen size={13} aria-hidden="true" />
            <span>Open</span>
          </button>
          <ElementInput />
          <PcfExportButton />
          <button
            type="button"
            data-testid="3d-simplified-edit-in-sketcher"
            disabled={!hasGeometry}
            onClick={() => {
              const sketch = useSketchStore.getState();
              if (Object.keys(sketch.nodes).length > 0
                && !window.confirm('The Sketcher already has geometry. Replace it with the 3D Calc model?')) return;
              const { nodes: n, segments: s } = useAnalysisStore.getState();
              const graph = analysisToSketcher(n, s);
              sketch.importFromCanonicalGeometry(sketcherToCanonicalGeometry(graph.nodes, graph.segments, { source: '3d-calc' }));
              sketch.triggerAutoCenter?.();
              useAppStore.getState().setActiveTab('sketcher');
            }}
            title="Open this model in the Sketcher tab to edit it; send it back with the Sketcher's Push 3D Calc button"
            className="ws-btn ws-btn-sm"
          >
            <PenLine size={13} aria-hidden="true" />
            <span>Edit in Sketcher</span>
          </button>
          <button
            type="button"
            data-testid="3d-simplified-import-uxml"
            onClick={() => uxmlInputRef.current?.click()}
            title="Import geometry from a UXML file (GLB-PCF-2.5-Editor: Export UXML)"
            className="ws-btn ws-btn-sm"
          >
            <FileInput size={13} aria-hidden="true" />
            <span>Import UXML</span>
          </button>
          <input
            ref={uxmlInputRef}
            type="file"
            accept=".uxml,.xml,application/xml,text/xml"
            data-testid="3d-simplified-import-uxml-input"
            onChange={importUxml}
            className="hidden"
          />
          <input
            ref={projectInputRef}
            type="file"
            accept=".json,application/json"
            data-testid="3d-simplified-open-project-input"
            onChange={openProject}
            className="hidden"
          />

          <button
            type="button"
            data-testid="3d-simplified-params-toggle"
            onClick={() => setParamsOpen((prev) => !prev)}
            title="Edit process, material, and corrosion parameters"
            className={`ws-btn ws-btn-sm ${paramsOpen ? 'ws-btn-primary' : ''}`}
          >
            <SlidersHorizontal size={13} aria-hidden="true" />
            <span>Params</span>
          </button>

          <button
            type="button"
            onClick={()=>inspectorClosed?showInspector():setDockCollapsed(true)}
            title={inspectorClosed ? 'Expand Inspector Dock' : 'Collapse Inspector Dock'}
            className="ws-btn ws-btn-sm"
          >
            {inspectorClosed ? <PanelRightOpen size={14} /> : <PanelRightClose size={14} />}
            <span className="hidden lg:inline">{inspectorClosed ? 'Show Dock' : 'Hide Dock'}</span>
          </button>
        </div>
      </div>

      {/* Mock test models: one click loads a [SIMULATED] model, for testing. */}
      <div
        data-testid="3d-simplified-mock-bar"
        className="flex flex-wrap items-center gap-1.5 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs"
      >
        <FlaskConical size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
        <span className="font-semibold text-amber-300">Mock test models</span>
        <span className="text-amber-200/70">[SIMULATED]</span>
        {MOCK_MODELS.map((mock) => (
          <button
            key={mock.id}
            type="button"
            data-testid={`3d-simplified-mock-${mock.id}`}
            title={mock.note}
            onClick={() => loadMockModel(useAnalysisStore.getState(), mock.id)}
            className="ws-btn ws-btn-sm border-amber-500/40 text-amber-100"
          >
            <FlaskConical size={12} aria-hidden="true" />
            <span>{mock.label}</span>
          </button>
        ))}
      </div>

      {editWarnings.length>0&&<div role="status" className="flex items-center gap-2 px-3 py-1 text-xs text-amber-300 bg-amber-950/20"><span className="flex-1">Last property edit: {editWarnings.join(' ')}</span><button type="button" className="ws-btn ws-btn-sm" onClick={()=>useAnalysisStore.setState({propertyEditWarnings:[]})}>Dismiss</button></div>}
      {projectMessage && (
        <div
          data-testid="3d-simplified-project-message"
          role="status"
          className={`flex items-start gap-2 px-3 py-1.5 text-xs border-b ${projectMessage.error ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-sky-500/30 bg-sky-500/10 text-sky-100'}`}
        >
          <span className="flex-1">{projectMessage.text}</span>
          <button type="button" className="ws-btn ws-btn-sm ws-btn-ghost p-0.5" title="Dismiss" onClick={() => setProjectMessage(null)}>
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* True CAD Split Workspace: Viewport (Left/Center) + Docked Inspector (Right) */}
      <div ref={workspaceRef} className="flex-1 min-h-0 flex flex-row overflow-hidden relative">
        <ModelBrowser onResultNavigate={navigateResult} dock={{collapsed:layout.leftCollapsed,width:layout.left,setCollapsed:closed=>{setBrowserClosed(closed);if(!closed)setDockPriority('left');},setWidth:v=>{setDockPriority('left');setBrowserWidth(typeof v==='function'?v(layout.left):v);}}} findings={findings} supportLoads={browserSupportLoads} onNavigate={section=>scrollToSection(({supports:supportRef,stress:stressRef,properties:propertiesRef,summary:summaryRef})[section])}/>
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <AnalysisCanvas />
          <ResultsDrawer nav={resultNav} open={resultsOpen} setOpen={setResultsOpen} height={resultHeight} setHeight={setResultHeight}/>
          <StatusBar />
        </div>

        {!inspectorClosed && (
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
          style={{ width: layout.right }}
          className="shrink-0 flex flex-col min-h-0 bg-[#0f172a] border-l border-slate-700/90 overflow-hidden"
        >
          {inspectorClosed ? (
            <div className="flex flex-col items-center py-3 gap-3">
              <button
                type="button"
                onClick={showInspector}
                title="Expand 3D Calc Inspector"
                className="ws-btn ws-btn-sm ws-btn-ghost p-1.5"
              >
                <PanelRightOpen size={15} />
              </button>
            </div>
          ) : (
            <>
              {/* Sticky Dock Jump Bar */}
              <div className="flex flex-wrap items-center justify-between gap-0.5 px-2 py-1.5 bg-[#0b1120] border-b border-slate-800 shrink-0">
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
                {propertiesSection}
                <ModelCheckCard findings={findings} />
                <MeasurementPanel />
                <ComparePanel />
                <LumpedRouteResultPanel />
                <ModelContractPanel
                  onJumpToProperties={() => scrollToSection(propertiesRef)}
                  sectionRefs={{ summaryRef, supportRef, reportRef }}
                  propertiesSection={null}
                  stressSection={stressSection}
                  specialistInDrawer
                />

                <div ref={consoleRef}>
                  <DebugConsole />
                </div>
              </div>
            </>
          )}
        </aside>

        {/* Solver Parameters Slide-Over Drawer */}
        {paramsOpen && (
          <div
            role="dialog"
            aria-label="3D Solver Process and Material Parameters"
            className="absolute top-3 right-3 z-30 w-96 max-w-[calc(100%-24px)] max-h-[calc(100%-24px)] ws-card flex flex-col shadow-2xl"
            style={{ boxShadow: 'var(--ws-shadow-popover)' }}
          >
            <div className="ws-card-header">
              <span className="flex items-center gap-1.5">
                <SlidersHorizontal size={13} className="text-sky-400" />
                <span>3D Solver Parameters</span>
              </span>
              <button
                type="button"
                onClick={() => setParamsOpen(false)}
                aria-label="Close parameters"
                className="ws-btn ws-btn-sm ws-btn-ghost p-1"
              >
                <X size={13} />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3 custom-scrollbar">
              <ConfigPanel compact />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
