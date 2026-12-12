import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ClipboardList,
  FileInput,
  FolderOpen,
  PanelRightClose,
  PenLine,
  PanelRightOpen,
  Play,
  Save,
  SlidersHorizontal,
  ToggleLeft,
  ToggleRight,
  X,
} from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { EXPANSION_RULES } from '../core/solvers/gc3d/expansionRules.js';
import { CALC_METHODS, isLumpedMethod } from '../core/solvers/gc3d/calcMethods.js';
import { METHOD_GROUPS, methodsOf } from './methods/registry.js';
import { LumpedRouteResultPanel } from './LumpedRouteResultPanel';
import { buildCalc3DProject, parseCalc3DProject } from './project/calc3DProject.js';
import { downloadTextFile } from '../core/pcfx/pcfxFileUtils.js';
import { ResultCaseControl } from './view/Legend.jsx';
import { useResultView } from './view/useResultView.js';
import { ModelCheckCard } from './ModelCheckCard.jsx';
import { useModelChecks } from './professional/useProfessionalView.js';
import { ResultsDrawer } from './professional/ResultsDrawer.jsx';
import { StatusBar } from './professional/StatusBar.jsx';
import { BatchInspector } from './workspace/BatchInspector.jsx';
import { WorkspacePrefs } from './workspace/WorkspacePrefs.jsx';
import { ModelSamples } from './workspace/ModelSamples.jsx';
import { ModelIntakeGuide } from './workspace/ModelIntakeGuide.jsx';
import { FloatingWindow } from './workspace/FloatingWindow.jsx';
import { ModelScreening } from './workspace/ModelScreening.jsx';
import { RigidsPanel } from './workspace/RigidsPanel.jsx';
import { CatalogRigidPicker } from './workspace/CatalogRigidPicker.jsx';
import { useScreeningModel } from './model/useScreeningModel.js';
import { ConfigPanel } from './ConfigPanel';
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
import { DebugConsole } from './DebugConsole';
import { ModelContractPanel } from './ModelContractPanel';
import SupportLoadToolbar from './SupportLoadToolbar.jsx';
import { analysisToSketcher } from './project/analysisToSketcher.js';
import { sketcherToCanonicalGeometry } from '../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { useAppStore } from '../store/appStore.js';
import { useSketchStore } from '../sketcher/SketcherStore';
import { statusWords } from './run/statusWords.js';
import { BEAM_ELEMENT_FEA_LABEL, usesBeamElementFEA } from './model/solverWorkflow.js';
import { equipmentNodeId } from './model/equipmentConfig.js';
import { supportKind } from './model/supportPresets.js';

const MIN_DOCK_WIDTH = 340;
const MAX_DOCK_WIDTH = 560;

export const AnalysisTab = () => {
  const {
    segments,
    overallResult,
    includeSIF,
    setIncludeSIF,
    expansionRule,
    setExpansionRule,
    calcMethod,
    setCalcMethod,
    colorMode,
    setColorMode,
    runAnalysis,
    selectedSegmentIds,
    selectedNodeId,
    useBeamElementFEA,
    convertLegacyGeometry,
    compatibility,
    resultWorkspaceRequest,
  } = useAnalysisStore();
  const legacyPreview = compatibility?.mode === 'preview';
  const beamElementFEA = useAnalysisStore(usesBeamElementFEA);
  const includeFriction = useAnalysisStore(state => state.loadCases?.includeFriction !== false);
  const setLoadCases = useAnalysisStore(state => state.setLoadCases);

  const browserSupportLoads=useAnalysisStore(s=>s.viewSupportLoads);
  const resultView=useResultView();
  const findings=useModelChecks();
  const contract = useScreeningModel();
  const errorCount=findings.filter(f=>f.level==='error').length;
  const [prefs]=useState(()=>loadPrefs(()=>window.localStorage));
  const [dockCollapsed, setDockCollapsed] = useState(prefs.rightClosed??false);
  const [resultNav,setResultNav]=useState(null),[resultHeight,setResultHeight]=useState(prefs.resultHeight??240),[resultsOpen,setResultsOpen]=useState(prefs.resultsOpen??false);
  useEffect(()=>{const fields=['labels','labelBudget','showPipeLabels','showSupportTags'];useViewOptions.setState(Object.fromEntries(fields.filter(k=>prefs[k]!==undefined).map(k=>[k,prefs[k]])));},[prefs]);
  const navigateResult = (tab, caseId, category, detail, connectionId) => {
    if (caseId) useViewOptions.getState().setResultCase(caseId);
    setResultNav(previous => ({ tab, category, detail, connectionId, seq: (previous?.seq ?? 0) + 1 }));
    setResultsOpen(true);
  };
  useEffect(() => {
    if (!resultWorkspaceRequest) return;
    setResultNav((previous) => ({ tab: resultWorkspaceRequest, seq: (previous?.seq ?? 0) + 1 }));
    setResultsOpen(true);
    useAnalysisStore.setState({ resultWorkspaceRequest: null });
  }, [resultWorkspaceRequest]);
  const [floating, setFloating] = useState(null);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [rigidsOpen, setRigidsOpen] = useState(false);
  const [catalogHit, setCatalogHit] = useState(null);
  const [loadCasesRequest, setLoadCasesRequest] = useState(0);
  const floatingTrigger = useRef(null);
  const paramsOpen = floating === 'params';
  const screeningOpen = floating === 'screening';
  const resultsFloating = floating === 'results';
  const closeFloating = useCallback(() => {
    setFloating(null);
    const trigger = floatingTrigger.current;
    requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
  }, []);
  const openFloating = (event, panel, loadCases = false) => {
    floatingTrigger.current = event.currentTarget;
    setFloating(panel);
    if (loadCases) setLoadCasesRequest(request => request + 1);
  };
  const [projectMessage, setProjectMessage] = useState(null);
  const openOriginalCalculation = async () => {
    try {
      const { importPipeSolverProjectSnapshot } = await import('../calc-extended/project/pipeSolverProjectPersistence.js');
      const result = importPipeSolverProjectSnapshot(compatibility.project);
      if (!result.ok) throw new Error(result.error);
      useAppStore.getState().setActiveTab('simpAnalysis');
    } catch (error) {
      setProjectMessage({ error: true, text: error.message });
    }
  };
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

  const propertiesRef = useRef(null);
  const rigidsRef = useRef(null);
  const reportRef = useRef(null);
  const consoleRef = useRef(null);

  const scrollToSection = (ref) => {
    if (inspectorClosed) showInspector();
    requestAnimationFrame(() => {
      ref?.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  const locateHanger = (nodeId) => {
    useAnalysisStore.getState().setSelectedNode(nodeId);
    scrollToSection(propertiesRef);
  };
  const showRigids = () => {
    setRigidsOpen(true);
    scrollToSection(rigidsRef);
  };
  const openEquipment = (connectionId, nodeId) => {
    useAnalysisStore.getState().setSelectedNode(nodeId);
    navigateResult('equipment', null, null, null, connectionId);
  };
  const locateLoad = (nodeId, caseId) => {
    const state = useAnalysisStore.getState();
    const node = state.nodes[nodeId];
    if (!node) return;
    state.setSelectedNode(nodeId);
    const pump = state.equipmentConfig.connections.find(connection => connection.kind === 'pump' && equipmentNodeId(connection, state.segments) === nodeId);
    if (pump && caseId) navigateResult('equipment', caseId, null, null, pump.id);
    else navigateResult('supports', caseId, null, supportKind(node.supportType || node.type) === 'spring' ? 'hangers' : null);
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
    if (!floating) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog:modal')) {
        closeFloating();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeFloating, floating]);

  const hasGeometry = segments.length > 0;
  const headerBadgeStatus = overallResult || (hasGeometry ? 'READY' : 'NOT_RUN');
  const headerWords = overallResult ? statusWords(overallResult) : null; // S3 passes the missing items

  const propertiesSection = (
    <div ref={propertiesRef}>
      {selectedSegmentIds.size>1?<BatchInspector/>:<ComponentPanel />}
    </div>
  );

  return (
    <div
      data-testid="3d-simplified-analysis-tab"
      className="flex flex-1 min-h-0 flex-col overflow-hidden bg-[#020617] text-slate-100 relative"
    >
      <div className="ws-toolbar flex overflow-x-auto whitespace-nowrap px-3 py-1.5"
        data-testid="3d-simplified-analysis-toolbar" role="group" aria-label="3D Calc analysis">
        <div
          data-testid="3d-simplified-analysis-header"
          className="flex items-center gap-1.5 shrink-0"
        >
          <Activity size={15} className="text-sky-400 shrink-0" aria-hidden="true" />
          <h2 aria-label="3D Simplified Calculation" className="m-0 text-sm font-bold text-slate-100">
            3D Calc
          </h2>
          {/* No pass / qualified label here (owner 2026-12-11); the status stays for tests and the report. */}
          <span hidden data-testid="3d-simplified-header-status" title={headerWords?.title || undefined}>{headerWords?.label || headerBadgeStatus}</span>
        </div>

        <button
          type="button"
          data-testid="3d-simplified-run"
          onClick={runAnalysis}
          disabled={!hasGeometry || legacyPreview}
          className="ws-btn ws-btn-sm ws-btn-primary"
          title={legacyPreview ? 'Use the geometry in a 3D Calc model to run Beam-element FEA' : hasGeometry ? 'Calculate the active 3D piping model' : 'Load piping geometry first'}
        >
          <Play size={12} aria-hidden="true" />
          <span>Run</span>{errorCount>0&&<span className="bg-red-800 text-white rounded px-1" data-testid="3d-simplified-run-errors" title="Model errors; Run is still available">{errorCount}</span>}
        </button>

        <button type="button" data-testid="3d-simplified-friction-toggle" aria-label="Include friction" aria-pressed={includeFriction}
          title="Recalculate with the saved friction coefficients or with friction set to zero"
          className={`ws-btn ws-btn-sm ${includeFriction ? '' : 'text-amber-300'}`} disabled={legacyPreview}
          onClick={() => setLoadCases({ includeFriction: !includeFriction })}>
          {includeFriction ? <ToggleRight size={14} aria-hidden="true" /> : <ToggleLeft size={14} aria-hidden="true" />}
          <span>Friction {includeFriction ? 'on' : 'off'}</span>
        </button>

        <button type="button" className={`ws-btn ws-btn-sm ${beamElementFEA && !legacyPreview ? 'ws-btn-primary' : ''}`}
          data-testid="3d-simplified-beam-element-fea" aria-pressed={beamElementFEA && !legacyPreview}
          disabled={legacyPreview} onClick={useBeamElementFEA}
          title="Use the same PCD load-case solve for stress, reactions, movement, nozzle, flange and equipment loads">
          {BEAM_ELEMENT_FEA_LABEL}
        </button>
        {!beamElementFEA && hasGeometry && !legacyPreview && (
          <span className="shrink-0 text-[11px] text-amber-300" data-testid="3d-simplified-mixed-basis"
            title="Result bases are selected independently. Choose Beam-element FEA (PCD) to share one solve.">Custom methods</span>
        )}

        <label className="flex items-center gap-1.5 text-xs text-slate-200">
          <span className="text-slate-400">Color</span>
          <select
            data-testid="3d-simplified-color-mode"
            value={colorMode}
            onChange={(e) => setColorMode(e.target.value)}
            className="ws-select py-1 px-2 text-xs"
          >
            <option value="type">Component Type</option>
            <option value="stress">Stress Heatmap</option>
            {(resultView.current||colorMode==='disp')&&<option value="disp">Movement</option>}
          </select>
        </label>
        <ResultCaseControl />

        <label className="flex items-center gap-1.5 text-xs text-slate-200" title={CALC_METHODS.find((m) => m.id === calcMethod)?.note}>
          <span className="text-slate-400">Stress method</span>
          <select
            data-testid="3d-simplified-calc-method"
            value={calcMethod}
            onChange={(e) => setCalcMethod(e.target.value)}
            className="ws-select w-[228px] py-1 px-2 text-xs"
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
      </div>

      <div className="ws-toolbar shrink-0 gap-1.5 px-3 py-1.5"
        data-testid="3d-simplified-project-toolbar" role="group" aria-label="3D Calc project and settings">
        <ModelSamples />
        <ModelIntakeGuide />
        <ElementInput />
        <PcfExportButton />
        <div className="flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto whitespace-nowrap">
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
            onClick={event => paramsOpen ? closeFloating() : openFloating(event, 'params')}
            aria-expanded={paramsOpen}
            aria-controls={paramsOpen ? 'calc3d-parameters' : undefined}
            title="Edit process, material, and corrosion parameters"
            className={`ws-btn ws-btn-sm ${paramsOpen ? 'ws-btn-primary' : ''}`}
          >
            <SlidersHorizontal size={13} aria-hidden="true" />
            <span>Params</span>
          </button>
          <button type="button" className={'ws-btn ws-btn-sm' + (screeningOpen ? ' ws-btn-primary' : '')}
            aria-expanded={screeningOpen} aria-controls={screeningOpen ? 'calc3d-screening' : undefined}
            onClick={event => screeningOpen ? closeFloating() : openFloating(event, 'screening')}>
            <ClipboardList size={13} aria-hidden="true" />
            <span>Model and Inputs</span>
          </button>
          <button type="button" className="ws-btn ws-btn-sm" onClick={event => openFloating(event, 'params', true)}>Load cases</button>
          <label className="flex shrink-0 items-center gap-1 text-xs text-slate-200 cursor-pointer select-none">
            <input
              data-testid="3d-simplified-include-sif"
              type="checkbox"
              checked={includeSIF}
              onChange={(e) => setIncludeSIF(e.target.checked)}
              className="accent-blue-500 cursor-pointer"
            />
            <span>Include SIF &amp; k</span>
          </label>
          {!isLumpedMethod(calcMethod) && (
            <label className="flex items-center gap-1 text-xs text-slate-200" title={EXPANSION_RULES.find((r) => r.id === expansionRule)?.note}>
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
          <WorkspacePrefs snapshot={{leftWidth:browserWidth,rightWidth:dockWidth,leftClosed:browserClosed,rightClosed:dockCollapsed,priority:dockPriority,resultHeight,resultsOpen}}/>
          <button
            type="button"
            onClick={()=>inspectorClosed?showInspector():setDockCollapsed(true)}
            title={inspectorClosed ? 'Expand Inspector Dock' : 'Collapse Inspector Dock'}
            className="ws-btn ws-btn-sm"
          >
            {inspectorClosed ? <PanelRightOpen size={14} /> : <PanelRightClose size={14} />}
            <span className="sr-only 2xl:not-sr-only">{inspectorClosed ? 'Show Dock' : 'Hide Dock'}</span>
          </button>
        </div>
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
      {compatibility && <section data-testid="3d-simplified-legacy-compatibility" className="flex flex-wrap items-center gap-2 border-b border-slate-700 px-3 py-2 text-xs">
        <span className="font-semibold">{legacyPreview ? 'Legacy Pipe Solver geometry preview' : 'Converted Pipe Solver geometry'}</span>
        <span className="text-slate-300">{legacyPreview ? 'The original case and equipment settings are available in the legacy calculation.' : 'This 3D Calc model uses Beam-element FEA. The original project is available separately.'}</span>
        {legacyPreview && <button type="button" className="ws-btn ws-btn-sm ws-btn-primary" onClick={convertLegacyGeometry}>Use geometry in 3D Calc</button>}
        <button type="button" className="ws-btn ws-btn-sm" onClick={openOriginalCalculation}>Open legacy calculation</button>
        <button type="button" className="ws-btn ws-btn-sm" onClick={() => downloadTextFile('original-pipe-solver-project.json', `${JSON.stringify(compatibility.project, null, 2)}\n`, 'application/json')}>Export original project</button>
      </section>}
      <div ref={workspaceRef} inert={legacyPreview} className="flex-1 min-h-0 flex flex-row overflow-hidden relative">
        <ModelBrowser onResultNavigate={navigateResult} onEquipment={openEquipment} dock={{collapsed:layout.leftCollapsed,width:layout.left,setCollapsed:closed=>{setBrowserClosed(closed);if(!closed)setDockPriority('left');},setWidth:v=>{setDockPriority('left');setBrowserWidth(typeof v==='function'?v(layout.left):v);}}} findings={findings} supportLoads={browserSupportLoads} onNavigate={() => scrollToSection(propertiesRef)}/>
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <AnalysisCanvas onProperties={() => scrollToSection(propertiesRef)} onEquipment={openEquipment} onLoadResult={locateLoad} onRigids={showRigids}
            onCatalogRigid={hit => {
              floatingTrigger.current = workspaceRef.current?.querySelector('[data-testid="3d-simplified-viewport"]');
              setCatalogHit(hit);
              setFloating('catalog-rigid');
            }} />
          <ResultsDrawer nav={resultNav} open={resultsOpen} setOpen={setResultsOpen} height={resultHeight} setHeight={setResultHeight}
            model={contract.model} onHangerLocate={locateHanger} workspace={workspaceRef} floating={resultsFloating}
            onDock={closeFloating} onPopOut={event => {
              setResultsOpen(true);
              openFloating(event, 'results');
            }} />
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
                  ['Summary', event => openFloating(event, 'screening')],
                  ['Rigids', () => rigidsOpen ? setRigidsOpen(false) : showRigids()],
                  ['Properties', () => scrollToSection(propertiesRef)],
                  ['Export', () => scrollToSection(reportRef)],
                  ['Console', () => { setConsoleOpen(true); scrollToSection(consoleRef); }],
                ].map(([label, activate]) => {
                  const active = label === 'Rigids' ? rigidsOpen
                    : label === 'Properties' && (selectedSegmentIds.size > 0 || Boolean(selectedNodeId));
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={activate}
                      aria-expanded={label === 'Rigids' ? rigidsOpen : undefined}
                      aria-controls={label === 'Rigids' && rigidsOpen ? 'calc3d-rigids' : undefined}
                      className={`px-1.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        active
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
                {rigidsOpen && <div ref={rigidsRef}><RigidsPanel /></div>}
                {propertiesSection}
                <ModelCheckCard findings={findings} />
                <MeasurementPanel />
                <ComparePanel />
                <LumpedRouteResultPanel />
                <ModelContractPanel contract={contract} reportRef={reportRef} />

                <div ref={consoleRef}>
                  <DebugConsole open={consoleOpen} setOpen={setConsoleOpen} />
                </div>
              </div>
            </>
          )}
        </aside>

        <FloatingWindow workspace={workspaceRef} open={paramsOpen} onClose={closeFloating}
          id="calc3d-parameters" title="3D Solver Parameters" label="3D Solver Process and Material Parameters"
          closeLabel="Close parameters" icon={<SlidersHorizontal size={13} className="text-sky-400" aria-hidden="true" />}
          scrollRequest={loadCasesRequest} scrollSelector='[data-testid="3d-simplified-load-cases"]'>
          <ConfigPanel compact />
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={floating === 'catalog-rigid'} onClose={closeFloating}
          id="calc3d-catalog-rigid" title="Add rigid component" closeLabel="Close rigid catalog" width={470} height={355}>
          {catalogHit && <CatalogRigidPicker hit={catalogHit} onPlaced={() => { closeFloating(); showRigids(); }} />}
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={screeningOpen} onClose={closeFloating}
          id="calc3d-screening" title="Model and Inputs" closeLabel="Close Model and Inputs" width={500} height={420}
          icon={<ClipboardList size={14} className="text-sky-400" aria-hidden="true" />}>
          <ModelScreening summary={contract.summary} propertySummary={contract.propertySummary} onJumpToProperties={() => {
            closeFloating();
            scrollToSection(propertiesRef);
          }} />
        </FloatingWindow>
      </div>
    </div>
  );
};
