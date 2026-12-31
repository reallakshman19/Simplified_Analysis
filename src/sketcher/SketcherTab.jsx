import {NativePeakReviewMarker} from './viewport/NativePeakReviewMarker.jsx';
import {ReadinessTray} from './ReadinessTray.jsx';
import {SketchModelDisposition} from './SketchModelDisposition.jsx';
import {EngineeringTable} from './EngineeringTable.jsx';
import {ContextActions} from './ContextActions.jsx';
import {ContextProjection} from './viewport/ContextProjection.jsx';
import {ReadOnlySketcherToolbar} from './ReadOnlySketcherToolbar.jsx';
import {nextSketcherNode,isSketcherNodeKey,isTextEditing} from './commands/sketcherKeyboard.js';
import {SupportMapperPanel} from './SupportMapperPanel.jsx';
import {useAppStore} from '../store/appStore.js';
import {ProjectFramePanel} from '../components/ProjectFramePanel.jsx';
import {VectorViewportBridge} from './viewport/VectorViewportBridge.jsx';
import {ViewportWitness} from './viewport/ViewportWitness.jsx';
import {splitDistanceAtPoint,splitStraightPipe} from './commands/splitStraightPipe.js';
import {cachedNodeCount} from './viewport/localSelection.js';
import {WorkspaceRibbon} from './WorkspaceRibbon.jsx';
import {GroupTranslationPanel} from './GroupTranslationPanel.jsx';
import {SelectionMoveGizmo} from './viewport/SelectionMoveGizmo.jsx';
import {commitTransform} from './commands/transformPreview.js';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useSketchStore } from './SketcherStore';
import { Canvas } from '@react-three/fiber';
import {safeCanvasEvents} from '../core/viewport/safeCanvasEvents.js';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Box, ChevronDown, ChevronUp, Sliders } from 'lucide-react';
import NodeEditorPanel from './NodeEditorPanel';
import SegmentEditorPanel from './SegmentEditorPanel';
import BulkSegmentEditor from './BulkSegmentEditor.jsx';
import TopologyDiagnosticsPanel from './TopologyDiagnosticsPanel';
import { SketcherToolbar } from './SketcherToolbar';
import { SketchViewportCamera } from './viewport/SketchViewportCamera';
import { SourceRestraintGlyph } from '../components/SourceRestraintGlyph.jsx';
import { GraphRenderer, InteractivePlane } from './SketcherScene';
import { DynamicGrid } from './DynamicGrid';
import MarqueeSelection from './MarqueeSelection';
import { DraftingHUD } from './DraftingHUD';
import { CataloguePanel } from './CataloguePanel';
import {BranchGeneratorPanel} from './BranchGeneratorPanel.jsx';
import {FittingPlacementGhost} from './viewport/FittingPlacementGhost.jsx';
import { ModelExplorer } from './ModelExplorer';
import { branchIndex,branchSelection,scopeAfterTool } from './modelBranchIndex.js';
import {TopoFixOverlay} from './viewport/TopoFixOverlay.jsx';
import {TransformGhost} from './viewport/TransformGhost.jsx';
import SketcherDisplaySettingsPanel from './SketcherDisplaySettingsPanel.jsx';
import ElementListingPanel from './ElementListingPanel.jsx';
import {useSketchViewportStore} from './viewport/viewportUiStore.js';
import {applyPhysicalElbowAtNode} from './commands/quickElbowFit.js';
import {ViewportPickBridge} from './viewport/ViewportPickBridge.jsx';
export const SketcherTab = () => {
    // The E2E witness belongs to the persistent workspace, not one mode's toolbar.
    useEffect(()=>{if(!window.__SIMPLIFIED_ANALYSIS_E2E__)return;window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__=useSketchStore;return()=>{if(window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__===useSketchStore)delete window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__;};},[]);
    const mode=useSketchStore(s=>s.interactionMode),modeNotice=useSketchStore(s=>s.modeNotice),readOnly=mode==='view';
    const sourceFrame=useSketchStore(s=>s.sourceModel?.sourceFrame),appliedOrientation=useSketchStore(s=>s.sourceModel?.appliedOrientation);
    const projectUp=useAppStore(s=>s.projectFrame.upAxis);
    const workingPlane = useSketchStore(s => s.workingPlane);
    const activeTool = useSketchStore(s => s.activeTool);
    const importWarnings = useSketchStore(s => s.importWarnings);
    const clearWarnings = useSketchStore(s => s.clearWarnings);
    const undo = useSketchStore(s => s.undo);
    const redo = useSketchStore(s => s.redo);
    const deleteNode = useSketchStore(s => s.deleteNode);
    const selectedNodeId = useSketchStore(s => s.selectedNodeId);
    const topologyDiagnostics = useSketchStore(s => s.topologyDiagnostics);
    const showTopologyDiagnostics = useSketchStore(s => s.showTopologyDiagnostics);
    const lastDraftingCommand = useSketchStore(s => s.lastDraftingCommand);
    const topologyValidationSummary = useSketchStore(s => s.topologyValidationSummary);
    const setShowTopologyDiagnostics = useSketchStore(s => s.setShowTopologyDiagnostics);

    const selectedSegmentId = useSketchStore(s => s.selectedSegmentId);
    const [isAltHeld, setIsAltHeld] = useState(false);
    const [preview3DOpen, setPreview3DOpen] = useState(false);
    const [commandsOpen,setCommandsOpen]=useState(true),[modelOpen,setModelOpen]=useState(false);
    const [inspector,setInspector]=useState(true);
    const [branchIntent,setBranchIntent]=useState(0),[branchGhost,setBranchGhost]=useState(null),[catalogueGhost,setCatalogueGhost]=useState(null);
    const [mapperOpen,setMapperOpen]=useState(false),[mapperIssue,setMapperIssue]=useState(null);
    const mapperRequested=useAppStore(s=>s.supportMapperRequested);
    const canMap=useSketchStore(s=>Boolean(s.sourceModel?.records?.length));
    useEffect(()=>{
      if(!mapperRequested)return;
      if(canMap&&!readOnly)setMapperOpen(true);
      useAppStore.setState({supportMapperRequested:false});
    },[mapperRequested,canMap,readOnly]);
    const [scope,setScope]=useState(null);
    const [topoOverlay,setTopoOverlay]=useState(false),[topoPair,setTopoPair]=useState(null),[topoGhost,setTopoGhost]=useState(null);
    const [engineeringOpen,setEngineeringOpen]=useState(false);
    const [issueTableTarget,setIssueTableTarget]=useState(null),[issueModelTarget,setIssueModelTarget]=useState(null);
    const [readinessOpen,setReadinessOpen]=useState(false),[resultOverlay,setResultOverlay]=useState(false),[nativePeakFocus,setNativePeakFocus]=useState(null);
    const [resultView,setResultView]=useState({mode:"screen",caseId:"SUS",convention:"action",scale:1});
    const sourceModel=useSketchStore(s=>s.sourceModel);
    useEffect(()=>{setScope(null);setTopoPair(null);setTopoGhost(null);},[sourceModel]);
    useEffect(()=>{setScope(old=>scopeAfterTool(old,activeTool));},[activeTool]);
    const changeScope=id=>{if(id)useSketchStore.getState().setActiveTool('select');setScope(id);setRequest({kind:'all'});useSketchStore.setState({selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},snapNodeId:null});};
    const selectBranch=id=>{setInspector(true);const s=useSketchStore.getState(),selection=branchSelection(branchIndex(s.nodes,s.segments,s.sourceModel),id);if(!selection)return;if(scope&&scope!==id)setScope(null);s.setActiveTool('select');useSketchStore.setState({selectedNodeId:null,selectedSegmentId:null,selectedItems:selection,snapNodeId:null});setRequest({kind:'selection'});};
    const openIssueOwner=issue=>{
      const state=useSketchStore.getState();
      if(issue.revision!==state.modelRevision)return;
      const e=issue.entity;setScope(null);
      if(e?.kind==='member'&&state.segments.filter(m=>m.id===e.id).length===1){state.setSelectedItems({nodes:[],segments:[]});state.setSelectedSegmentId(e.id);setInspector(true);setRequest({kind:'selection'});}
      if(e?.kind==='node'&&state.nodes[e.id]){state.setSelectedItems({nodes:[],segments:[]});state.setSelectedNodeId(e.id);setInspector(true);setRequest({kind:'selection'});}
      if(issue.owner==='Sketcher Support Mapper'){setMapperIssue({...issue});setMapperOpen(true);return;}
      if(issue.owner==='Sketcher TopoFix'||issue.owner==='Sketcher source review'||issue.owner==='Sketcher source fitting review'){setModelOpen(true);setScope(null);if(issue.owner==='Sketcher TopoFix')setTopoOverlay(true);setIssueModelTarget({...issue});return;}
      if(issue.table&&e&&(e.kind==='member'||issue.table==='fittings'&&e.kind==='node')){
        setEngineeringOpen(true);setIssueTableTarget({id:e.id,sheet:issue.table,fields:issue.fields,revision:issue.revision,code:issue.code});
      }
    };
    const [view, setView] = useState(workingPlane);
    const [request, setRequest] = useState(null);
    const [boxSelect, setBoxSelect] = useState(false);
    const [orbitMode, setOrbitMode] = useState(false);
    const [spaceOrbit,setSpaceOrbit]=useState(false);
    const transientOrbit=spaceOrbit&&(view==='ISO'||view==='Perspective')&&!boxSelect;
    const orbitActive=orbitMode||transientOrbit;
    const [gizmoMode,setGizmoMode]=useState(false),[gizmoRigid,setGizmoRigid]=useState(true);
    const gizmoPreview=useSketchStore(s=>s.transformPreview?.command.source==='gizmo'?s.transformPreview:null);
    const hasSelection=useSketchStore(s=>!!(s.selectedNodeId||s.selectedSegmentId||s.selectedItems.nodes.length||s.selectedItems.segments.length));
    const gizmoActive=!readOnly&&gizmoMode&&hasSelection&&activeTool==='select'&&(view==='ISO'||view==='Perspective')&&!orbitActive&&!boxSelect;
    const toggleGizmo=()=>{useSketchStore.setState({transformPreview:null});setGizmoMode(v=>!v);};
    const applyGizmo=()=>{const s=useSketchStore.getState(),next=commitTransform(s,s.transformPreview);if(next)useSketchStore.setState(next);else useSketchStore.setState({transformPreview:null});setGizmoMode(false);};
    const historyLimit=useSketchStore(s=>s.historyLimit);
    const setHistoryLimit=useSketchStore(s=>s.setHistoryLimit);
    const [historyDraft,setHistoryDraft]=useState(String(historyLimit??''));
    useEffect(()=>setHistoryDraft(String(historyLimit??'')),[historyLimit]);
    const applyHistoryLimit=()=>{const n=Number(historyDraft);if(historyDraft.trim()===''||Number.isSafeInteger(n)&&n>0)setHistoryLimit(historyDraft);else setHistoryDraft(String(historyLimit??''));};
    const [selectedOnlyLabels, setSelectedOnlyLabels] = useState(true);
    const [labelBudget,setLabelBudget]=useState('200');
    const [chunkSize,setChunkSize]=useState('1024');
    const [nodeOrder,setNodeOrder]=useState('NATURAL'),[compactContext,setCompactContext]=useState(false);
    const [centreline,setCentreline]=useState(false);
    const [menu, setMenu] = useState(null);
    const host = useRef(null),contextOverlay=useRef(null),rightDownRef=useRef(null),rightReleaseRef=useRef(null);
    const hoveredEntity=useSketchViewportStore(s=>s.hoveredEntity);
    const hoverPointer=useSketchViewportStore(s=>s.hoverPointer);
    const cursorWorld=useSketchViewportStore(s=>s.cursorWorld);
    const gizmoReadout=useSketchViewportStore(s=>s.gizmoReadout);
    const measureStart=useSketchViewportStore(s=>s.measureStart);
    const measureEnd=useSketchViewportStore(s=>s.measureEnd);
    const lastToolMessage=useSketchViewportStore(s=>s.lastToolMessage);
    const displaySettingsOpen=useSketchViewportStore(s=>s.displaySettingsOpen);
    const setDisplaySettingsOpen=useSketchViewportStore(s=>s.setDisplaySettingsOpen);
    const rightDockTab=useSketchViewportStore(s=>s.rightDockTab);
    const setRightDockTab=useSketchViewportStore(s=>s.setRightDockTab);
    useEffect(()=>{useSketchViewportStore.getState().setOrbitMode(orbitActive);},[orbitActive]);
    const inspectRequest=useRef(0);
    const inspectContext=kind=>{
      const ticket=++inspectRequest.current,origin=document.activeElement,base=useSketchStore.getState();
      setInspector(true);if(kind==='branch')setBranchIntent(n=>n+1);requestAnimationFrame(()=>{
        const s=useSketchStore.getState(),focused=document.activeElement;
        // Opening an inspector may require a render. Never steal focus from a
        // later canvas or field interaction while that first frame is pending.
        if(ticket!==inspectRequest.current||s.interactionEpoch!==base.interactionEpoch||
           s.selectedNodeId!==base.selectedNodeId||s.selectedSegmentId!==base.selectedSegmentId||
           (focused!==origin&&!(origin&&!origin.isConnected&&focused===document.body)))return;
        const panel=document.querySelector(kind==='branch'?'[data-testid="sketcher-branch-generator"]':kind==='fitting'?'[data-testid="sketcher-catalogue-panel"]':'[data-testid="sketcher-support-editor"]');
        panel?.scrollIntoView({block:'nearest'});
        // This only focuses existing support data; it never creates a restraint.
        if(kind==='support')panel?.querySelector('[data-testid="sketcher-node-support-tag"]')?.focus({preventScroll:true});
      });
    };
    const selectedItems = useSketchStore(s => s.selectedItems);
    const workingElevation = useSketchStore(s=>s.workingElevation);
    const [elevationText,setElevationText] = useState(String(workingElevation));
    useEffect(()=>setElevationText(String(workingElevation)),[workingElevation]);
    const setElevation = () => {const v=Number(elevationText);if(elevationText.trim()&&Number.isFinite(v))useSketchStore.setState({workingElevation:v});else setElevationText(String(workingElevation));};
    const planeAtSelection = () => {const s=useSketchStore.getState();const n=s.nodes[s.selectedNodeId]??s.nodes[s.segments.find(x=>x.id===s.selectedSegmentId)?.startNode];if(n)useSketchStore.setState({workingElevation:n.pos[workingPlane==='XY'?2:workingPlane==='XZ'?1:0]});};
    const nodeCount = useSketchStore(s => cachedNodeCount(s.nodes));
    const segmentCount = useSketchStore(s => s.segments.length);
    const fit = kind => {setNativePeakFocus(null);setRequest({kind});};
    const focusNativePeak=peak=>{setNativePeakFocus(peak);if(!peak)return;setMenu(null);setGizmoMode(false);setBoxSelect(false);const s=useSketchStore.getState();s.setSelectedItems({nodes:[],segments:[]});s.setSelectedNodeId(null);s.setSelectedSegmentId(null);if(scope)setScope(null);setRequest({kind:'nativePeak',point:peak.point});};
    const finishBox = useCallback(()=>setBoxSelect(false),[]);
    const chooseView = next => { setOrbitMode(false);setView(next); if(['XY','XZ','YZ'].includes(next))useSketchStore.getState().setWorkingPlane(next); };
    useEffect(()=>{setView(old=>['XY','XZ','YZ'].includes(old)?workingPlane:old);},[workingPlane]);
    const openMenu = useCallback((e,kind='background') => { const native=e.nativeEvent??e; if(rightDownRef.current&&Math.hypot(native.clientX-rightDownRef.current.x,native.clientY-rightDownRef.current.y)>4)return; const r=host.current?.getBoundingClientRect();if(!r)return; const state=useSketchStore.getState();const point=e.point?.toArray?.();setMenu({kind,point,segmentId:kind==='segment'?state.selectedSegmentId:null,baseNodes:state.nodes,baseSegments:state.segments,x:Math.max(0,Math.min(native.clientX-r.left,r.width-180)),y:Math.max(0,Math.min(native.clientY-r.top,r.height-180))}); },[]);
    // Chromium can emit contextmenu on right-button down, before a drag is
    // distinguishable. Defer the actual entity hit/menu until a short release.
    const onViewportPointerDown=e=>{
      if(e.target.tagName!=='CANVAS')return;
      if(e.button===2)rightDownRef.current={x:e.clientX,y:e.clientY,moved:false};
      else rightDownRef.current=null;
      setMenu(null);
    };
    const onViewportPointerMove=e=>{const g=rightDownRef.current;if(g&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>4)g.moved=true;};
    const onViewportContextCapture=e=>{
      const native=e.nativeEvent??e,release=rightReleaseRef.current;
      if(rightDownRef.current||native.isTrusted&&release&&native.timeStamp>=release.time&&native.timeStamp-release.time<350&&Math.hypot(native.clientX-release.x,native.clientY-release.y)<6){e.preventDefault();e.stopPropagation();}
    };
    const onViewportPointerUp=e=>{
      const g=rightDownRef.current;if(e.button!==2||!g)return;
      rightDownRef.current=null;rightReleaseRef.current={time:e.nativeEvent.timeStamp,x:e.clientX,y:e.clientY};
      if(g.moved||Math.hypot(e.clientX-g.x,e.clientY-g.y)>4)return;
      const canvas=host.current?.querySelector('canvas');if(!canvas)return;
      const x=e.clientX,y=e.clientY,rect=canvas.getBoundingClientRect();if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom)return;
      queueMicrotask(()=>{if(canvas.isConnected)canvas.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:x,clientY:y}));});
    };
    const invoke = fn => {fn();setMenu(null);};
    const insertAtContext=()=>{const state=useSketchStore.getState();if(state.nodes!==menu.baseNodes||state.segments!==menu.baseSegments)return;const distance=splitDistanceAtPoint(state,menu.segmentId,menu.point),next=distance!==null?splitStraightPipe(state,menu.segmentId,distance):null;if(next){useSketchStore.setState(next);setInspector(true);}};
    const canSplitContext=menu?.kind==='segment'&&splitDistanceAtPoint(useSketchStore.getState(),menu.segmentId,menu.point)!==null;
    const cancelOperation=()=>{setNativePeakFocus(null);setMenu(null);setBoxSelect(false);setGizmoMode(false);setMapperOpen(false);setIsAltHeld(false);setSpaceOrbit(false);setDisplaySettingsOpen(false);useSketchStore.getState().setMeasureMode(false);useSketchViewportStore.getState().clearMeasure();useSketchStore.getState().cancelActiveOperation();};
    useEffect(()=>{if(readOnly){setMenu(null);setGizmoMode(false);setMapperOpen(false);}},[readOnly]);


    useEffect(() => {
        const handleKeyDown = (e) => {
            if(e.key==='Escape'){e.preventDefault();cancelOperation();return;}
            if (isTextEditing(e)||e.isComposing) return;
            if(e.key==='F8'){e.preventDefault();useSketchStore.getState().toggleOrthoMode();return;}
            if(e.key==='F9'){e.preventDefault();useSketchStore.getState().toggleSnapToGrid();return;}
            if(nativePeakFocus&&(e.key==='Delete'||e.key==='Backspace')){e.preventDefault();return;}
            if(nativePeakFocus&&isSketcherNodeKey(e.key))setNativePeakFocus(null);
            if((e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')&&!readOnly&&useSketchStore.getState().activeTool==='select'&&contextOverlay.current){
                e.preventDefault();contextOverlay.current.querySelector('[data-testid="sketcher-context-pipe"]')?.focus({preventScroll:true});return;
            }
            if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&isSketcherNodeKey(e.key)){
                e.preventDefault();const s=useSketchStore.getState();
                const scopeIds=scope?branchSelection(branchIndex(s.nodes,s.segments,s.sourceModel),scope)?.nodes:null;
                const id=nextSketcherNode(s.nodes,s.selectedNodeId,e.key,scopeIds,nodeOrder);
                if(id){s.setActiveTool('select');s.setSelectedItems({nodes:[],segments:[]});s.setSelectedNodeId(id);setRequest({kind:'support',nodeId:id});setInspector(true);}
                return;
            }
            if (e.code==='Space'&&!e.target?.closest?.('button, [role=button], a')) { e.preventDefault();setSpaceOrbit(true); }
            if (e.key === 'Alt') {
                e.preventDefault(); // prevent browser menu stealing
                setIsAltHeld(true);
            }
            if (!readOnly && e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                undo();
            }
            if (!readOnly && ((e.ctrlKey && e.key.toLowerCase() === 'y') || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'z'))) {
                e.preventDefault();
                redo();
            }
            if (readOnly&&(e.key==='Delete'||e.key==='Backspace')){e.preventDefault();useSketchStore.getState().showEditRequired();return;}
            if (!readOnly && (e.key === 'Delete' || e.key === 'Backspace') && (useSketchStore.getState().selectedNodeId||useSketchStore.getState().selectedSegmentId||useSketchStore.getState().selectedItems.nodes.length||useSketchStore.getState().selectedItems.segments.length)) {
                // If focus is in an input, don't delete node
                if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'SELECT') {
                    return;
                }
                e.preventDefault();
                useSketchStore.getState().deleteSelection();
            }
        };
        const handleKeyUp = (e) => {
            if(e.code==='Space')setSpaceOrbit(false);
            if (e.key === 'Alt') {
                e.preventDefault();
                setIsAltHeld(false);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);

        // Also clear if window loses focus
        const handleBlur = () => {setIsAltHeld(false);setSpaceOrbit(false);};
        window.addEventListener('blur', handleBlur);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            window.removeEventListener('blur', handleBlur);
        };
    }, [undo, redo, selectedNodeId, deleteNode,readOnly,scope,nodeOrder,nativePeakFocus]);

    return (
        <div data-testid="sketcher-workspace" className="flex flex-1 min-h-0 flex-col overflow-hidden bg-[#020617]">
            <header className="flex shrink-0 flex-wrap items-center gap-1 border-b border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200">
                <span className="font-semibold mr-2">Model workspace</span><SketchModelDisposition/>
                <div role="group" aria-label="Interaction mode" className="flex items-center gap-1">
                  <button data-testid="sketcher-mode-view" aria-pressed={readOnly} className={'ws-btn ws-btn-sm '+(readOnly?'ws-btn-primary':'')} onClick={()=>useSketchStore.getState().setInteractionMode('view')}>View</button>
                  <button data-testid="sketcher-mode-edit" aria-pressed={!readOnly} className={'ws-btn ws-btn-sm '+(!readOnly?'ws-btn-primary':'')} onClick={()=>useSketchStore.getState().setInteractionMode('edit')}>Edit</button>
                </div>
                <button className={"ws-btn ws-btn-sm "+(commandsOpen?'ws-btn-primary':'')} aria-pressed={commandsOpen} onClick={()=>setCommandsOpen(v=>!v)}>Commands</button>
                <button className={"ws-btn ws-btn-sm "+(modelOpen?'ws-btn-primary':'')} data-testid="sketcher-model-explorer" aria-pressed={modelOpen} onClick={()=>setModelOpen(v=>!v)}>Model tree</button>
                <button data-testid="sketcher-readiness-toggle" className={"ws-btn ws-btn-sm "+(readinessOpen?"ws-btn-primary":"")} aria-pressed={readinessOpen} onClick={()=>setReadinessOpen(v=>!v)}>Readiness / results</button><button data-testid="sketcher-engineering-table-toggle" className={"ws-btn ws-btn-sm "+(engineeringOpen?"ws-btn-primary":"")} aria-pressed={engineeringOpen} onClick={()=>setEngineeringOpen(v=>!v)}>Engineering Table</button><button className="ws-btn ws-btn-sm" disabled={readOnly} onClick={undo}>Undo edit</button><button className="ws-btn ws-btn-sm" disabled={readOnly} onClick={redo}>Redo edit</button>
                {!readOnly&&(view==='ISO'||view==='Perspective')&&activeTool==='select'&&<button className={'ws-btn ws-btn-sm '+(gizmoMode?'ws-btn-primary':'')} aria-pressed={gizmoMode} onClick={toggleGizmo}>Move gizmo</button>}
                {gizmoMode&&!hasSelection&&<span className="text-slate-400">Select geometry for the move gizmo.</span>}
                {gizmoMode&&<label className="flex gap-1 items-center"><input type="checkbox" checked={gizmoRigid} onChange={e=>{useSketchStore.setState({transformPreview:null});setGizmoRigid(e.target.checked);}}/>Preserve rigid ports</label>}
                {gizmoPreview&&<><span className="text-sky-300">Δ {gizmoPreview.command.delta.map(v=>v.toFixed(2)).join(', ')} mm · {gizmoPreview.result.moved} nodes</span>{!!gizmoPreview.rigidChanges.length&&<span className="text-amber-200">{gizmoPreview.rigidChanges.length} rigid spans changed</span>}{!!gizmoPreview.supportIds.length&&<span className="text-amber-200">{gizmoPreview.supportIds.length} support locations move</span>}<button className="ws-btn ws-btn-sm ws-btn-primary" onClick={applyGizmo}>Apply gizmo</button><button className="ws-btn ws-btn-sm" onClick={toggleGizmo}>Cancel gizmo</button></>}
                {scope&&<button className="ws-btn ws-btn-sm" onClick={()=>changeScope(null)}>Exit isolation</button>}
                {scope&&<span className="text-amber-200">Drafting opens full model</span>}
                <span className="flex-1"/><label className="flex items-center gap-1" title="Blank retains all editing history">History <input disabled={readOnly} aria-label="History entries limit" className="ws-input w-20" type="number" min="1" step="1" placeholder="All" value={historyDraft} onChange={e=>setHistoryDraft(e.target.value)} onBlur={applyHistoryLimit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label><button className="ws-btn ws-btn-sm" aria-pressed={inspector} onClick={()=>setInspector(v=>!v)}>Properties</button>
            </header>
            <WorkspaceRibbon/>
            {!!modeNotice&&<p role="status" className="text-xs text-amber-300 px-2 py-1">{modeNotice}</p>}
            <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
            <div className={commandsOpen?'flex min-h-0 shrink-0':'hidden'}>{readOnly?<ReadOnlySketcherToolbar/>:<SketcherToolbar />}</div>
            {modelOpen&&<aside className="w-[224px] max-[1100px]:w-[168px] resize-x min-w-[148px] max-w-[40%] shrink-0 overflow-hidden bg-[#0f172a] border-r border-slate-700"><ModelExplorer topologyOverlay={topoOverlay} onTopologyOverlay={v=>{setTopoOverlay(v);if(v)setScope(null);else{setTopoPair(null);setTopoGhost(null);}}} onTopologyGhost={setTopoGhost} onFocusTopology={ids=>{setScope(null);setInspector(true);setTopoOverlay(true);setTopoPair(ids?.length===2?ids:null);setRequest({kind:"selection"});}} issueTarget={issueModelTarget} scope={scope} onSelect={selectBranch} onIsolate={changeScope} onShowAll={()=>changeScope(null)}/></aside>}

            {/* Center CAD Viewport Column: Docked Viewport Bar + Unobstructed Canvas */}
            <div className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden">
                <div className="shrink-0 relative z-30 border-b border-slate-700/80 bg-[#0b1322] px-2 py-1 text-xs text-slate-100">
                    <div className="flex gap-1 flex-wrap items-center" aria-label="Sketcher viewport controls">
                        {readOnly?<span className="ws-btn ws-btn-sm">Project · {projectUp} up</span>:<ProjectFramePanel left sourceFrame={sourceFrame} appliedOrientation={appliedOrientation} onOpenSupportMapper={canMap?()=>setMapperOpen(true):null}/>}
                        {['XY','XZ','YZ','ISO','Perspective'].map(v=><button key={v} data-testid={'sketcher-view-'+v} className={'ws-btn ws-btn-sm '+(v===view?'ws-btn-primary':'')} onClick={()=>chooseView(v)}>{v}</button>)}
                        <label>Node keys <select aria-label="Node keyboard order" className="ws-input py-0.5 px-1" value={nodeOrder} onChange={e=>setNodeOrder(e.target.value)}><option value="NATURAL">Natural ID</option><option value="MODEL">Model order</option></select></label>
                        {!readOnly&&<button className="ws-btn ws-btn-sm" aria-pressed={compactContext} onClick={()=>setCompactContext(v=>!v)}>Compact context</button>}
                        <button className="ws-btn ws-btn-sm" aria-pressed={topoOverlay} onClick={()=>{setTopoOverlay(v=>!v);setScope(null);setTopoPair(null);setTopoGhost(null);}}>Topology overlay</button>
                        <button className="ws-btn ws-btn-sm" data-testid="sketcher-fit-all" onClick={()=>fit('all')}>Fit all</button>
                        <button className="ws-btn ws-btn-sm" data-testid="sketcher-fit-selection" onClick={()=>fit('selection')}>Fit selection</button>
                        <button className={'ws-btn ws-btn-sm '+(boxSelect?'ws-btn-primary':'')} onClick={()=>{useSketchStore.getState().setActiveTool("select");setOrbitMode(false);setBoxSelect(v=>!v);}} data-testid="sketcher-box-select">Box select</button>
                        {(view==='ISO'||view==='Perspective')&&<button data-testid="sketcher-orbit-mode" className={'ws-btn ws-btn-sm '+(orbitMode?'ws-btn-primary':'')} onClick={()=>{setBoxSelect(false);setOrbitMode(v=>!v);}}>Orbit</button>}
                        <button className="ws-btn ws-btn-sm" aria-pressed={selectedOnlyLabels} onClick={()=>setSelectedOnlyLabels(v=>!v)}>{selectedOnlyLabels?'Labels: selected':'Labels: all'}</button>
                        <button className="ws-btn ws-btn-sm" aria-pressed={centreline} title="Schematic display only; engineering geometry unchanged" onClick={()=>setCentreline(v=>!v)}>{centreline?'Display: schematic':'Display: physical'}</button>
                        <label title="Viewport label budget; zero means unlimited" className="flex items-center gap-1">Label limit <input aria-label="Viewport label limit" type="number" min="0" className="ws-input ws-no-spin w-14 py-0.5 px-1" value={labelBudget} onChange={e=>setLabelBudget(e.target.value)} /></label>
                        <label title="Maximum instances per spatial batch; zero uses a single batch" className="flex items-center gap-1">Batch size <input aria-label="Viewport spatial batch size" type="number" min="0" step="1" className="ws-input ws-no-spin w-16 py-0.5 px-1" value={chunkSize} onChange={e=>setChunkSize(e.target.value)}/></label>
                        <label className="flex items-center gap-1">Plane offset (mm) <input disabled={readOnly} data-testid="sketcher-plane-offset" className="ws-input ws-no-spin w-20 py-0.5 px-1" value={elevationText} onChange={e=>setElevationText(e.target.value)} onBlur={setElevation} onKeyDown={e=>{if(e.key==='Enter')setElevation();}}/></label>
                        <button className="ws-btn ws-btn-sm" onClick={planeAtSelection} disabled={!selectedNodeId&&!selectedSegmentId}>Plane at selection</button>
                        <button type="button" data-testid="sketcher-display-settings-toggle" className={'ws-btn ws-btn-sm '+(displaySettingsOpen?'ws-btn-primary':'')} aria-expanded={displaySettingsOpen} onClick={()=>setDisplaySettingsOpen(!displaySettingsOpen)}>Display options</button>
                    </div>
                    {displaySettingsOpen&&<div className="absolute right-2 top-full mt-1 z-40 shadow-2xl"><SketcherDisplaySettingsPanel/></div>}
                </div>

            {/* Main 3D Canvas */}
            <div ref={host} className="flex-1 min-w-0 min-h-0 relative overflow-hidden" onContextMenuCapture={onViewportContextCapture} onContextMenu={e=>{e.preventDefault();if(e.target.tagName==="CANVAS")setMenu(old=>old??{kind:"background",x:Math.max(0,Math.min(e.clientX-host.current.getBoundingClientRect().left,host.current.clientWidth-180)),y:Math.max(0,Math.min(e.clientY-host.current.getBoundingClientRect().top,host.current.clientHeight-180))});}} onPointerDownCapture={onViewportPointerDown} onPointerMoveCapture={onViewportPointerMove} onPointerUpCapture={onViewportPointerUp} onPointerCancelCapture={()=>{rightDownRef.current=null;setMenu(null);}}>

                {boxSelect&&<button className="absolute right-3 top-3 z-20 ws-btn ws-btn-sm ws-btn-primary" onClick={()=>setBoxSelect(false)}>Cancel box selection (Esc)</button>}
                {/* Import Warnings UI Toast */}
                {!boxSelect && importWarnings.length > 0 && (
                    <div
                        className="absolute top-3 right-3 z-20 rounded-md bg-red-950/90 border border-red-500/70 px-3 py-1.5 text-red-100 text-xs font-semibold cursor-pointer"
                        onClick={() => clearWarnings()}
                    >
                        Import Warnings: {importWarnings.length} (Click to clear)
                    </div>
                )}

                {!boxSelect && showTopologyDiagnostics && (
                    <div className="absolute bottom-10 left-3 z-20 max-w-[calc(100%-24px)]">
                        <TopologyDiagnosticsPanel
                            diagnostics={topologyDiagnostics}
                            lastCommand={lastDraftingCommand}
                            summary={topologyValidationSummary}
                            onClose={() => setShowTopologyDiagnostics(false)}
                        />
                    </div>
                )}

                <ErrorBoundary>
                    <Canvas events={safeCanvasEvents} frameloop="demand" tabIndex={0} data-testid="sketcher-main-canvas" style={{ cursor: activeTool !== 'select' || boxSelect ? 'crosshair' : orbitActive ? 'grab' : 'default' }}>
                        <SketchViewportCamera view={view} request={request} selectionMode={boxSelect} orbitMode={orbitActive} branchId={scope}/><ViewportWitness/><ViewportPickBridge branchId={scope} isAltHeld={isAltHeld} disabled={nativePeakFocus||boxSelect}/><VectorViewportBridge view={view} branchId={scope} resultOverlay={resultOverlay} resultView={resultView}/><ContextProjection overlayRef={contextOverlay} compact={compactContext} ghost={catalogueGhost}/>
                        <MarqueeSelection enabled={!nativePeakFocus&&boxSelect} onComplete={finishBox} branchId={scope}/>
                        <DynamicGrid workingPlane={workingPlane} />
                        {!nativePeakFocus&&!boxSelect&&<InteractivePlane isAltHeld={isAltHeld} branchId={scope} />}
                        <GraphRenderer is3D={!centreline&&(view==='ISO'||view==='Perspective')} editable={!nativePeakFocus&&!boxSelect} onContext={openMenu} selectedOnlyLabels={selectedOnlyLabels} resultOverlay={resultOverlay} resultView={resultView} labelBudget={labelBudget===''?0:Number(labelBudget)} branchId={scope} chunkSize={Number(chunkSize)}/>
                        <SketchSourceRestraintOverlay/><NativePeakReviewMarker focus={nativePeakFocus}/>
                        <TransformGhost/><TopoFixOverlay enabled={topoOverlay&&!scope&&!nativePeakFocus} pairIds={topoPair} repairWitness={topoGhost}/>
                        {!nativePeakFocus&&!boxSelect&&<FittingPlacementGhost preview={branchGhost??catalogueGhost}/>}
                        {!nativePeakFocus&&gizmoActive&&<SelectionMoveGizmo preserveRigid={gizmoRigid}/>}
                    </Canvas>
                </ErrorBoundary>
                {hoveredEntity&&hoverPointer&&!boxSelect&&!gizmoReadout&&(
                    <div
                        data-testid="sketcher-hover-tooltip"
                        className="absolute z-30 rounded bg-slate-950/95 border border-sky-500/70 px-2 py-1 text-[11px] font-mono text-sky-100 shadow-lg whitespace-nowrap"
                        style={{
                            pointerEvents: 'none',
                            left: Math.min(Math.max(8, (hoverPointer.x ?? 0) + 14), Math.max(8, (host.current?.clientWidth || 600) - 260)),
                            top: Math.max(8, (hoverPointer.y ?? 0) - 34),
                        }}
                    >
                        <div className="font-semibold">{hoveredEntity.label}</div>
                        {hoveredEntity.detail&&<div className="text-[10px] text-slate-300">{hoveredEntity.detail}</div>}
                    </div>
                )}
                {gizmoReadout&&(
                    <div
                        data-testid="sketcher-gizmo-readout"
                        className="absolute top-3 left-1/2 -translate-x-1/2 z-30 rounded bg-slate-950/95 border border-amber-400/80 px-3 py-1 text-xs font-mono text-amber-100 shadow-lg whitespace-nowrap"
                        style={{ pointerEvents: 'none' }}
                    >
                        Move Delta: dX {gizmoReadout.delta[0].toFixed(1)} · dY {gizmoReadout.delta[1].toFixed(1)} · dZ {gizmoReadout.delta[2].toFixed(1)} mm · {gizmoReadout.moved} node(s){gizmoReadout.supportCount?` · ${gizmoReadout.supportCount} support(s)`:''}
                    </div>
                )}
                {!nativePeakFocus&&!readOnly&&!boxSelect&&<DraftingHUD/>}
                {!nativePeakFocus&&!readOnly&&!boxSelect&&!gizmoReadout&&<ContextActions key={String(compactContext)} overlayRef={contextOverlay} inspect={inspectContext} compact={compactContext} onGhost={setCatalogueGhost}/>}
                {menu&&<div role="menu" data-testid="sketcher-context-menu" className="absolute z-40 rounded border border-slate-600 bg-slate-900 p-1 shadow-xl text-xs w-44" style={{left:menu.x,top:menu.y}} onPointerDown={e=>e.stopPropagation()}>
                    <div className="text-slate-400 px-2 py-1">{menu.kind==='node'?'Node':menu.kind==='segment'?'Pipe / component':'Workspace'}</div>
                    {(menu.kind==='node'?[['Show properties',()=>{setInspector(true);useSketchStore.getState().setActiveTool('select');}],['Fit physical elbow',async()=>{const s=useSketchStore.getState();const res=await applyPhysicalElbowAtNode(useSketchStore,s.selectedNodeId);useSketchViewportStore.getState().setToolMessage(res.message);}],['Convert to bend',()=>useSketchStore.getState().convertSelectedToBend()],['Convert to tee',()=>useSketchStore.getState().convertSelectedToTee()],['Delete node',()=>useSketchStore.getState().deleteNode(useSketchStore.getState().selectedNodeId)]]:menu.kind==='segment'?[['Show properties',()=>{setInspector(true);useSketchStore.getState().setActiveTool('select');}],['Fit selection',()=>fit('selection')],...(canSplitContext?[['Insert connection point here',insertAtContext]]:[]),['Draw pipe',()=>useSketchStore.getState().setActiveTool('draw_pipe')]]:[['Draw pipe',()=>useSketchStore.getState().setActiveTool('draw_pipe')],['Fit all',()=>fit('all')],['Box select',()=>{setOrbitMode(false);setBoxSelect(true)}],['Undo',undo],['Redo',redo]]).filter(([label])=>!readOnly||['Show properties','Fit selection','Fit all','Box select'].includes(label)).map(([label,fn])=><button key={label} role="menuitem" className="block text-left text-slate-100 w-full rounded px-2 py-1.5 hover:bg-slate-700" onClick={()=>invoke(fn)}>{label}</button>)}
                </div>}
                <div className="absolute bottom-2 left-2 right-2 z-20 flex flex-wrap items-center justify-between gap-2 text-xs rounded bg-slate-900/90 border border-slate-700 px-2 py-1 text-slate-200" data-testid="sketcher-view-hud" style={{pointerEvents:"none"}}>
                    <span>{view} · Plane {workingPlane} · Gravity −{projectUp} · {activeTool.replaceAll('_',' ')} · {nodeCount} nodes / {segmentCount} segments · {selectedItems.nodes.length+selectedItems.segments.length+(selectedNodeId||selectedSegmentId?1:0)} selected{boxSelect?' · Drag right for window, left for crossing':orbitActive?' · Drag to orbit':' · Right-drag or Space to orbit · Middle drag to pan · Wheel to zoom'}</span>
                    <span className="font-mono text-[11px] text-sky-300">{measureStart&&measureEnd?`Measure: ${Math.hypot(measureEnd[0]-measureStart[0],measureEnd[1]-measureStart[1],measureEnd[2]-measureStart[2]).toFixed(1)} mm`:lastToolMessage?lastToolMessage:cursorWorld?`Cursor (${Math.round(cursorWorld[0])}, ${Math.round(cursorWorld[1])}, ${Math.round(cursorWorld[2])}) mm`:''}</span>
                </div>
            </div>
            </div>

            {/* Right Dock: 3D Verification Preview + Node/Segment Properties (Zero PiP Overlap) */}
            {!readOnly&&mapperOpen&&<SupportMapperPanel issueTarget={mapperIssue} onClose={()=>{setMapperOpen(false);setMapperIssue(null);}} onLocate={id=>{
              if(scope)setScope(null);
              useSketchStore.setState({activeTool:'select',selectedNodeId:id,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},snapNodeId:null});
              setRequest({kind:'support',nodeId:id});
            }}/>}
            <aside className={(inspector&&!mapperOpen?'flex':'hidden')+" w-[332px] xl:w-[356px] max-[1100px]:w-[248px] min-w-[200px] max-w-[42%] resize-x shrink-0 flex-col min-h-0 bg-[#0f172a] border-l border-slate-700/90 overflow-hidden"}>
                <div className="flex items-center gap-1 border-b border-slate-700/90 bg-[#091020] px-2 py-1.5 shrink-0">
                    <button type="button" data-testid="sketcher-dock-tab-inspector" className={'ws-btn ws-btn-sm flex-1 '+(rightDockTab==='inspector'?'ws-btn-primary':'')} onClick={()=>setRightDockTab('inspector')}>Properties</button>
                    <button type="button" data-testid="sketcher-dock-tab-elements" className={'ws-btn ws-btn-sm flex-1 '+(rightDockTab==='elements'?'ws-btn-primary':'')} onClick={()=>setRightDockTab('elements')}>Elements</button>
                </div>
                {rightDockTab==='elements'?(
                    <div className="flex-1 min-h-0 overflow-y-auto p-2 custom-scrollbar">
                        <ElementListingPanel/>
                    </div>
                ):(
                <>
                {/* Collapsible 3D Verification View */}
                <div className="border-b border-slate-700/90 shrink-0 bg-[#091020]">
                    <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setPreview3DOpen((prev) => !prev)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setPreview3DOpen((prev) => !prev);
                            }
                        }}
                        className="ws-card-header cursor-pointer select-none"
                    >
                        <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-sky-300 font-bold">
                            <Box size={13} aria-hidden="true" />
                            <span>3D Verification View</span>
                        </span>
                        {preview3DOpen ? <ChevronUp size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
                    </div>
                    {inspector && preview3DOpen && (
                        <div className="h-[196px] w-full relative bg-[#020617]">
                            <ErrorBoundary>
                                <Canvas events={safeCanvasEvents} frameloop="demand">
                                    <SketchViewportCamera view="Perspective" request={null} preview branchId={scope}/>
                                    <ambientLight intensity={0.5} />
                                    <directionalLight position={[10, 10, 5]} intensity={1} />
                                    <GraphRenderer is3D={true} editable={false} selectedOnlyLabels={true} branchId={scope} chunkSize={Number(chunkSize)} />
                                </Canvas>
                            </ErrorBoundary>
                        </div>
                    )}
                </div>

                {/* Scrollable Selection Inspector */}
                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 custom-scrollbar"><fieldset disabled={readOnly} aria-label={readOnly?'Read-only entity properties':'Entity properties'} className="space-y-3 min-w-0">
                    {hasSelection&&<div className="ws-card p-2 space-y-1 text-xs"><div className="font-semibold text-slate-200">Selection editing</div><GroupTranslationPanel/></div>}
                    <NodeEditorPanel />
                    <BulkSegmentEditor />
                    <SegmentEditorPanel />
                    {(!compactContext||readOnly)&&<CataloguePanel onGhost={setCatalogueGhost}/>}
                    <BranchGeneratorPanel intent={branchIntent} onGhost={setBranchGhost}/>
                    {!hasSelection && (
                        <div className="ws-card">
                            <div className="ws-card-header">
                                <span className="flex items-center gap-1.5 text-slate-300">
                                    <Sliders size={13} className="text-slate-400" aria-hidden="true" />
                                    <span>Selection Inspector</span>
                                </span>
                            </div>
                            <div className="p-3 text-xs text-slate-400 leading-relaxed">
                                Select a node or pipe segment in the model viewport to edit coordinates, supports, pipe schedule, or Master DB components.
                            </div>
                        </div>
                    )}
                    </fieldset>
                </div>
                </>
                )}
            </aside>
            </div>
            {readinessOpen&&<ReadinessTray peakFocused={!!nativePeakFocus} onPeakFocus={focusNativePeak} overlay={resultOverlay} setOverlay={setResultOverlay} resultView={resultView} setResultView={setResultView} onIssueOwner={openIssueOwner} onFocus={kind=>{if(scope)setScope(null);setInspector(true);fit(kind);}}/>}
            {engineeringOpen&&<EngineeringTable issueTarget={issueTableTarget} onFocus={()=>{if(scope)setScope(null);setInspector(true);fit("selection");}}/>}
        </div>
    );
};

export default SketcherTab;

function SketchSourceRestraintOverlay(){
 const id=useSketchStore(s=>s.selectedNodeId),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments);
 const up=useAppStore(s=>s.projectFrame.upAxis);
 return id?<SourceRestraintGlyph id={id} nodes={nodes} segments={segments} verticalAxis={up}/>:null;
}
