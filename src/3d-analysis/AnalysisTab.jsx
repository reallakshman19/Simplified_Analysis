import {browserReplacement} from '../sketcher/adapters/replacementProtection.js';
import {Bm3ProjectionParams} from './Bm3ProjectionParams.jsx';
import {acceptBm3Reprojection} from './model/bm3ReviewedProjection.js';
import { Bm3BendParams, Bm3SourceCasePanel } from './Bm3SourceCasePanel.jsx';
import {reviewFrameMismatch} from './store/analysisInputSnapshot.js';
import {AccdbToUxmlButton} from '../components/AccdbToUxmlButton.jsx';
import {accdbNotes,accdbProjectionOrientation,isAccdbFile,localAccdbAvailable,readEngineeringSourceFile,readReviewedAccdbCase} from '../core/geometry/adapters/readEngineeringSourceFile.js';
import {reconciliationNote} from '../core/geometry/adapters/accdbNodeCoordinates.js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Activity,
  ClipboardCheck,
  ClipboardList,
  FileChartColumn,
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
import { TEMPERATURE_BASES } from './model/lineTemperatures.js';
import { isLumpedMethod } from '../core/solvers/gc3d/calcMethods.js';
import RunFeedback from './RunFeedback.jsx';
import ErrorCheckPanel from './ErrorCheckPanel.jsx';
import { buildErrorCheck } from './model/errorCheck.js';
import { makeNativeSketch } from '../sketcher/adapters/nativeSketchFile.js';
import GeometryTable from './GeometryTable.jsx';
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
import PtsContactDiagnosticPanel from './PtsContactDiagnosticPanel.jsx';
import {PtsNativeArcDiagnosticPanel} from './PtsNativeArcDiagnosticPanel.jsx';
import {PtsPhysicalComponentDiagnosticPanel} from './PtsPhysicalComponentDiagnosticPanel.jsx';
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
import { PtsDynamicDiagnosticPanel } from './advanced/PtsDynamicDiagnosticPanel.jsx';
import {PtsExactSourceWeightPanel} from './PtsExactSourceWeightPanel.jsx';
import {PtsNativeProjectCasesPanel} from './PtsNativeProjectCasesPanel.jsx';
import {PtsNativeGuideCasesPanel} from './PtsNativeGuideCasesPanel.jsx';
import {PtsExactSourceContactHistoryPanel} from './PtsExactSourceContactHistoryPanel.jsx';
import { PtsLoadCaseDiagnosticPanel } from './advanced/PtsLoadCaseDiagnosticPanel.jsx';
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
import SolveModeControl from './methods/SolveModeControl.jsx';
import { equipmentNodeId } from './model/equipmentConfig.js';
import { supportKind } from './model/supportPresets.js';
import { authoredMechanicsHolds } from './store/authoredMechanicsHold.js';
import { ModelDispositionBadge } from '../benchmarking/ModelDispositionBadge.jsx';
import { calcModelDisposition } from '../benchmarking/qualificationPresentation.js';
const ColdReferencePanel=React.lazy(()=>import('./rust/ColdReferencePanel.jsx'));

const MIN_DOCK_WIDTH = 340;
const MAX_DOCK_WIDTH = 560;

function CurrentErrorCheck({ sketchRevision, onLocate, onReturnToSketcher, onParams }) {
  const input = useAnalysisStore(useShallow(state => ({
    nodes: state.nodes, segments: state.segments, fittingData: state.fittingData, params: state.params,
    verticalAxis: state.verticalAxis, calcMethod: state.calcMethod, supportLoadMethod: state.supportLoadMethod,
    codeBasis: state.codeBasis, frictionFactor: state.frictionFactor, ignoreShortDrops: state.ignoreShortDrops, weightDefaults: state.weightDefaults,
    importDiagnostics: state.importDiagnostics, sketcherInput: state.sketcherInput,savedSketcherInput:state.savedSketcherInput,
    sourceCriticalHolds:state.sourceCriticalHolds,sourceCustodyWitness:state.sourceCustodyWitness,sourceArchiveRequired:state.sourceArchiveRequired,archivedSourceSketch:state.archivedSourceSketch,
    inputReceipt:state.inputReceipt,sketcherOutOfDate:state.sketcherOutOfDate,loadCases:state.loadCases,
    runActivity: state.runActivity, analysisRevision: state.analysisRevision, overallResult: state.overallResult,
    solverDiagnostics: state.solverDiagnostics, supportLoads: state.supportLoads,
    codeStress: state.codeStress, flangeChecks: state.flangeChecks,
  })));
  const report = useMemo(() => buildErrorCheck({ ...input, sketchRevision }), [input, sketchRevision]);
  return <ErrorCheckPanel report={report} onLocate={onLocate} onReturnToSketcher={onReturnToSketcher} onParams={onParams} />;
}

export const AnalysisTab = () => {
  const {
    importPreview,
    nodes, verticalAxis, importDiagnostics, sourceCriticalHolds, sourceCustodyWitness, savedSketcherInput, analysisRevision,
    temperatureBasis,
    setTemperatureBasis,
    runActivity,
    segments,
    overallResult,
    includeSIF,
    setIncludeSIF,
    expansionRule,
    setExpansionRule,
    calcMethod,
    colorMode,
    setColorMode,
    runAnalysis,
    selectedSegmentIds,
    selectedNodeId,
    convertLegacyGeometry,
    compatibility,
    resultWorkspaceRequest,
  } = useAnalysisStore();
  const legacyPreview = compatibility?.mode === 'preview';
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
  const [referenceEngine,setReferenceEngine]=useState('EXISTING');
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
  const [openReviewedKey, setOpenReviewedKey] = useState(null);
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
  const reviewedKey=bm3Job?bm3Job.expectedDigest+':'+bm3Job.importToken:null;
  const reviewedOpen=reviewedKey!==null&&openReviewedKey===reviewedKey;
  const reviewedResultsTrigger=useRef(null);
  const openReviewedResults=()=>{
    setOpenReviewedKey(reviewedKey);
    requestAnimationFrame(()=>document.getElementById('sa-reviewed-results-heading')?.focus());
  };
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
  const archivedSourceSketch=useAnalysisStore(s=>s.archivedSourceSketch);
  const sourceImportedHere=useAnalysisStore(s=>Boolean(s.sourceImportSnapshot));
  const openArchivedSource=(showMapper=false)=>{
    const archive=useAnalysisStore.getState().archivedSourceSketch;
    if(!archive)return;
    const sketch=useSketchStore.getState();
    if(sketch.interactionMode==='view'||!browserReplacement(sketch,useAppStore.getState().projectFrame,'Loading saved source sketch; Calc-only changes are not transferred').ok)return;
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
    downloadTextFile('3d-calc-project.json', `${JSON.stringify(buildCalc3DProject({...state,bm3ReviewProfile,projectFrame:useAppStore.getState().projectFrame,resultView:{resultCase:useViewOptions.getState().resultCase,stressCategory:useViewOptions.getState().stressCategory}}), null, 2)}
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
              if(!useAnalysisStore.getState().sketcherInput&&useAnalysisStore.getState().archivedSourceSketch){openArchivedSource(true);return;}
              if(useAnalysisStore.getState().sketcherInput){if(showMapper)useAppStore.setState({supportMapperRequested:true});useAppStore.getState().setActiveTab('sketcher');return;}
              if(sketch.interactionMode==='view'||!browserReplacement(sketch,useAppStore.getState().projectFrame,'Transferring 3D Calc model').ok)return;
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
    const projectFrame=useAppStore.getState().projectFrame;
    const designTemperature=useSketchStore.getState().designTemperature;
    const sourceDocument=makeNativeSketch({...source,designTemperature,sourceModel:source.sourceModel?{
      ...source.sourceModel,initialSketchDesignTemperature:designTemperature,
    }:null},projectFrame);
    current.importFromSketcher(input.nodes,input.segments,{...input.settings,archivedSourceSketch:{scope:'FULL_MODEL',document:sourceDocument}});
    useAnalysisStore.setState(({nodes,segments})=>({sourceImportSnapshot:{nodes,segments,source}}));
    reprojectionTicket.current++;
    setBm3Variant(null);setReprojectionBusy(false);setReprojectionError(null);
    setBm3Upload(conversion?.schema==='bm3-accdb-uxml-audit/v1'&&initial.verticalAxis==='Z'
      ?{snapshot:useAnalysisStore.getState().sourceImportSnapshot,job:{payload,project:conversion.project,expectedDigest:conversion.accdbSha256,importToken:token,sourceFiles:conversion.sourceFiles,reference:conversion.reference,referenceOutputs:conversion.referenceOutputs,uxmlSha256:conversion.uxmlSha256}}:null);
    const matchingProfile=conversion?.schema==='bm3-accdb-uxml-audit/v1'&&savedBm3Profile?.digest===conversion.accdbSha256?savedBm3Profile:null;
    setReviewOverrides(matchingProfile?.mechanics??null);
    if(matchingProfile)setBm3ElbowConfig(matchingProfile.elbows);
    useAppStore.getState().consumeSourceOrientation(orientation);
    const sourceRows=format==='uxml'?(source.sourceModel?.records??[]).reduce((n,r)=>n+(r.restraintEvidence?.rows.length??0),0):0;
    const details=format==='staged'
      ? formatStagedSupportCounts(source.summary.supportRecognition)+'. Source types are shown in Model Browser; solver restraints are not automatically assigned.'
      : format==='uxml'
        ? source.segments.length+' pieces, '+Object.keys(source.nodes).length+' nodes, '+(source.summary.supports??'reviewed native')+' solver supports, '+sourceRows+' declared source restraint rows.'+(source.sourceModel?.axes?.warning?' '+source.sourceModel.axes.warning:'')
        : source.segments.length+' PCF pieces. Source support tags are not solver restraints.';
    setProjectMessage({error:false,text:conversion?'Converted ACCDB to UXML: '+details+' Review source restraint assignments before solving.'+accdbNotes(conversion):'Imported '+file.name+': '+details+(source.sourceModel?.coordinateReconciliation?' '+reconciliationNote(source.sourceModel.coordinateReconciliation):'')});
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
      if(isAccdbFile(file.name))setProjectMessage({error:false,text:'Converting ACCDB to UXML on this device...'});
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
  const sketcherInput=useAnalysisStore(s=>s.sketcherInput);
  const upstreamStale=useAnalysisStore(s=>s.sketcherOutOfDate),reviewAxisStale=useAnalysisStore(reviewFrameMismatch);
  const receipt=useAnalysisStore(s=>s.inputReceipt),inputNotice=useAnalysisStore(s=>s.inputInvalidation);
  const currentSketchRevision=useSketchStore(s=>s.modelRevision);
  const errorCheckOpen = floating === 'error-check';
  const openErrorCheck = (event) => {
    floatingTrigger.current = event?.currentTarget ?? null;
    setFloating('error-check');
  };
  const locateFinding = ({ kind, id, field }) => {
    const state = useAnalysisStore.getState();
    if (kind === 'node' && state.nodes[id]) state.setSelectedNode(id);
    else if (kind === 'segment' && state.segments.filter(segment => segment.id === id).length===1) state.toggleSegmentSelection(id, false);
    else return;
    state.setCameraViewMode('selected');
    if (errorCheckOpen) closeFloating();
    scrollToSection(propertiesRef);
    const selector=({'material':'input[name="material"]','od_in':'#gc3d-segment-od','wt_in':'#gc3d-segment-wall','corrosionAllowance_in':'#gc3d-segment-ca','millTolerance_pct':'#gc3d-segment-mill','spring_N_per_mm':'[data-testid="3d-simplified-support-spring"]','spring_preload_N':'[data-testid="3d-simplified-support-spring-preload"]'})[field];
    if(selector)requestAnimationFrame(()=>requestAnimationFrame(()=>propertiesRef.current?.querySelector(selector)?.focus()));
  };
  const locateBm3Bend = (node) => locateFinding({kind:'node',id:'N:'+node});
  const headerBadgeStatus = overallResult || (hasGeometry ? 'READY' : 'NOT_RUN');
  const headerWords = overallResult ? statusWords(overallResult) : null; // S3 passes the missing items
  const sourceHeld=useMemo(()=>hasGeometry&&importPreview&&!upstreamStale&&!reviewAxisStale&&authoredMechanicsHolds(useAnalysisStore.getState()).length>0,
    [hasGeometry,importPreview,upstreamStale,reviewAxisStale,nodes,segments,verticalAxis,importDiagnostics,archivedSourceSketch,sourceCriticalHolds,sourceCustodyWitness,savedSketcherInput,analysisRevision,sketcherInput,inputNotice]);
  const modelDisposition=calcModelDisposition({hasGeometry,sourceHeld,upstreamStale,reviewAxisStale,legacyPreview,importPreview,receiptStatus:receipt?.status,runStatus:runActivity?.status,outcome:overallResult});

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
          <ModelDispositionBadge disposition={modelDisposition} testId="3d-calc-model-disposition" />
        </div>

        <button
          type="button"
          data-testid="3d-simplified-run"
          onClick={event => referenceEngine==='EXISTING'?runAnalysis({ manual: true }):openFloating(event,'rust-reference')}
          disabled={!hasGeometry || legacyPreview || upstreamStale || reviewAxisStale || runActivity?.status === 'running'}
          className="ws-btn ws-btn-sm ws-btn-primary"
          title={legacyPreview ? 'Use the geometry in a 3D Calc model to run Beam-element FEA' : upstreamStale ? 'Re-send from Sketcher before running' : reviewAxisStale ? 'Reviewed restraints do not use the current project up-axis' : hasGeometry ? 'Calculate the active 3D piping model' : 'Load piping geometry first'}
        >
          <Play size={12} aria-hidden="true" />
          <span>{referenceEngine==='EXISTING'?(runActivity?.status === 'running' ? 'Running…' : 'Run'):'Review cold run'}</span>{errorCount>0&&<span className="bg-red-800 text-white rounded px-1" data-testid="3d-simplified-run-errors" title="Model errors; Run is still available">{errorCount}</span>}
        </button>

        <button type="button" className={'ws-btn ws-btn-sm' + (errorCheckOpen ? ' ws-btn-primary' : '')} aria-haspopup="dialog"
          aria-expanded={errorCheckOpen} onClick={event => errorCheckOpen ? closeFloating() : openErrorCheck(event)}
          title="Review model inputs and calculation diagnostics">
          <ClipboardCheck size={13} aria-hidden="true" /> Error Check
        </button>

        <button type="button" data-testid="3d-simplified-friction-toggle" aria-label="Include friction" aria-pressed={includeFriction}
          title="Recalculate with the saved friction coefficients or with friction set to zero"
          className={`ws-btn ws-btn-sm ${includeFriction ? '' : 'text-amber-300'}`} disabled={legacyPreview}
          onClick={() => setLoadCases({ includeFriction: !includeFriction })}>
          {includeFriction ? <ToggleRight size={14} aria-hidden="true" /> : <ToggleLeft size={14} aria-hidden="true" />}
          <span>Friction {includeFriction ? 'on' : 'off'}</span>
        </button>

        <SolveModeControl disabled={legacyPreview} />
        <label className="flex items-center gap-1 text-xs">
          Solver engine <select className="ws-select py-1 px-2 text-xs" data-testid="sa-rust-engine" value={referenceEngine} disabled={legacyPreview}
            onChange={event=>{const v=event.target.value;setReferenceEngine(v);if(v==='EXISTING'){if(floating==='rust-reference')closeFloating();}else openFloating(event,'rust-reference');}}>
            <option value="EXISTING">Existing (default)</option>
            <option value="RUST">Rust V1.3 High Precision</option>
            <option value="COMPARE_BOTH">Compare Both (cold)</option>
          </select>
        </label>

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


        <SupportLoadToolbar onOpenSupportMapper={()=>editInSketcher(true)} />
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
            title="Import an engineering PCF, UXML or CAESAR II ACCDB file"
            className="ws-btn ws-btn-sm"
          >
            <FileInput size={13} aria-hidden="true" />
            <span>Import PCF / UXML / ACCDB</span>
          </button>
          <AccdbToUxmlButton onMessage={setProjectMessage} />
          <input
            ref={uxmlInputRef}
            type="file"
            accept=".pcf,.uxml,.xml,application/xml,text/xml,.accdb"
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
          {!isLumpedMethod(calcMethod) && (
            <label className="flex items-center gap-1 text-xs text-slate-200" title={TEMPERATURE_BASES.find((b) => b.id === (temperatureBasis || 'GLOBAL'))?.note}>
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
      <RunFeedback onReviewDiagnostics={openErrorCheck} />
      {sketcherInput&&<div role="status" className={'px-3 py-1 text-xs '+(upstreamStale?'bg-amber-950 text-amber-200':'text-slate-300')} data-testid="3d-sketcher-revision">{upstreamStale?'Upstream sketch changed; analysis is from an earlier model. Re-send the current system to update.':'Sketch revision '+sketcherInput.revision+' · '+sketcherInput.scope}</div>}
      {(receipt||inputNotice)&&<div role="status" data-testid="3d-calc-input-receipt"
        className={'px-3 py-1 text-xs '+(inputNotice?'bg-amber-950 text-amber-200':'text-slate-300')}>
        {inputNotice??(receipt?.status==='current'?'Results for ':receipt?.status==='failed'?'Failed run: ':'Running inputs: ')}
        {receipt&&<span> {receipt.fingerprint} · {receipt.verticalAxis} up · {receipt.reviewedSupports} reviewed support stations</span>}
      </div>}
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
      <div ref={workspaceRef} data-testid="3d-calc-workspace" inert={legacyPreview} className="flex-1 min-h-0 flex flex-row overflow-hidden relative">
        <ModelBrowser onResultNavigate={navigateResult} onEquipment={openEquipment} dock={{collapsed:layout.leftCollapsed,width:layout.left,setCollapsed:closed=>{setBrowserClosed(closed);if(!closed)setDockPriority('left');},setWidth:v=>{setDockPriority('left');setBrowserWidth(typeof v==='function'?v(layout.left):v);}}} findings={findings} supportLoads={browserSupportLoads} onNavigate={() => scrollToSection(propertiesRef)}/>
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <AnalysisCanvas onProperties={() => scrollToSection(propertiesRef)} onEquipment={openEquipment} onLoadResult={locateLoad} onRigids={showRigids}
            onCatalogRigid={hit => {
              floatingTrigger.current = workspaceRef.current?.querySelector('[data-testid="3d-simplified-viewport"]');
              setCatalogHit(hit);
              setFloating('catalog-rigid');
            }} />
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
                  ['Contact diagnostic', event => openFloating(event, 'pts-contact')],
                  ['Native arc diagnostic', event => openFloating(event, 'pts-native-arc')],
                  ['Physical fitting diagnostic', event => openFloating(event, 'pts-physical-components')],
                  ['Dynamic diagnostic', event => openFloating(event, 'pts-dynamic')],
                  ['Named-case diagnostic', event => openFloating(event, 'pts-named-cases')],
                  ['Exact source weight diagnostic', event => openFloating(event, 'pts-exact-source-weight')],
                  ['Exact source contact history', event => openFloating(event, 'pts-exact-source-history')],
                  ['Native source guide cases', event => openFloating(event, 'pts-native-guide-cases')],
                  ['Native project comparison', event => openFloating(event, 'pts-native-project-cases')],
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
                {importPreview ? <>
                  <section className="ws-card p-3 space-y-2 text-xs text-slate-200">
                    <p role="status" data-testid="3d-calc-import-preview">{upstreamStale?'Results cleared. Re-send the reviewed model from Sketcher.':sourceHeld?'Model HOLD: source mechanics require review. Resolve the source evidence in Sketcher and re-send; engineering results are withheld.':'Model loaded for review. Use Run to check the model, or return to Sketcher and use Analyze selected connected system.'}</p>
                    <GeometryTable />
                  </section>
                  {propertiesSection}
                </> : <>
                {rigidsOpen && <div ref={rigidsRef}><RigidsPanel /></div>}
                {propertiesSection}
                <ModelCheckCard findings={findings} />
                <MeasurementPanel />
                <ComparePanel />
                <LumpedRouteResultPanel />
                <ModelContractPanel contract={contract} reportRef={reportRef} />
                </>}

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
              closeFloating();
              openReviewedResults();
            }}>Open reviewed case results</button>}
            {bm3SourceJob?.project.sustainedReplay&&bm3Upload.files&&<Bm3ProjectionParams
              key={bm3SourceJob.importToken} source={bm3SourceJob}
              initial={bm3Job.project.projectionOverride??(bm3Variant?.token===bm3SourceJob.importToken?null:storedProjection?.request)}
              applied={bm3Job.project.projectionOverride?bm3Job.project:null}
              busy={reprojectionBusy} error={reprojectionError} onApply={reprojectReviewedCase} onRestore={restoreReviewedProjection}/>}
            {bm3Job&&<Bm3BendParams caseReceipt={bm3CaseReceipt} job={bm3Job} reviewOverrides={reviewOverrides} onReviewOverrides={setReviewOverrides} elbowConfig={bm3ElbowConfig?.digest===bm3Job.expectedDigest?bm3ElbowConfig:null} onElbowConfig={setBm3ElbowConfig} onLocate={locateBm3Bend}/>}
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
        <FloatingWindow workspace={workspaceRef} open={floating === 'pts-contact'} onClose={closeFloating}
          id="calc3d-pts-contact" title="PTS contact diagnostic" closeLabel="Close contact diagnostic" width={600} height={650}>
          {floating==='pts-contact'&&<PtsContactDiagnosticPanel/>}
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={floating === 'pts-native-arc'} onClose={closeFloating}
          id="calc3d-pts-native-arc" title="PTS native arc diagnostic" closeLabel="Close native arc diagnostic" width={600} height={650}>
          {floating==='pts-native-arc'&&<PtsNativeArcDiagnosticPanel/>}
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={floating === 'pts-dynamic'} onClose={closeFloating}
          id="calc3d-pts-dynamic" title="PTS dynamic diagnostic" closeLabel="Close dynamic diagnostic" width={600} height={650}>
          {floating==='pts-dynamic'&&<PtsDynamicDiagnosticPanel/>}
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={floating === 'pts-named-cases'} onClose={closeFloating}
          id="calc3d-pts-named-cases" title="PTS named-case diagnostic" closeLabel="Close named-case diagnostic" width={660} height={690}>
          {floating==='pts-named-cases'&&<PtsLoadCaseDiagnosticPanel/>}
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={floating === 'pts-exact-source-weight'} onClose={closeFloating} id="calc3d-pts-exact-source-weight" title="PTS exact source weight diagnostic" closeLabel="Close source weight diagnostic" width={600} height={650}>
          {floating==='pts-exact-source-weight'&&<PtsExactSourceWeightPanel/>}
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={floating === 'pts-native-project-cases'} onClose={closeFloating} id="calc3d-pts-native-project-cases" title="Native project comparison" closeLabel="Close native project comparison" width={850} height={700}>
          {floating==='pts-native-project-cases'&&<PtsNativeProjectCasesPanel/>}
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={floating === 'pts-native-guide-cases'} onClose={closeFloating} id="calc3d-pts-native-guide-cases" title="Native source guide cases" closeLabel="Close native source guide cases" width={850} height={700}>
          {floating==='pts-native-guide-cases'&&<PtsNativeGuideCasesPanel/>}
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={floating === 'pts-exact-source-history'} onClose={closeFloating} id="calc3d-pts-exact-source-history" title="PTS exact source contact history" closeLabel="Close source contact history" width={740} height={700}>
          {floating==='pts-exact-source-history'&&<PtsExactSourceContactHistoryPanel/>}
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={floating === 'pts-physical-components'} onClose={closeFloating}
          id="calc3d-pts-physical-components" title="PTS physical fitting diagnostic" closeLabel="Close physical fitting diagnostic" width={650} height={700}>
          {floating==='pts-physical-components'&&<PtsPhysicalComponentDiagnosticPanel/>}
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={floating==='rust-reference'} onClose={closeFloating}
          id="calc3d-rust-reference" title="Cold reference solver" closeLabel="Close cold reference solver" width={960} height={680}>
          <React.Suspense fallback={<p>Loading local reference adapter…</p>}>
            <ColdReferencePanel engine={referenceEngine} onLocate={item=>{if(item.kind==='node')useAnalysisStore.getState().setSelectedNode(item.id);else useAnalysisStore.getState().selectSegments([item.id]);}}
              onOpenErrorCheck={event=>openErrorCheck(event)} />
          </React.Suspense>
        </FloatingWindow>
        <FloatingWindow workspace={workspaceRef} open={errorCheckOpen} onClose={closeFloating}
          id="calc3d-error-check" title="Engineering Error Check" closeLabel="Close Error Check" testId="3d-calc-error-check-panel" width={900} height={600}
          icon={<ClipboardCheck size={14} className="text-sky-400" aria-hidden="true" />}>
          <CurrentErrorCheck sketchRevision={upstreamStale?currentSketchRevision:sketcherInput?.revision??currentSketchRevision} onLocate={locateFinding} onParams={issue=>{setFloating("params");if(issue.field==="loadCases.pressure")setLoadCasesRequest(n=>n+1);}}
            onReturnToSketcher={sketcherInput ? () => useAppStore.getState().setActiveTab('sketcher') : undefined} />
        </FloatingWindow>
      </div>
    </div>
  );
};
