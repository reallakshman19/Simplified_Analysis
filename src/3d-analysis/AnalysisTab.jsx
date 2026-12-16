import {Bm3ProjectionParams} from './Bm3ProjectionParams.jsx';
import {acceptBm3Reprojection} from './model/bm3ReviewedProjection.js';
import { Bm3BendParams, Bm3SourceCasePanel } from './Bm3SourceCasePanel.jsx';
import {reviewFrameMismatch} from './store/analysisInputSnapshot.js';
import {accdbProjectionOrientation,isAccdbFile,localAccdbAvailable,readEngineeringSourceFile,readReviewedAccdbCase} from '../core/geometry/adapters/readEngineeringSourceFile.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FlaskConical,
  FileInput,
  FileChartColumn,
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
import { TEMPERATURE_BASES } from './model/lineTemperatures.js';
import { CALC_METHODS, isLumpedMethod, isCodeStressMethod } from '../core/solvers/gc3d/calcMethods.js';
import { METHOD_GROUPS, methodsOf } from './methods/registry.js';
import CodeStressCard from './CodeStressCard.jsx';
import { ModelBrowser } from './ModelBrowser.jsx';
import ResultsPanel from './ResultsPanel.jsx';
import RunFeedback from './RunFeedback.jsx';
import ErrorCheckPanel from './ErrorCheckPanel.jsx';
import FloatingWindow from './FloatingWindow.jsx';
import { buildErrorCheck } from './model/errorCheck.js';
import { MOCK_MODELS, loadMockModel } from './mockModels.js';
import { makeNativeSketch } from '../sketcher/adapters/nativeSketchFile.js';
import { buildCalc3DProject, parseCalc3DProject } from './project/calc3DProject.js';
import { downloadTextFile } from '../core/pcfx/pcfxFileUtils.js';
import { AnalysisCanvas } from './AnalysisCanvas';
import { ComponentPanel } from './ComponentPanel';
import { ConfigPanel } from './ConfigPanel';
import { DebugConsole } from './DebugConsole';
import { DebugTable } from './DebugTable';
import { ModelContractPanel } from './ModelContractPanel';
import GeometryTable from './GeometryTable.jsx';
import SupportLoadToolbar from './SupportLoadToolbar.jsx';
import { analysisToSketcher } from './project/analysisToSketcher.js';
import { sketcherToCanonicalGeometry } from '../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { useAppStore } from '../store/appStore.js';
import { useSketchStore } from '../sketcher/SketcherStore';
import { statusWords } from './run/statusWords.js';

const MIN_DOCK_WIDTH = 340;
const MAX_DOCK_WIDTH = 560;

function CurrentErrorCheck({ sketchRevision, onLocate, onReturnToSketcher }) {
  const input = useAnalysisStore(useShallow(state => ({
    nodes: state.nodes, segments: state.segments, fittingData: state.fittingData, params: state.params,
    verticalAxis: state.verticalAxis, calcMethod: state.calcMethod, supportLoadMethod: state.supportLoadMethod,
    codeBasis: state.codeBasis, frictionFactor: state.frictionFactor, ignoreShortDrops: state.ignoreShortDrops, weightDefaults: state.weightDefaults,
    importDiagnostics: state.importDiagnostics, sketcherInput: state.sketcherInput,
    runActivity: state.runActivity, analysisRevision: state.analysisRevision, overallResult: state.overallResult,
    solverDiagnostics: state.solverDiagnostics, supportLoads: state.supportLoads,
    codeStress: state.codeStress, flangeChecks: state.flangeChecks,
  })));
  const report = useMemo(() => buildErrorCheck({ ...input, sketchRevision }), [input, sketchRevision]);
  return <ErrorCheckPanel report={report} onLocate={onLocate} onReturnToSketcher={onReturnToSketcher} />;
}

export const AnalysisTab = () => {
  const {
    importPreview,
    segments,
    nodeResults,
    overallResult,
    includeSIF,
    setIncludeSIF,
    expansionRule,
    setExpansionRule,
    temperatureBasis,
    setTemperatureBasis,
    calcMethod,
    setCalcMethod,
    colorMode,
    setColorMode,
    dataGridCollapsed,
    toggleDataGrid,
    runAnalysis,
    runActivity,
    selectedSegmentIds,
    selectedNodeId,
  } = useAnalysisStore(useShallow(state => ({
    importPreview: state.importPreview,
    segments: state.segments,
    nodeResults: state.nodeResults,
    overallResult: state.overallResult,
    includeSIF: state.includeSIF,
    setIncludeSIF: state.setIncludeSIF,
    expansionRule: state.expansionRule,
    setExpansionRule: state.setExpansionRule,
    temperatureBasis: state.temperatureBasis,
    setTemperatureBasis: state.setTemperatureBasis,
    calcMethod: state.calcMethod,
    setCalcMethod: state.setCalcMethod,
    colorMode: state.colorMode,
    setColorMode: state.setColorMode,
    dataGridCollapsed: state.dataGridCollapsed,
    toggleDataGrid: state.toggleDataGrid,
    runAnalysis: state.runAnalysis,
    runActivity: state.runActivity,
    selectedSegmentIds: state.selectedSegmentIds,
    selectedNodeId: state.selectedNodeId,
  })));

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [paramsOpen, setParamsOpen] = useState(false);
  const [openReviewedKey, setOpenReviewedKey] = useState(null);
  const [errorCheckOpen, setErrorCheckOpen] = useState(false);
  const [foreground, setForeground] = useState('params');
  const workspace = useRef(null);
  const paramsBounds = useRef(null);
  const errorCheckBounds = useRef(null);
  const [projectMessage, setProjectMessage] = useState(null);
  const [bm3Upload, setBm3Upload]=useState(null);
  const liveImportSnapshot=useAnalysisStore(s=>s.sourceImportSnapshot);
  const liveImportNodes=useAnalysisStore(s=>s.nodes);
  const liveImportSegments=useAnalysisStore(s=>s.segments);
  const [savedBm3Profile,setSavedBm3Profile]=useState(null);
  const [bm3ElbowConfig,setBm3ElbowConfig]=useState(null);
  const [bm3CaseReceipt,setBm3CaseReceipt]=useState(null);
  const liveImportVertical=useAnalysisStore(s=>s.verticalAxis);
  const [bm3Variant,setBm3Variant]=useState(null);
  const [reprojectionBusy,setReprojectionBusy]=useState(false);
  const [reprojectionError,setReprojectionError]=useState(null);
  const reprojectionTicket=useRef(0);
  const bm3SourceJob=liveImportVertical==='Z'&&bm3Upload&&bm3Upload.snapshot===liveImportSnapshot&&liveImportSnapshot?.nodes===liveImportNodes
    &&liveImportSnapshot?.segments===liveImportSegments?bm3Upload.job:null;
  const bm3Job=bm3SourceJob&&bm3Variant?.token===bm3SourceJob.importToken?bm3Variant.job??bm3SourceJob:bm3SourceJob;
  const storedProjection=savedBm3Profile?.digest===bm3SourceJob?.expectedDigest&&
    savedBm3Profile?.projection?.profileSha256===bm3SourceJob?.project.jobProfileSha256&&
    savedBm3Profile?.projection?.reportSha256===bm3SourceJob?.project.sustainedReplay?.reportSha256?savedBm3Profile?.projection:null;
  const [resultsJump, setResultsJump] = useState(null);
  const reviewedKey=bm3Job?.project.sustainedReplay?bm3Job.expectedDigest+':'+bm3Job.importToken:null;
  const reviewedOpen=reviewedKey!==null&&openReviewedKey===reviewedKey;
  const reviewedResultsTrigger=useRef(null);
  const openReviewedResults=()=>{
    setOpenReviewedKey(reviewedKey);
    requestAnimationFrame(()=>document.getElementById('sa-reviewed-results-heading')?.focus());
  };
  // S9b: a 3D Solver project opened from Pipe Solver lands here with its notes.
  const openNotice = useAnalysisStore((s) => s.openNotice);
  useEffect(() => {
    if (!openNotice) return;
    setProjectMessage({ error: false, text: openNotice });
    useAnalysisStore.setState({ openNotice: null });
  }, [openNotice]);
  const projectInputRef = useRef(null);
  const archivedSourceSketch=useAnalysisStore(s=>s.archivedSourceSketch);
  const sourceImportedHere=useAnalysisStore(s=>Boolean(s.sourceImportSnapshot));
  const openArchivedSource=(showMapper=false)=>{
    const archive=useAnalysisStore.getState().archivedSourceSketch;
    if(!archive)return;
    const sketch=useSketchStore.getState();
    if(Object.keys(sketch.nodes).length&&!window.confirm('Replace the current Sketcher document with the saved source sketch? Changes made only in 3D Calc are not transferred.'))return;
    if(!sketch.applyNativeDocument(structuredClone(archive.document)))return;
    if(showMapper)useAppStore.setState({supportMapperRequested:true});
    useAppStore.getState().setActiveTab('sketcher');
  };
  const saveProject = () => {
    const state = useAnalysisStore.getState();
    if (!state.segments.length) { setProjectMessage({ error: true, text: 'Nothing to save: the model is empty.' }); return; }
    const bm3ReviewProfile=bm3Job?{digest:bm3Job.expectedDigest,mechanics:reviewOverrides,
      elbows:bm3ElbowConfig?.digest===bm3Job.expectedDigest?bm3ElbowConfig:null,
      projection:bm3Job.project.projectionOverride?{request:bm3Job.project.projectionOverride,
        reportSha256:bm3Job.project.sustainedReplay.reportSha256,profileSha256:bm3Job.project.jobProfileSha256}:
        bm3Variant?.token===bm3Job.importToken?null:storedProjection}:savedBm3Profile;
    downloadTextFile('3d-calc-project.json', `${JSON.stringify(buildCalc3DProject({...state,bm3ReviewProfile,projectFrame:useAppStore.getState().projectFrame}), null, 2)}
`, 'application/json');
    const scope=state.archivedSourceSketch?.scope;
    setProjectMessage({error:false,text:'Saved 3d-calc-project.json.'+(scope
      ? scope==='CONNECTED_SELECTION'
        ? ' Contains the selected calculation and the complete editable source sketch as separate data.'
        : ' Includes a separate editable source sketch; Calc-only changes stay in the calculation model.'
      : '')});
  };
  const editInSketcher = (showMapper=false) => {
              const sketch = useSketchStore.getState();
              if(showMapper&&!useAnalysisStore.getState().sketcherInput&&useAnalysisStore.getState().archivedSourceSketch){openArchivedSource(true);return;}
              if(useAnalysisStore.getState().sketcherInput){if(showMapper)useAppStore.setState({supportMapperRequested:true});useAppStore.getState().setActiveTab('sketcher');return;}
              if (Object.keys(sketch.nodes).length > 0
                && !window.confirm('The Sketcher already has geometry. Replace it with the 3D Calc model?')) return;
              const {nodes:n,segments:s,sourceImportSnapshot}=useAnalysisStore.getState();
              if(sourceImportSnapshot){
                if(n===sourceImportSnapshot.nodes&&s===sourceImportSnapshot.segments){
                  sketch.applySourceImport(sourceImportSnapshot.source);
                  if(showMapper)useAppStore.setState({supportMapperRequested:true});useAppStore.getState().setActiveTab('sketcher');
                  return;
                }
                if(!window.confirm('3D Calc has local model edits. Transfer an analysis copy without editable source links? The original source stays unchanged.'))return;
              }
              const graph = analysisToSketcher(n, s);
              sketch.importFromCanonicalGeometry(sketcherToCanonicalGeometry(graph.nodes, graph.segments, { source: '3d-calc' }));
              sketch.triggerAutoCenter?.();
              if(showMapper)useAppStore.setState({supportMapperRequested:true});useAppStore.getState().setActiveTab('sketcher');
  };

  const uxmlInputRef = useRef(null);
  const localAccdb = localAccdbAvailable();
  const [reviewedInputs,setReviewedInputs]=useState({});
  const [reviewedBusy,setReviewedBusy]=useState(false);
  const [reviewedError,setReviewedError]=useState('');
  const [reviewOverrides,setReviewOverrides]=useState(null);
  const loadTicket = useRef(0);
  useEffect(() => () => { loadTicket.current++; }, []);
  const loadSource = async (file, format, payload, initial, token, orientation, conversion) => {
    const [{ prepareSourceImport }, { buildSketchAnalysisInput }, { formatStagedSupportCounts }, {withSupportProfile}] = await Promise.all([
      import('../core/geometry/adapters/prepareSourceImport.js'),
      import('../sketcher/adapters/sketchAnalysisInput.js'),
      import('../sketcher/adapters/stagedSupportRecognition.js'),
      import('../sketcher/commands/supportMapper.js'),
    ]);
    if(token!==loadTicket.current)return;
    const current=useAnalysisStore.getState();
    if(current.nodes!==initial.nodes||current.segments!==initial.segments||current.verticalAxis!==initial.verticalAxis||useAppStore.getState().nextSourceOrientation!==orientation)
      throw Error('The model or orientation changed while reading; no import was applied.');
    const projection=conversion?accdbProjectionOrientation(initial.verticalAxis,orientation):orientation;
    const source=withSupportProfile(prepareSourceImport(format,payload,{verticalAxis:initial.verticalAxis,orientation:projection}),useAppStore.getState().supportRules);
    const input=buildSketchAnalysisInput(source,'FULL_MODEL',{verticalAxis:initial.verticalAxis});
    current.importFromSketcher(input.nodes,input.segments,input.settings);
    const projectFrame=useAppStore.getState().projectFrame;
    const designTemperature=useSketchStore.getState().designTemperature;
    const sourceDocument=makeNativeSketch({...source,designTemperature,sourceModel:{
      ...source.sourceModel,initialSketchDesignTemperature:designTemperature,
    }},projectFrame);
    useAnalysisStore.setState(({nodes,segments})=>({sourceImportSnapshot:{nodes,segments,source},
      archivedSourceSketch:{scope:'FULL_MODEL',document:sourceDocument}}));
    reprojectionTicket.current++;
    setBm3Variant(null);setReprojectionBusy(false);setReprojectionError(null);
    setBm3Upload(conversion?.schema==='bm3-accdb-uxml-audit/v1'&&initial.verticalAxis==='Z'
      ?{snapshot:useAnalysisStore.getState().sourceImportSnapshot,job:{payload,project:conversion.project,expectedDigest:conversion.accdbSha256,importToken:token,sourceFiles:conversion.sourceFiles,reference:conversion.reference,referenceOutputs:conversion.referenceOutputs,uxmlSha256:conversion.uxmlSha256}}:null);
    const matchingProfile=conversion?.schema==='bm3-accdb-uxml-audit/v1'&&savedBm3Profile?.digest===conversion.accdbSha256?savedBm3Profile:null;
    setReviewOverrides(matchingProfile?.mechanics??null);
    if(matchingProfile)setBm3ElbowConfig(matchingProfile.elbows);
    useAppStore.getState().consumeSourceOrientation(orientation);
    const sourceRows=format==='uxml'?source.sourceModel.records.reduce((n,r)=>n+(r.restraintEvidence?.rows.length??0),0):0;
    const details=format==='staged'
      ? formatStagedSupportCounts(source.summary.supportRecognition)+'. Source types are shown in Model Browser; solver restraints are not automatically assigned.'
      : format==='uxml'
        ? source.segments.length+' pieces, '+Object.keys(source.nodes).length+' nodes, '+source.summary.supports+' solver supports, '+sourceRows+' declared source restraint rows.'
        : source.segments.length+' PCF pieces. Source support tags are not solver restraints.';
    setProjectMessage({error:false,text:conversion?'Converted ACCDB to UXML: '+details+' Review source restraint assignments before solving.':'Imported '+file.name+': '+details});
  };
  const reprojectReviewedCase=async(request)=>{
    if(reprojectionBusy||!bm3SourceJob?.project.sustainedReplay||!bm3Upload.files)return;
    const ticket=++reprojectionTicket.current, source=bm3SourceJob, snapshot=bm3Upload.snapshot, sourceImport=loadTicket.current;
    setReprojectionBusy(true);setReprojectionError(null);
    try{
      const converted=await readReviewedAccdbCase(bm3Upload.files,request);
      if(ticket!==reprojectionTicket.current||sourceImport!==loadTicket.current)return;
      const live=useAnalysisStore.getState();
      if(live.sourceImportSnapshot!==snapshot||live.nodes!==snapshot.nodes||live.segments!==snapshot.segments||live.verticalAxis!=='Z')
        throw Error('The imported model changed; recalculation was not applied.');
      const job=acceptBm3Reprojection(source,converted,request);
      setBm3Variant({token:source.importToken,job});setBm3CaseReceipt(null);
    }catch(error){if(ticket===reprojectionTicket.current)setReprojectionError(error.message);}
    finally{if(ticket===reprojectionTicket.current)setReprojectionBusy(false);}
  };
  const restoreReviewedProjection=()=>{
    reprojectionTicket.current++;
    setBm3Variant({token:bm3SourceJob.importToken,job:null});setBm3CaseReceipt(null);setReprojectionError(null);
  };
  const importReviewedCase=async()=>{
    if(reviewedBusy)return;
    const token=++loadTicket.current,initial=useAnalysisStore.getState(),orientation=useAppStore.getState().nextSourceOrientation;
    if(initial.verticalAxis!=='Z'){setReviewedError('Set project vertical axis to Z-up before importing a reviewed source case.');return;}
    setReviewedBusy(true);setReviewedError('');
    try{const {format,payload,conversion}=await readReviewedAccdbCase(reviewedInputs);
      await loadSource(reviewedInputs.accdb,format,payload,initial,token,orientation,conversion);
      if(token===loadTicket.current)setBm3Upload(current=>current?.job.importToken===token?{...current,files:reviewedInputs}:current);
    }catch(error){if(token===loadTicket.current)setReviewedError(error.message);}
    finally{setReviewedBusy(false);}
  };
  const importUxml = async (event) => {
    const file=event.target.files?.[0];event.target.value='';
    if(!file)return;
    const token=++loadTicket.current,initial=useAnalysisStore.getState(),orientation=useAppStore.getState().nextSourceOrientation;
    try{
      if(isAccdbFile(file.name))setProjectMessage({error:false,text:'Converting ACCDB to UXML locally...'});
      const {format,payload,conversion}=await readEngineeringSourceFile(file);
      await loadSource(file,format,payload,initial,token,orientation,conversion);
    }catch(error){
      if(token===loadTicket.current)setProjectMessage({error:true,text:'Could not import '+file.name+': '+error.message});
    }
  };
  const openProject = async (event) => {
    const file=event.target.files?.[0];event.target.value='';
    if(!file)return;
    const token=++loadTicket.current,initial=useAnalysisStore.getState(),orientation=useAppStore.getState().nextSourceOrientation;
    try{
      let raw;
      try { raw=JSON.parse(await file.text()); } catch { throw new Error('The file is not valid JSON.'); }
      if(token!==loadTicket.current)return;
      if(Array.isArray(raw)||raw?.schema==='inputxml-managed-stage/v1'){
        await loadSource(file,'staged',raw,initial,token,orientation);
        return;
      }
      const current=useAnalysisStore.getState();
      if(current.nodes!==initial.nodes||current.segments!==initial.segments)throw Error('The model changed while reading; no import was applied.');
      const project=parseCalc3DProject(raw);
      if(!current.loadCalc3DProject(project))throw Error('The project has no route to load.');
      setSavedBm3Profile(project.bm3ReviewProfile??null);
      setBm3ElbowConfig(null);
      setReviewOverrides(null);
      setBm3Upload(null);
      setBm3CaseReceipt(null);
      setProjectMessage({error:false,text:[`Opened ${file.name}.`,...project.notes,
        ...(project.bm3ReviewProfile?['Reviewed-case settings saved. Reimport the matching original ACCDB to reactivate them.']:[])].join(' ')});
    }catch(error){
      if(token===loadTicket.current)setProjectMessage({error:true,text:`Could not open ${file.name}: ${error.message}`});
    }
  };
  const [dockWidth, setDockWidth] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1400 ? 420 : 380,
  );
  const resizingRef = useRef(false);

  const summaryRef = useRef(null);
  const propertiesRef = useRef(null);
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

  useEffect(() => {
    if (!paramsOpen && !errorCheckOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (errorCheckOpen && (!paramsOpen || foreground === 'error-check')) setErrorCheckOpen(false);
      else setParamsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paramsOpen, errorCheckOpen, foreground]);

  const sketcherInput=useAnalysisStore(s=>s.sketcherInput);
  const upstreamStale=useAnalysisStore(s=>s.sketcherOutOfDate),reviewAxisStale=useAnalysisStore(reviewFrameMismatch);
  const receipt=useAnalysisStore(s=>s.inputReceipt),inputNotice=useAnalysisStore(s=>s.inputInvalidation);
  const currentSketchRevision=useSketchStore(s=>s.modelRevision);
  const hasGeometry = segments.length > 0;
  const openErrorCheck = () => {
    setForeground('error-check');
    setErrorCheckOpen(true);
  };
  const locateFinding = ({ kind, id }) => {
    const state = useAnalysisStore.getState();
    if (kind === 'node' && state.nodes[id]) state.setSelectedNode(id);
    else if (kind === 'segment' && state.segments.some(segment => segment.id === id)) state.toggleSegmentSelection(id, false);
    else return;
    state.setCameraViewMode('selected');
    setErrorCheckOpen(false);
    scrollToSection(propertiesRef);
  };
  const locateBm3Bend = (node) => locateFinding({kind:'node',id:'N:'+node});
  const headerBadgeStatus = overallResult || (hasGeometry ? 'READY' : 'NOT_RUN');
  const headerWords = overallResult ? statusWords(overallResult) : null; // S3 passes the missing items

  const propertiesSection = (
    <div ref={propertiesRef}>
      <ComponentPanel />
    </div>
  );

  const stressSection = (
    <section className="ws-card">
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
            onClick={() => runAnalysis({ manual: true })}
            disabled={!hasGeometry||upstreamStale||reviewAxisStale||runActivity?.status==='running'}
            className="ws-btn ws-btn-sm ws-btn-primary"
            title={upstreamStale?'Re-send from Sketcher before running':reviewAxisStale?'Reviewed restraints do not use the current project up-axis':hasGeometry?'Run 3D guided cantilever & support load screening':'Load piping geometry first'}
          >
            <Play size={12} aria-hidden="true" />
            <span>{runActivity?.status === 'running' ? 'Running…' : 'Run'}</span>
          </button>

          <button type="button" className="ws-btn ws-btn-sm" aria-haspopup="dialog"
            onClick={openErrorCheck} title="Review model inputs and calculation diagnostics">
            <ClipboardCheck size={13} aria-hidden="true" /> Error Check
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

          <SupportLoadToolbar onOpenSupportMapper={()=>editInSketcher(true)} />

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

          {!isLumpedMethod(calcMethod) && (
          <label className="flex items-center gap-1.5 text-xs text-slate-200" title={TEMPERATURE_BASES.find((b) => b.id === (temperatureBasis || 'GLOBAL'))?.note}>
            <span className="text-slate-400">Temperature:</span>
            <select
              data-testid="3d-simplified-temperature-basis"
              value={temperatureBasis || 'GLOBAL'}
              onChange={(e) => setTemperatureBasis(e.target.value)}
              className="ws-select py-1 px-2 text-xs"
              aria-label="Temperature basis"
            >
              {TEMPERATURE_BASES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
          </label>
          )}

          <button
            type="button"
            data-testid="3d-simplified-save-project"
            onClick={saveProject}
            title={archivedSourceSketch?'Save the calculation plus the complete editable source sketch from the last handoff':'Save the 3D Calc model and settings as a project file'}
            className="ws-btn ws-btn-sm"
          >
            <Save size={13} aria-hidden="true" />
            <span>Save</span>
          </button>
          <button
            type="button"
            data-testid="3d-simplified-open-project"
            onClick={() => projectInputRef.current?.click()}
            title="Open a 3D Calc project, staged JSON, or an old Pipe Solver 3D project"
            className="ws-btn ws-btn-sm"
          >
            <FolderOpen size={13} aria-hidden="true" />
            <span>Open</span>
          </button>
          <button
            type="button"
            data-testid="3d-simplified-edit-in-sketcher"
            disabled={!hasGeometry}
            onClick={()=>editInSketcher()}
            title="Open this model in the Sketcher tab to edit it; send it back with the Sketcher's Push 3D Calc button"
            className="ws-btn ws-btn-sm"
          >
            <PenLine size={13} aria-hidden="true" />
            <span>{sketcherInput?'Return to upstream sketch':archivedSourceSketch&&!sourceImportedHere?'Edit Calc copy':'Edit in Sketcher'}</span>
          </button>
          {archivedSourceSketch&&<button type="button" className="ws-btn ws-btn-sm"
            data-testid="3d-simplified-open-source-sketch" onClick={()=>openArchivedSource()}
            title="Open the complete source snapshot from the last handoff; Calc-only edits stay in 3D Calc">
            <FolderOpen size={13} aria-hidden="true" />
            <span>Open saved source sketch</span>
          </button>}
          <button
            type="button"
            data-testid="3d-simplified-import-uxml"
            onClick={() => uxmlInputRef.current?.click()}
            title={localAccdb?'Import PCF, UXML, or a supported ACCDB locally':'Import an engineering PCF or UXML source file'}
            className="ws-btn ws-btn-sm"
          >
            <FileInput size={13} aria-hidden="true" />
            <span>Import PCF / UXML{localAccdb?' / ACCDB':''}</span>
          </button>
          <input
            ref={uxmlInputRef}
            type="file"
            accept={'.pcf,.uxml,.xml,application/xml,text/xml'+(localAccdb?',.accdb':'')}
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
            onClick={() => { setForeground('params'); setParamsOpen(open => !open); }}
            title="Edit process, material, and corrosion parameters"
            className={`ws-btn ws-btn-sm ${paramsOpen ? 'ws-btn-primary' : ''}`}
          >
            <SlidersHorizontal size={13} aria-hidden="true" />
            <span>Params</span>
          </button>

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

      <RunFeedback onReviewDiagnostics={openErrorCheck} />

      {sketcherInput&&<div role="status" className={'px-3 py-1 text-xs '+(upstreamStale?'bg-amber-950 text-amber-200':'text-slate-300')} data-testid="3d-sketcher-revision">{upstreamStale?'Upstream sketch changed; analysis is from an earlier model. Re-send the current system to update.':'Sketch revision '+sketcherInput.revision+' · '+sketcherInput.scope}</div>}
      {(receipt||inputNotice)&&<div role="status" data-testid="3d-calc-input-receipt"
        className={'px-3 py-1 text-xs '+(inputNotice?'bg-amber-950 text-amber-200':'text-slate-300')}>
        {inputNotice??(receipt?.status==='current'?'Results for ':receipt?.status==='failed'?'Failed run: ':'Running inputs: ')}
        {receipt&&<span> {receipt.fingerprint} · {receipt.verticalAxis} up · {receipt.reviewedSupports} reviewed support stations</span>}
      </div>}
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

      {bm3Job&&!reviewedKey&&<Bm3SourceCasePanel onCaseReceipt={setBm3CaseReceipt} key={bm3Job.expectedDigest+':'+bm3Job.importToken} job={bm3Job} reviewOverrides={reviewOverrides} elbowConfig={bm3ElbowConfig?.digest===bm3Job.expectedDigest?bm3ElbowConfig:null} onLocate={locateBm3Bend}/>}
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

      <div ref={workspace} data-testid="3d-calc-workspace" className="flex-1 min-h-0 flex flex-row overflow-hidden relative">
        <ModelBrowser onInspect={() => scrollToSection(propertiesRef)} />
        <div className="flex flex-1 min-w-0 min-h-0 flex-col">
          <AnalysisCanvas />
          {reviewedKey&&<>
            <div className="shrink-0 flex items-center px-2 py-1 bg-slate-900 border-t border-slate-700">
              <button type="button" ref={reviewedResultsTrigger} data-testid="sa-reviewed-results-toggle"
                aria-expanded={reviewedOpen} aria-controls="sa-reviewed-results-dock"
                title="Reviewed Case Results" className={'ws-btn ws-btn-sm '+(reviewedOpen?'ws-btn-primary':'')}
                onClick={()=>reviewedOpen?setOpenReviewedKey(null):openReviewedResults()}>
                <FileChartColumn size={14} aria-hidden="true"/> Reviewed Case Results
              </button>
            </div>
            <section id="sa-reviewed-results-dock" aria-labelledby="sa-reviewed-results-heading" hidden={!reviewedOpen}
              className="shrink-0 max-h-[42%] overflow-auto border-t border-slate-700 bg-slate-900 px-3 pb-3">
              <header className="sticky top-0 z-10 flex items-center justify-between gap-2 py-2 bg-slate-900">
                <h2 id="sa-reviewed-results-heading" tabIndex={-1} className="font-semibold text-sm">Reviewed Case Results</h2>
                <button type="button" aria-label="Close Reviewed Case Results" className="ws-btn ws-btn-sm ws-btn-ghost"
                  onClick={()=>{setOpenReviewedKey(null);reviewedResultsTrigger.current?.focus();}}><X size={14} aria-hidden="true"/></button>
              </header>
              <Bm3SourceCasePanel onCaseReceipt={setBm3CaseReceipt} key={reviewedKey} job={bm3Job} reviewOverrides={reviewOverrides} elbowConfig={bm3ElbowConfig?.digest===bm3Job.expectedDigest?bm3ElbowConfig:null} onLocate={locateBm3Bend} embedded />
            </section>
          </>}
          <ResultsPanel stressSection={stressSection} jump={resultsJump} />
        </div>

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
                  ['Supports', () => setResultsJump({ section: 'support' })],
                  ['Properties', propertiesRef],
                  ['Stress', () => setResultsJump({ section: 'stress' })],
                  ['Export', reportRef],
                  ['Console', consoleRef],
                ].map(([label, targetRef]) => {
                  const isPropsActive =
                    label === 'Properties' && (selectedSegmentIds.size > 0 || Boolean(selectedNodeId));
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => typeof targetRef === 'function' ? targetRef() : scrollToSection(targetRef)}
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
                {importPreview ? <>
                  <section ref={summaryRef} className="ws-card p-3 space-y-2 text-xs text-slate-200">
                    <p role="status" data-testid="3d-calc-import-preview">{upstreamStale?'Results cleared. Re-send the reviewed model from Sketcher.':'Model loaded for review. Use Run to check the model, or return to Sketcher and use Analyze selected connected system.'}</p>
                    <GeometryTable />
                  </section>
                  {propertiesSection}
                </> : <ModelContractPanel
                  onJumpToProperties={() => scrollToSection(propertiesRef)}
                  sectionRefs={{ summaryRef, reportRef }}
                  propertiesSection={propertiesSection}
                />}

                <div ref={consoleRef}>
                  <DebugConsole />
                </div>
              </div>
            </>
          )}
        </aside>

        {paramsOpen && <FloatingWindow workspace={workspace} positionMemory={paramsBounds}
          title="3D Solver Parameters" closeLabel="Close parameters" testId="3d-calc-params-panel" width={384} height={600}
          icon={<SlidersHorizontal size={13} className="shrink-0 text-sky-400" aria-hidden="true" />}
          active={foreground === 'params'} onActivate={() => setForeground('params')} onClose={() => setParamsOpen(false)}>
          <div className="p-3">
            <ConfigPanel compact />
            {localAccdb&&<details className="mt-3 space-y-2 text-sm" data-testid="sa-reviewed-case-import">
              <summary>Source mechanics: import reviewed case</summary>
              <p>Choose the original files. They stay in this local preview.</p>
              {[[ 'accdb','ACCDB model','.accdb'],['report','CAESAR OUT report','.out'],['profile','Reviewed profile','.json']].map(([key,label,accept])=><label key={key} className="block">
                {label} <input type="file" accept={accept} data-testid={'sa-reviewed-'+key} disabled={reviewedBusy} onChange={e=>{setReviewedInputs({...reviewedInputs,[key]:e.target.files?.[0]});setReviewedError('');}}/>
              </label>)}
              <button type="button" className="ws-btn ws-btn-sm" data-testid="sa-reviewed-import-run" disabled={reviewedBusy||!['accdb','report','profile'].every(k=>reviewedInputs[k])} onClick={importReviewedCase}>{reviewedBusy?'Importing…':'Import reviewed case'}</button>
              {reviewedError&&<p role="alert">{reviewedError}</p>}
            </details>}
            {bm3Job?.project.sustainedReplay&&<button type="button" className="ws-btn ws-btn-sm mt-3" data-testid="sa-reviewed-open-results" onClick={()=>{
              setParamsOpen(false);
              openReviewedResults();
            }}>Open reviewed case results</button>}
            {bm3SourceJob?.project.sustainedReplay&&bm3Upload.files&&<Bm3ProjectionParams
              key={bm3SourceJob.importToken} source={bm3SourceJob}
              initial={bm3Job.project.projectionOverride??(bm3Variant?.token===bm3SourceJob.importToken?null:storedProjection?.request)}
              applied={bm3Job.project.projectionOverride?bm3Job.project:null}
              busy={reprojectionBusy} error={reprojectionError} onApply={reprojectReviewedCase} onRestore={restoreReviewedProjection}/>}
            {bm3Job&&<Bm3BendParams caseReceipt={bm3CaseReceipt} job={bm3Job} reviewOverrides={reviewOverrides} onReviewOverrides={setReviewOverrides} elbowConfig={bm3ElbowConfig?.digest===bm3Job.expectedDigest?bm3ElbowConfig:null} onElbowConfig={setBm3ElbowConfig} onLocate={locateBm3Bend}/>}
          </div>
        </FloatingWindow>}

        {errorCheckOpen && <FloatingWindow workspace={workspace} positionMemory={errorCheckBounds}
          title="Engineering Error Check" closeLabel="Close Error Check" testId="3d-calc-error-check-panel" width={900} height={600} center
          icon={<ClipboardCheck size={14} className="shrink-0 text-sky-400" aria-hidden="true" />}
          active={foreground === 'error-check'} onActivate={() => setForeground('error-check')} onClose={() => setErrorCheckOpen(false)}>
          <CurrentErrorCheck sketchRevision={upstreamStale?currentSketchRevision:sketcherInput?.revision??currentSketchRevision} onLocate={locateFinding}
            onReturnToSketcher={sketcherInput ? () => useAppStore.getState().setActiveTab('sketcher') : undefined} />
        </FloatingWindow>}
      </div>
    </div>
  );
};
