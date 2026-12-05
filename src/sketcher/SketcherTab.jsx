import React, { useEffect, useState } from 'react';
import { useAppStore } from '../store/appStore';
import { useSketchStore } from './SketcherStore';
import { Canvas } from '@react-three/fiber';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { OrthographicCamera, PerspectiveCamera, OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  Activity,
  ArrowRight,
  Box,
  ChevronDown,
  ChevronUp,
  DownloadCloud,
  Eye,
  EyeOff,
  FileJson,
  Focus,
  FolderOpen,
  MousePointer2,
  PenTool,
  Repeat,
  Save,
  Sliders,
  Trash2,
  Triangle,
  Type,
  UploadCloud,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import NodeEditorPanel from './NodeEditorPanel';
import SegmentEditorPanel from './SegmentEditorPanel';
import SketcherAnnotations from './SketcherAnnotations';
import MarqueeSelection from './MarqueeSelection';
import { DynamicGrid } from './DynamicGrid';
import { DraggableNode } from './DraggableNode';
import { canonicalToSimplified2D } from '../core/geometry/adapters/canonicalToSimplified2D';
import { useAnalysisStore } from '../3d-analysis';
import { useExtendedStore } from '../calc-extended/store/useExtendedStore';
import TopologyDiagnosticsPanel from './TopologyDiagnosticsPanel';

const SketcherToolbar = () => {
    const {
    activeTool,
    setActiveTool,
    workingPlane,
    setWorkingPlane,
    importFromComponents,
    importFromCanonicalGeometry,
    exportToComponents,
    exportToCanonicalGeometry,
    clearSketch,
    exportSketch,
    importSketch,
    selectedSegmentId,
    applyMasterDbComponentToSegment,
    splitInsertMasterDbComponentIntoSegment,
    componentPlacementRatio,
    setComponentPlacementRatio,
} = useSketchStore();
    const appComponents = useAppStore(s => s.components);
    const canonicalGeometry = useAppStore(s => s.canonicalGeometry);
    const setViewerSketchGeometry = useAppStore(s => s.setViewerSketchGeometry);
    const setSketcherGeometry = useAppStore(s => s.setSketcherGeometry);
    const setSimplifiedGeometry = useAppStore(s => s.setSimplifiedGeometry);
    const setAnalysisPayload = useAppStore(s => s.setAnalysisPayload);
    const setActiveTab = useAppStore(s => s.setActiveTab);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        if (window.__SIMPLIFIED_ANALYSIS_E2E__) {
            window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__ = useSketchStore;
        }

        return () => {
            if (window.__SIMPLIFIED_ANALYSIS_E2E__) {
                delete window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__;
            }
        };
    }, []);

    const handleImport = () => {
        if (canonicalGeometry?.valid === false) {
            const error = canonicalGeometry.diagnostics?.find(({ severity }) => severity === 'error');
            alert(error?.message || 'No valid canonical pipe geometry is available in 3D Viewer.');
            return;
        }
        if (canonicalGeometry?.segments?.length) {
            importFromCanonicalGeometry(canonicalGeometry);
            return;
        }
        if (appComponents.length === 0) {
            alert("No geometry in 3D Viewer to import.");
            return;
        }
        importFromComponents(appComponents);
    };

    const handleSync = () => {
        const canonical = exportToCanonicalGeometry();
        const newComps = exportToComponents();
        if (!canonical.segments.length) {
            alert("Graph is empty, nothing to sync.");
            return;
        }
        const displayIds = new Set(newComps.map(({ id }) => id));
        if (!canonical.valid || displayIds.size !== newComps.length || canonical.segments.some(({ id }) => !displayIds.has(id))) {
            const error = canonical.diagnostics?.find(({ severity }) => severity === 'error');
            alert(error?.message || 'Some sketch segments cannot be displayed in 3D Viewer. Check the sketch geometry.');
            return;
        }
        setViewerSketchGeometry(newComps, canonical);
        alert("Successfully synchronized Sketcher graph to canonical geometry and 3D Viewer!");
        setActiveTab('home');
    };

    const handleAnalyze2D = () => {
        const canonical = exportToCanonicalGeometry();
        if (!canonical.segments.length) {
            alert("Graph is empty, nothing to analyze.");
            return;
        }
        const simplifiedPayload = canonicalToSimplified2D(canonical, { source: 'sketcher', plane: workingPlane });
        setSketcherGeometry(canonical);
        setSimplifiedGeometry(simplifiedPayload);
        setAnalysisPayload({ ...simplifiedPayload, sourceGeometry: canonical, designTemperature_F: useSketchStore.getState().designTemperature });
        useExtendedStore.getState().setActiveSubTab('2d');
        setActiveTab('simpAnalysis');
    };


    const handlePushTo3DSimplified = () => {
        const { nodes, segments, designTemperature } = useSketchStore.getState();

        if (Object.keys(nodes || {}).length === 0 || !segments?.length) {
            alert('Sketch is empty — draw at least one pipe segment before pushing.');
            return;
        }

        setSketcherGeometry(exportToCanonicalGeometry());
        useAnalysisStore.getState().importFromSketcher(nodes, segments, { designTemperature });
        setActiveTab('3d-analysis');
    };

    const handleInsertMasterComponent = (masterDbRowId) => {
        if (!selectedSegmentId) {
            alert('Select a pipe segment before inserting a component.');
            return;
        }

        const result = applyMasterDbComponentToSegment(selectedSegmentId, masterDbRowId);

        if (!result?.ok) {
            alert(result?.diagnostic?.message || 'Failed to insert component from Master DB.');
        }
    };

    const handlePlaceMasterComponent = (masterDbRowId) => {
        if (!selectedSegmentId) {
            alert('Select a pipe segment before placing a component.');
            return;
        }

        const result = splitInsertMasterDbComponentIntoSegment(selectedSegmentId, masterDbRowId, {
            placementRatio: componentPlacementRatio / 100,
            minimumPipeStub_mm: 1,
        });

        if (!result?.ok) {
            alert(result?.diagnostic?.message || 'Failed to place component from Master DB.');
        }
    };

    const toolBtn = (active) =>
        `ws-btn ws-btn-sm w-full justify-start ${active ? 'ws-btn-primary' : ''}`;

    const compactBtn = 'ws-btn ws-btn-sm w-full justify-center text-[11px] px-1.5 py-1';

    return (
        <aside
          className="w-[196px] shrink-0 bg-[#0f172a] border-r border-slate-700/90 flex flex-col p-2 gap-1.5 overflow-y-auto min-h-0 custom-scrollbar text-xs"
        >
            <button type="button" title="Select / Edit" className={toolBtn(activeTool === 'select')} onClick={() => setActiveTool('select')}>
                <MousePointer2 size={14} aria-hidden="true" />
                <span>Select / Edit</span>
            </button>
            <button type="button" title="Draw Pipe" className={toolBtn(activeTool === 'draw_pipe')} onClick={() => setActiveTool('draw_pipe')}>
                <PenTool size={14} aria-hidden="true" />
                <span>Draw Pipe</span>
            </button>
            <button type="button" title="Place Anchor" className={toolBtn(activeTool === 'add_node')} onClick={() => setActiveTool('add_node')}>
                <Triangle size={14} aria-hidden="true" />
                <span>Place Anchor</span>
            </button>

            <button type="button" title="Working Plane" className={toolBtn(false)} onClick={() => {
                let next = 'XY';
                if (workingPlane === 'XY') next = 'XZ';
                else if (workingPlane === 'XZ') next = 'YZ';
                setWorkingPlane(next);
            }}>
                <span className="font-bold text-sky-300">Plane: {workingPlane}</span>
            </button>

            <div className="h-px bg-slate-800 my-0.5 shrink-0" />

            {/* View & Annotation Toggles */}
            <div className="flex flex-col gap-1 w-full">
                <span className="text-[10px] font-bold tracking-wider uppercase text-slate-400">Annotations</span>

                <div className="grid grid-cols-2 gap-1">
                    <button type="button" title="Toggle Node Labels" className={`ws-btn ws-btn-sm justify-start px-2 ${useSketchStore(s => s.showNodeLabels) ? 'ws-btn-primary' : ''}`} onClick={() => useSketchStore.getState().toggleNodeLabels()}>
                        {useSketchStore(s => s.showNodeLabels) ? <Eye size={12} /> : <EyeOff size={12} className="text-slate-400" />}
                        <span>Nodes</span>
                    </button>

                    <button type="button" title="Toggle Length Labels" className={`ws-btn ws-btn-sm justify-start px-2 ${useSketchStore(s => s.showLengthLabels) ? 'ws-btn-primary' : ''}`} onClick={() => useSketchStore.getState().toggleLengthLabels()}>
                        {useSketchStore(s => s.showLengthLabels) ? <Eye size={12} /> : <EyeOff size={12} className="text-slate-400" />}
                        <span>Lengths</span>
                    </button>
                </div>

                <div className="grid grid-cols-2 gap-1">
                    <button type="button" title="Increase Font Size" className={compactBtn} onClick={() => useSketchStore.getState().setAnnotationScale(useSketchStore.getState().annotationScale * 1.2)}>
                        <Type size={12} /> <ZoomIn size={11} />
                    </button>
                    <button type="button" title="Decrease Font Size" className={compactBtn} onClick={() => useSketchStore.getState().setAnnotationScale(useSketchStore.getState().annotationScale / 1.2)}>
                        <Type size={12} /> <ZoomOut size={11} />
                    </button>
                </div>
            </div>

            <div className="h-px bg-slate-800 my-0.5 shrink-0" />

            <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-[11px] text-slate-300">Design Temp (°F)</span>
                <input
                    type="number"
                    step="10"
                    className="ws-input w-16 py-1 px-1.5 font-mono text-[11px]"
                    value={useSketchStore(s => s.designTemperature)}
                    onChange={(e) => useSketchStore.getState().setDesignTemperature(Number(e.target.value))}
                />
            </div>

            <div className="h-px bg-slate-800 my-0.5 shrink-0" />

            <div className="grid grid-cols-2 gap-1 w-full">
                <button type="button" title="Auto Center" className={compactBtn} onClick={() => useSketchStore.getState().triggerAutoCenter()}>
                    <Focus size={13} className="text-amber-400" />
                    <span>Center</span>
                </button>
                <button type="button" title="Clear Sketch" className={compactBtn} onClick={() => { if(window.confirm('Clear sketch?')) clearSketch(); }}>
                    <Trash2 size={13} className="text-red-400" />
                    <span>Clear</span>
                </button>
                <button type="button" title="Save Sketch to JSON" className={compactBtn} onClick={() => exportSketch()}>
                    <Save size={13} className="text-sky-400" />
                    <span>Save</span>
                </button>
                <label title="Load Sketch from JSON" className={`${compactBtn} cursor-pointer`}>
                    <FolderOpen size={13} className="text-violet-400" />
                    <span>Load</span>
                    <input type="file" accept=".json" className="hidden" onChange={(e) => {
                        const file = e.target.files[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = (evt) => importSketch(evt.target.result);
                        reader.readAsText(file);
                        e.target.value = '';
                    }} />
                </label>
            </div>

            <div className="flex flex-col gap-1 w-full">
                <button type="button" title="Pull from 3D Viewer" className={toolBtn(false)} onClick={handleImport}>
                    <DownloadCloud size={14} className="text-emerald-400" />
                    <span>Import 3D</span>
                </button>
                <button type="button" title="Send Sketcher graph to Simplified 2D" className={toolBtn(false)} onClick={handleAnalyze2D}>
                    <ArrowRight size={14} className="text-amber-400" />
                    <span>Analyze 2D</span>
                </button>
                <button
                    type="button"
                    data-testid="sketcher-push-to-3d-simplified"
                    title="Push sketch to 3D Simplified Calculation"
                    className="ws-btn ws-btn-sm ws-btn-primary w-full justify-start"
                    onClick={handlePushTo3DSimplified}
                >
                    <Activity size={14} aria-hidden="true" />
                    <span>Push 3D Calc</span>
                </button>
                <button type="button" title="Sync to 3D Viewer" className={toolBtn(false)} onClick={handleSync}>
                    <UploadCloud size={14} className="text-sky-400" />
                    <span>Sync 3D</span>
                </button>
            </div>

            <div className="h-px bg-slate-800 my-0.5 shrink-0" />

            <div className="flex flex-col gap-1 w-full">
                <span className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
                    Insert Component
                </span>
                <div className="grid grid-cols-2 gap-1">
                    <button
                        type="button"
                        data-testid="sketcher-insert-component-valve"
                        title="Insert valve data from Master DB onto selected segment"
                        className={compactBtn}
                        onClick={() => handleInsertMasterComponent('MDB-VALVE-4IN-150-CS-001')}
                    >
                        Insert Valve
                    </button>
                    <button
                        type="button"
                        data-testid="sketcher-insert-component-flange"
                        title="Insert flange data from Master DB onto selected segment"
                        className={compactBtn}
                        onClick={() => handleInsertMasterComponent('MDB-FLANGE-4IN-150-CS-001')}
                    >
                        Insert Flange
                    </button>
                </div>
                <button
                    type="button"
                    data-testid="sketcher-insert-component-vfv"
                    title="Insert flange-valve-flange assembly data from Master DB onto selected segment"
                    className={compactBtn}
                    onClick={() => handleInsertMasterComponent('MDB-VFV-4IN-150-CS-001')}
                >
                    Insert F-V-F
                </button>

                <div className="flex items-center justify-between gap-1 mt-1">
                    <span className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
                        Place / Split
                    </span>
                    <label className="flex items-center gap-1 text-[10px] text-slate-300">
                        <span>Component position %</span>
                        <input
                            data-testid="sketcher-component-placement-ratio"
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            value={componentPlacementRatio}
                            onChange={(e) => setComponentPlacementRatio(Number(e.target.value))}
                            className="ws-input w-11 py-0.5 px-1 font-mono text-[10px]"
                        />
                    </label>
                </div>

                <div className="grid grid-cols-2 gap-1">
                    <button
                        type="button"
                        data-testid="sketcher-place-component-valve"
                        title="Split selected pipe and place valve from Master DB"
                        className={compactBtn}
                        onClick={() => handlePlaceMasterComponent('MDB-VALVE-4IN-150-CS-001')}
                    >
                        Place Valve
                    </button>
                    <button
                        type="button"
                        data-testid="sketcher-place-component-flange"
                        title="Split selected pipe and place flange from Master DB"
                        className={compactBtn}
                        onClick={() => handlePlaceMasterComponent('MDB-FLANGE-4IN-150-CS-001')}
                    >
                        Place Flange
                    </button>
                </div>
                <button
                    type="button"
                    data-testid="sketcher-place-component-vfv"
                    title="Split selected pipe and place flange-valve-flange assembly from Master DB"
                    className={compactBtn}
                    onClick={() => handlePlaceMasterComponent('MDB-VFV-4IN-150-CS-001')}
                >
                    Place F-V-F
                </button>
            </div>

            <div className="h-px bg-slate-800 my-0.5 shrink-0" />

            <div className="flex flex-col gap-1 w-full">
                <span className="text-[10px] font-bold tracking-wider uppercase text-slate-400">Drafting Commands</span>
                <div className="grid grid-cols-2 gap-1">
                    <button type="button" data-testid="sketcher-convert-bend" title="Convert to Bend" className={compactBtn} onClick={() => useSketchStore.getState().convertSelectedToBend()}>
                        Convert Bend
                    </button>
                    <button type="button" data-testid="sketcher-convert-tee" title="Convert to Tee" className={compactBtn} onClick={() => useSketchStore.getState().convertSelectedToTee()}>
                        Convert Tee
                    </button>
                    <button type="button" data-testid="sketcher-convert-olet" title="Convert to Olet" className={compactBtn} onClick={() => useSketchStore.getState().convertSelectedToOlet()}>
                        Convert Olet
                    </button>
                    <button type="button" data-testid="sketcher-auto-connect" title="Auto Connect" className={compactBtn} onClick={() => useSketchStore.getState().autoConnectPipes()}>
                        Auto Connect
                    </button>
                </div>
                <button type="button" data-testid="sketcher-validate-topology" title="Validate Topology" className={compactBtn} onClick={() => useSketchStore.getState().validateTopology()}>
                    Validate
                </button>
            </div>

            <div className="h-px bg-slate-800 my-0.5 shrink-0" />

            <div className="flex flex-col gap-1 w-full">
                <span className="text-[10px] font-bold tracking-wider uppercase text-slate-400">PCFX Import/Export</span>
                <div className="grid grid-cols-2 gap-1">
                    <button type="button" data-testid="sketcher-export-pcfx" title="Export PCFX" className={compactBtn} onClick={() => useSketchStore.getState().exportToPCFXFile()}>
                        <FileJson size={12} />
                        <span>Export</span>
                    </button>
                    <button type="button" data-testid="sketcher-import-pcfx" title="Import PCFX" className={compactBtn} onClick={() => document.getElementById('pcfx-file-input')?.click()}>
                        <FileJson size={12} />
                        <span>Import</span>
                    </button>
                </div>
                <input id="pcfx-file-input" data-testid="sketcher-import-pcfx-input" type="file" accept=".json,.pcfx,.pcfx.json,application/json" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { const text = await file.text(); useSketchStore.getState().importFromPCFXText(text); e.target.value = ''; } }} />
                <button type="button" data-testid="sketcher-roundtrip-pcfx" title="Roundtrip Check" className={compactBtn} onClick={() => useSketchStore.getState().runPCFXRoundtripCheck()}>
                    <Repeat size={12} />
                    <span>Roundtrip Check</span>
                </button>
            </div>
        </aside>
    );
};

// Interactive Plane for catching clicks in 2D View
const InteractivePlane = ({ isAltHeld }) => {
    const { activeTool, workingPlane, setDraftingState, draftingState, createNode, createSegment, resolve3DPoint, snapNodeId, nodes } = useSketchStore();
    
    // Adjust invisible plane rotation and position based on working plane and Alt state
    let rotation = [0, 0, 0];
    let position = [0, 0, 0];
    const isDrawingAndAlt = draftingState.isDrawing && isAltHeld && draftingState.startNodeId && nodes[draftingState.startNodeId];

    // DO NOT rotate the plane when Alt is held.
    // The OrthographicCamera rays are parallel to the depth axis.
    // Rotating the plane 90 degrees makes it edge-on, meaning the rays never intersect it.
    // We must keep the plane facing the camera, and map the mouse's in-plane movement to the depth axis instead.

    // Standard in-plane rotations
    if (workingPlane === 'XZ') rotation = [-Math.PI/2, 0, 0];
    if (workingPlane === 'YZ') rotation = [0, Math.PI/2, 0];

    const handlePointerMove = (e) => {
        if (draftingState.isDrawing) {
            let targetPoint = e.point;

            if (isDrawingAndAlt) {
                 // Alt Key Out-of-Plane Locking
                 // Since the plane is NOT rotated, e.point gives us movement in the current viewing plane.
                 // We take the cursor's movement in the screen Y axis (or X axis depending on the view)
                 // and apply that exact distance to the depth axis instead.
                 const startVec = new THREE.Vector3(...nodes[draftingState.startNodeId].pos);

                 if (workingPlane === 'XY') {
                     // Use the cursor's Y position in the XY plane to dictate Z depth
                     // e.point.y - startVec.y gives us the drag distance.
                     targetPoint = new THREE.Vector3(startVec.x, startVec.y, startVec.z + (e.point.y - startVec.y));
                 } else if (workingPlane === 'XZ') {
                     // Cursor's Z position (which maps to screen Y in the top-down XZ view) dictates Y height
                     targetPoint = new THREE.Vector3(startVec.x, startVec.y + (e.point.z - startVec.z), startVec.z);
                 } else if (workingPlane === 'YZ') {
                     // Cursor's Z position dictates X depth
                     targetPoint = new THREE.Vector3(startVec.x + (e.point.z - startVec.z), startVec.y, startVec.z);
                 }
            } else if (e.shiftKey && draftingState.startNodeId && nodes[draftingState.startNodeId]) {
                 // Orthogonal locking with Shift key
                const startPos = nodes[draftingState.startNodeId].pos;
                // e.point is natively mapped to the rotated plane.
                // Depending on the working plane, we align the moving point to the X or Y of the e.point,
                // but we map back to the global coordinate depending on which axis the difference is greater.
                // e.point represents intersection on the Three.js global axis.
                const startVec = new THREE.Vector3(...startPos);

                const diffX = Math.abs(e.point.x - startVec.x);
                const diffY = Math.abs(e.point.y - startVec.y);
                const diffZ = Math.abs(e.point.z - startVec.z);

                if (workingPlane === 'XY') {
                    targetPoint = diffX > diffY
                        ? new THREE.Vector3(e.point.x, startVec.y, startVec.z)
                        : new THREE.Vector3(startVec.x, e.point.y, startVec.z);
                } else if (workingPlane === 'XZ') {
                    targetPoint = diffX > diffZ
                        ? new THREE.Vector3(e.point.x, startVec.y, startVec.z)
                        : new THREE.Vector3(startVec.x, startVec.y, e.point.z);
                } else if (workingPlane === 'YZ') {
                    targetPoint = diffY > diffZ
                        ? new THREE.Vector3(startVec.x, e.point.y, startVec.z)
                        : new THREE.Vector3(startVec.x, startVec.y, e.point.z);
                }
            }

            // If snapped, use the exact node position for phantom visual, else use plane pos
            if (snapNodeId && nodes[snapNodeId] && !e.shiftKey) { // OSNAP overrides shift lock ideally, or shift disables osnap. Let's say OSNAP takes precedence if close, but shift disables it here.
                const n = nodes[snapNodeId];
                setDraftingState({ currentPos: new THREE.Vector3(...n.pos) });
            } else {
                setDraftingState({ currentPos: targetPoint });
            }
        }
    };

    const handleClick = (e) => {
        e.stopPropagation();
        useSketchStore.getState().handleInteractionClick(e.point, snapNodeId, e.shiftKey, isAltHeld);
    };

    // Right click or Escape to cancel drawing
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape' && draftingState.isDrawing) {
                setDraftingState({ isDrawing: false, startNodeId: null, currentPos: null });
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [draftingState.isDrawing, setDraftingState]);

    return (
        <mesh 
            position={position}
            rotation={rotation} 
            visible={false} 
            onPointerMove={handlePointerMove}
            onClick={handleClick}
            onContextMenu={(e) => {
                e.stopPropagation();
                if (draftingState.isDrawing) {
                    setDraftingState({ isDrawing: false, startNodeId: null, currentPos: null });
                }
            }}
        >
            <planeGeometry args={[100000, 100000]} />
            <meshBasicMaterial side={THREE.DoubleSide} />
        </mesh>
    );
};

// AutoCenter bounds for the 3D Verification View
// AutoCenter bounds for the 2D View
const MainViewAutoCenter = ({ isAltHeld }) => {
    const { camera, controls } = useThree();
    const nodes = useSketchStore(s => s.nodes);
    const autoCenterTrigger = useSketchStore(s => s.autoCenterTrigger);
    const workingPlane = useSketchStore(s => s.workingPlane);

    // Auto-centering effect
    useEffect(() => {
        if (autoCenterTrigger === 0) return;

        const nodeValues = Object.values(nodes);
        if (nodeValues.length === 0) {
            camera.position.set(0, 0, 10000);
            Object.assign(camera, { zoom: 0.2 });
            camera.updateProjectionMatrix();
            if (controls) {
                controls.target.set(0,0,0);
                controls.update();
            }
            return;
        }

        const box = new THREE.Box3();
        nodeValues.forEach(n => {
            box.expandByPoint(new THREE.Vector3(...n.pos));
        });

        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());

        // Find maximum dimension
        const maxDim = Math.max(size.x, size.y, size.z);
        const safeMaxDim = maxDim === 0 ? 1000 : maxDim;

        // Base orthographic alignment
        if (workingPlane === 'XY') {
            camera.position.set(center.x, center.y, 10000);
            if (controls) controls.target.copy(center);
        } else if (workingPlane === 'XZ') {
            camera.position.set(center.x, 10000, center.z);
            if (controls) controls.target.copy(center);
        } else {
            camera.position.set(10000, center.y, center.z);
            if (controls) controls.target.copy(center);
        }

        // Orthographic camera view size adjustment
        const targetZoom = Math.min(window.innerWidth, window.innerHeight) / (safeMaxDim * 1.5);
        Object.assign(camera, { zoom: targetZoom });
        camera.updateProjectionMatrix();

        if (controls) {
            controls.update();
        }

    }, [autoCenterTrigger, nodes, camera, controls, isAltHeld]);

    return null;
};


const VerificationViewBounds = () => {
    const { camera, controls } = useThree();
    const nodes = useSketchStore(s => s.nodes);
    
    useEffect(() => {
        const nodeValues = Object.values(nodes);
        if (nodeValues.length === 0) return;

        const box = new THREE.Box3();
        nodeValues.forEach(n => {
            box.expandByPoint(new THREE.Vector3(...n.pos));
        });

        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z);
        const safeMaxDim = maxDim === 0 ? 1000 : maxDim;

        const fov = camera.fov * (Math.PI / 180);
        const boundingSphereRadius = (safeMaxDim / 2) * Math.sqrt(3);
        let targetDistance = (boundingSphereRadius * 1.2) / Math.sin(fov / 2);
        targetDistance = Math.max(targetDistance, 1000); 

        const offset = Math.sqrt((targetDistance * targetDistance) / 3);
        camera.position.set(center.x + offset, center.y + offset, center.z + offset);
        
        // React Three Fiber mutates the camera naturally. We bypass strict read-only lint checks.
        Object.assign(camera, { near: 1, far: targetDistance * 100 });
        camera.updateProjectionMatrix();

        if (controls) {
            controls.target.copy(center);
            controls.update();
        }
    }, [nodes, camera, controls]);

    return null;
};

// ── Elbow Fitting ─────────────────────────────────────────────────────
// Rendered at a node where exactly 2 segments meet (or node.type === 'elbow').
// Shows: body sphere + two directional stubs + a torus ring in the bend plane.
const ElbowFitting = ({ nodePos, dirs, pipeR, isSelected }) => {
    const bodyColor  = isSelected ? '#f59e0b' : '#7c3aed';  // violet
    const stubColor  = isSelected ? '#fbbf24' : '#8b5cf6';
    const torusColor = isSelected ? '#fde68a' : '#a78bfa';
    const stubLen    = pipeR * 3.5;

    // Torus in the plane of the bend
    const d1 = dirs[0], d2 = dirs[1];
    const bendNormal = d1.clone().cross(d2);
    const bnLen = bendNormal.length();
    const torusQ = bnLen > 0.001
        ? new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), bendNormal.normalize())
        : new THREE.Quaternion();

    return (
        <group position={nodePos}>
            {/* Body sphere at the vertex */}
            <mesh>
                <sphereGeometry args={[pipeR * 2.0, 20, 20]} />
                <meshBasicMaterial color={bodyColor} />
            </mesh>

            {/* Torus ring in the bend plane */}
            {bnLen > 0.001 && (
                <mesh quaternion={torusQ}>
                    <torusGeometry args={[pipeR * 1.5, pipeR * 0.35, 10, 32]} />
                    <meshBasicMaterial color={torusColor} />
                </mesh>
            )}

            {/* Two directional stubs */}
            {dirs.map((dir, i) => {
                const midOff = dir.clone().multiplyScalar(stubLen / 2);
                const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
                return (
                    <mesh key={i} position={midOff.toArray()} quaternion={q}>
                        <cylinderGeometry args={[pipeR, pipeR, stubLen, 12]} />
                        <meshBasicMaterial color={stubColor} />
                    </mesh>
                );
            })}
        </group>
    );
};

// ── Tee Fitting ────────────────────────────────────────────────────────
// Rendered at a node where exactly 3 segments meet (or node.type === 'tee').
// Shows: body sphere + three directional stubs + equatorial disc.
const TeeFitting = ({ nodePos, dirs, pipeR, isSelected }) => {
    const bodyColor = isSelected ? '#f59e0b' : '#065f46';   // dark green
    const stubColor = isSelected ? '#fbbf24' : '#10b981';
    const ringColor = isSelected ? '#fde68a' : '#34d399';
    const stubLen   = pipeR * 3.0;

    // Ring disc — try to orient it flat in the dominant plane of the 3 connections
    const avg = dirs.reduce((acc, d) => acc.clone().add(d), new THREE.Vector3()).normalize();
    const discQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), avg.length() > 0.001 ? avg : new THREE.Vector3(0, 1, 0));

    return (
        <group position={nodePos}>
            {/* Body sphere */}
            <mesh>
                <sphereGeometry args={[pipeR * 2.4, 20, 20]} />
                <meshBasicMaterial color={bodyColor} />
            </mesh>

            {/* Equatorial ring disc */}
            <mesh quaternion={discQ}>
                <torusGeometry args={[pipeR * 2.0, pipeR * 0.3, 8, 36]} />
                <meshBasicMaterial color={ringColor} />
            </mesh>

            {/* Three directional stubs */}
            {dirs.map((dir, i) => {
                const midOff = dir.clone().multiplyScalar(stubLen / 2);
                const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
                return (
                    <mesh key={i} position={midOff.toArray()} quaternion={q}>
                        <cylinderGeometry args={[pipeR, pipeR, stubLen, 12]} />
                        <meshBasicMaterial color={stubColor} />
                    </mesh>
                );
            })}
        </group>
    );
};

// ── GraphRenderer ──────────────────────────────────────────────────────
const GraphRenderer = ({ is3D }) => {
    const nodes = useSketchStore(s => s.nodes);
    const segments = useSketchStore(s => s.segments);
    const draftingState = useSketchStore(s => s.draftingState);
    const activeTool = useSketchStore(s => s.activeTool);
    const selectedSegmentId = useSketchStore(s => s.selectedSegmentId);
    const setSelectedSegmentId = useSketchStore(s => s.setSelectedSegmentId);
    const selectedNodeId = useSketchStore(s => s.selectedNodeId);

    // Build node → connected segments map
    const nodeConnections = {};
    segments.forEach(seg => {
        if (!nodeConnections[seg.startNode]) nodeConnections[seg.startNode] = [];
        if (!nodeConnections[seg.endNode])   nodeConnections[seg.endNode]   = [];
        nodeConnections[seg.startNode].push({ seg, isStart: true });
        nodeConnections[seg.endNode].push({ seg, isStart: false });
    });

    return (
        <group>
            {/* ── Draggable interaction nodes ── */}
            {Object.entries(nodes).map(([id, node]) => (
                <DraggableNode key={id} id={id} node={node} is3D={is3D} />
            ))}

            {/* ── Pipe segments ── */}
            {segments.map(seg => {
                const n1 = nodes[seg.startNode];
                const n2 = nodes[seg.endNode];
                if (!n1 || !n2) return null;

                const startVec = new THREE.Vector3(...n1.pos);
                const endVec   = new THREE.Vector3(...n2.pos);
                const diff     = endVec.clone().sub(startVec);
                const length   = diff.length();
                if (length < 1) return null;

                const bore   = seg.properties?.bore || 100;
                const pipeR  = is3D ? bore / 2 : 40;
                const isSelected = selectedSegmentId === seg.id;

                // Shorten pipe cylinder to leave room for fitting spheres at each end
                const startNodeType = nodes[seg.startNode]?.type;
                const endNodeType   = nodes[seg.endNode]?.type;
                const fittingTypes  = ['elbow', 'tee'];
                const startFit = fittingTypes.includes(startNodeType);
                const endFit   = fittingTypes.includes(endNodeType);
                const stubLen  = pipeR * 3.0;
                const trimStart = startFit ? stubLen : 0;
                const trimEnd   = endFit   ? stubLen : 0;
                const trimmedLen = length - trimStart - trimEnd;
                if (trimmedLen < 1) return null;

                const dir = diff.clone().normalize();
                const trimmedStart = startVec.clone().addScaledVector(dir, trimStart);
                const mid = trimmedStart.clone().addScaledVector(dir, trimmedLen / 2);
                const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

                let color = isSelected ? '#f59e0b' : '#94a3b8';
                if (seg.properties?.type === 'FITTING_LEG') color = '#32cd32';

                return (
                    <mesh key={seg.id} position={mid.toArray()} quaternion={quaternion}
                        onClick={(e) => {
                            if (activeTool !== 'select') return;
                            e.stopPropagation();
                            setSelectedSegmentId(seg.id);
                        }}>
                        <cylinderGeometry args={[pipeR, pipeR, trimmedLen, 10]} />
                        <meshBasicMaterial color={color} />
                    </mesh>
                );
            })}

            {/* ── Node-based fittings ── */}
            {Object.entries(nodes).map(([id, node]) => {
                const conns = nodeConnections[id] || [];
                const nodePos = node.pos;
                const connectedBores = conns.map(c => {
                    const seg = segments.find(s => s.id === c.seg);
                    return seg?.properties?.bore || 100;
                });
                const bore = connectedBores.length > 0 ? Math.max(...connectedBores) : 100;
                const pipeR  = is3D ? bore / 2 : 40;
                const isNodeSel = selectedNodeId === id;

                // Direction vectors FROM this node to each connected node
                const dirs = conns.map(({ seg, isStart }) => {
                    const otherId = isStart ? seg.endNode : seg.startNode;
                    const other   = nodes[otherId];
                    if (!other) return null;
                    return new THREE.Vector3(...other.pos)
                        .sub(new THREE.Vector3(...nodePos))
                        .normalize();
                }).filter(Boolean);

                if (node.type === 'elbow' && dirs.length >= 2) {
                    return (
                        <ElbowFitting
                            key={`elbow-${id}`}
                            nodePos={nodePos}
                            dirs={dirs.slice(0, 2)}
                            pipeR={pipeR}
                            isSelected={isNodeSel}
                        />
                    );
                }

                if (node.type === 'tee' && dirs.length >= 3) {
                    return (
                        <TeeFitting
                            key={`tee-${id}`}
                            nodePos={nodePos}
                            dirs={dirs.slice(0, 3)}
                            pipeR={pipeR}
                            isSelected={isNodeSel}
                        />
                    );
                }

                return null;
            })}

            <SketcherAnnotations is3D={is3D} />

            {/* Phantom Drawing Segment */}
            {!is3D && draftingState.isDrawing && draftingState.startNodeId && draftingState.currentPos && (
                <PhantomSegment startPos={nodes[draftingState.startNodeId].pos} endPos={useSketchStore.getState().resolve3DPoint(draftingState.currentPos)} />
            )}
        </group>
    );
};


const PhantomSegment = ({ startPos, endPos }) => {
    const startVec = new THREE.Vector3(...startPos);
    const endVec = new THREE.Vector3(...endPos);
    const diff = endVec.clone().sub(startVec);
    const length = diff.length();
    if (length < 1) return null;

    const mid = startVec.clone().add(diff.clone().multiplyScalar(0.5));
    const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());

    return (
        <mesh position={mid} quaternion={quaternion}>
            <cylinderGeometry args={[40, 40, length, 8]} />
            <meshBasicMaterial color="#3b82f6" transparent opacity={0.5} />
        </mesh>
    );
};

export const SketcherTab = () => {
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
    const [preview3DOpen, setPreview3DOpen] = useState(true);

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Alt') {
                e.preventDefault(); // prevent browser menu stealing
                setIsAltHeld(true);
            }
            if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                undo();
            }
            if ((e.ctrlKey && e.key.toLowerCase() === 'y') || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'z')) {
                e.preventDefault();
                redo();
            }
            if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodeId) {
                // If focus is in an input, don't delete node
                if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'SELECT') {
                    return;
                }
                e.preventDefault();
                deleteNode(selectedNodeId);
            }
        };
        const handleKeyUp = (e) => {
            if (e.key === 'Alt') {
                e.preventDefault();
                setIsAltHeld(false);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);

        // Also clear if window loses focus
        const handleBlur = () => setIsAltHeld(false);
        window.addEventListener('blur', handleBlur);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            window.removeEventListener('blur', handleBlur);
        };
    }, [undo, redo, selectedNodeId, deleteNode]);

    return (
        <div className="flex flex-1 min-h-0 flex-row overflow-hidden bg-[#020617]">
            <SketcherToolbar />

            {/* Main 2D Canvas */}
            <div className="flex-1 min-w-0 min-h-0 relative overflow-hidden">
                {/* Mode Indicator */}
                <div
                    className="absolute top-3 left-3 z-20 rounded-md bg-slate-900/90 backdrop-blur-md px-3 py-1.5 border border-slate-700/90 text-slate-100 text-xs font-semibold"
                    style={{ boxShadow: 'var(--ws-shadow-hud)' }}
                >
                    2D Orthographic Mode: {workingPlane} Plane | Tool: {activeTool.replace('_', ' ').toUpperCase()}
                </div>

                {/* Import Warnings UI Toast */}
                {importWarnings.length > 0 && (
                    <div
                        className="absolute top-12 left-3 z-20 rounded-md bg-red-950/90 border border-red-500/70 px-3 py-1.5 text-red-100 text-xs font-semibold cursor-pointer"
                        onClick={() => clearWarnings()}
                    >
                        Import Warnings: {importWarnings.length} components skipped (Click to clear)
                    </div>
                )}

                {showTopologyDiagnostics && (
                    <div className="absolute bottom-3 left-3 z-20 max-w-[calc(100%-24px)]">
                        <TopologyDiagnosticsPanel
                            diagnostics={topologyDiagnostics}
                            lastCommand={lastDraftingCommand}
                            summary={topologyValidationSummary}
                            onClose={() => setShowTopologyDiagnostics(false)}
                        />
                    </div>
                )}

                <ErrorBoundary>
                    <Canvas style={{ cursor: activeTool !== 'select' ? 'crosshair' : 'default' }}>
                        <MarqueeSelection />
                        <OrthographicCamera
                            makeDefault
                            position={workingPlane === 'XY' ? [0, 0, 10000] : (workingPlane === 'XZ' ? [0, 10000, 0] : [10000, 0, 0])}
                            zoom={0.2}
                            near={-100000} far={100000}
                        />
                        <OrbitControls makeDefault enableRotate={false} />
                        <MainViewAutoCenter isAltHeld={isAltHeld} />
                        <DynamicGrid workingPlane={workingPlane} />
                        <InteractivePlane isAltHeld={isAltHeld} />
                        <GraphRenderer is3D={false} />
                    </Canvas>
                </ErrorBoundary>
            </div>

            {/* Right Dock: 3D Verification Preview + Node/Segment Properties (Zero PiP Overlap) */}
            <aside className="w-[296px] xl:w-[316px] shrink-0 flex flex-col min-h-0 bg-[#0f172a] border-l border-slate-700/90 overflow-hidden">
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
                    {preview3DOpen && (
                        <div className="h-[196px] w-full relative bg-[#020617]">
                            <ErrorBoundary>
                                <Canvas>
                                    <PerspectiveCamera makeDefault position={[5000, 5000, 5000]} fov={50} />
                                    <OrbitControls makeDefault />
                                    <ambientLight intensity={0.5} />
                                    <directionalLight position={[10, 10, 5]} intensity={1} />
                                    <VerificationViewBounds />
                                    <GraphRenderer is3D={true} />
                                </Canvas>
                            </ErrorBoundary>
                        </div>
                    )}
                </div>

                {/* Scrollable Selection Inspector */}
                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 custom-scrollbar">
                    <NodeEditorPanel />
                    <SegmentEditorPanel />
                    {!selectedNodeId && !selectedSegmentId && (
                        <div className="ws-card">
                            <div className="ws-card-header">
                                <span className="flex items-center gap-1.5 text-slate-300">
                                    <Sliders size={13} className="text-slate-400" aria-hidden="true" />
                                    <span>Selection Inspector</span>
                                </span>
                            </div>
                            <div className="p-3 text-xs text-slate-400 leading-relaxed">
                                Select a node or pipe segment in the 2D canvas to edit coordinates, supports, pipe schedule, or Master DB components.
                            </div>
                        </div>
                    )}
                </div>
            </aside>
        </div>
    );
};

export default SketcherTab;
