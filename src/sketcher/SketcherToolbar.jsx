import {NativeFileLoad} from './NativeFileLoad.jsx';
import React, { useEffect } from 'react';
import { SourceImport } from './SourceImport';
import {useShallow} from 'zustand/react/shallow';
import { useAppStore } from '../store/appStore';
import { useSketchStore } from './SketcherStore';
import { Activity, ArrowRight, DownloadCloud, Eye, EyeOff, FileJson, Focus, FolderOpen, MousePointer2, PenTool, Repeat, Save, Trash2, Triangle, Type, UploadCloud, ZoomIn, ZoomOut } from 'lucide-react';
import { canonicalToSimplified2D } from '../core/geometry/adapters/canonicalToSimplified2D';
import { useAnalysisStore } from '../3d-analysis';
import {buildSketchAnalysisInput} from './adapters/sketchAnalysisInput.js';
import { useExtendedStore } from '../calc-extended/store/useExtendedStore';
export const SketcherToolbar = () => {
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
} = useSketchStore(useShallow(s=>({activeTool:s.activeTool,setActiveTool:s.setActiveTool,workingPlane:s.workingPlane,setWorkingPlane:s.setWorkingPlane,importFromComponents:s.importFromComponents,importFromCanonicalGeometry:s.importFromCanonicalGeometry,exportToComponents:s.exportToComponents,exportToCanonicalGeometry:s.exportToCanonicalGeometry,clearSketch:s.clearSketch,exportSketch:s.exportSketch,importSketch:s.importSketch,selectedSegmentId:s.selectedSegmentId,applyMasterDbComponentToSegment:s.applyMasterDbComponentToSegment,splitInsertMasterDbComponentIntoSegment:s.splitInsertMasterDbComponentIntoSegment,componentPlacementRatio:s.componentPlacementRatio,setComponentPlacementRatio:s.setComponentPlacementRatio})));
    const autoConnectSettings=useSketchStore(s=>s.autoConnectSettings);
    const autoConnectBusy=useSketchStore(s=>s.autoConnectBusy);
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


    const handlePushTo3DSimplified = (scope='FULL_MODEL') => {
        const state=useSketchStore.getState(),input=buildSketchAnalysisInput(state,scope);
        if(!input.segments.length){alert(scope==='CONNECTED_SELECTION'?'Select a connected piping system first.':'Sketch is empty — draw at least one pipe segment before pushing.');return;}
        setSketcherGeometry(input.geometry);
        useAnalysisStore.getState().importFromSketcher(input.nodes,input.segments,input.settings);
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
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">File and source</span>
            <SourceImport/>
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
                <NativeFileLoad className={compactBtn}/>
            </div>

            <div className="flex flex-col gap-1 w-full">
                <span className="text-[10px] font-bold tracking-wider uppercase text-slate-400">Model / analysis transfer</span>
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
                    onClick={()=>handlePushTo3DSimplified('FULL_MODEL')}
                >
                    <Activity size={14} aria-hidden="true" />
                    <span>Push 3D Calc</span>
                </button>
                <button type="button" data-testid="sketcher-push-connected-system" className={toolBtn(false)} onClick={()=>handlePushTo3DSimplified('CONNECTED_SELECTION')}><Activity size={14}/><span>Analyze selected connected system</span></button>
                <button type="button" title="Sync to 3D Viewer" className={toolBtn(false)} onClick={handleSync}>
                    <UploadCloud size={14} className="text-sky-400" />
                    <span>Sync 3D</span>
                </button>
            </div>

            <div className="h-px bg-slate-800 my-0.5 shrink-0" />

            <div className="flex flex-col gap-1 w-full">
                <span className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
                    Legacy master DB presets (4 in / CL150)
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
                        Place / Split preset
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
                    <button type="button" data-testid="sketcher-auto-connect" title="Connect compatible physical ports; preserve gasket and fitting spans" className={compactBtn} disabled={autoConnectBusy} onClick={() => useSketchStore.getState().autoConnectPipes()}>
                        {autoConnectBusy?'Connecting…':'Auto Connect'}
                    </button>
                    <button type="button" className={compactBtn} disabled={autoConnectBusy} onClick={()=>useSketchStore.getState().autoConnectPipes(undefined,true)}>Connect selection</button>
                    <details className="col-span-2 text-[10px]">
                      <summary>Auto Connect settings</summary>
                      {[
                        ['toleranceMm','Gap (mm)',0,25,0.1],
                        ['lateralMm','Lateral (mm)',0,25,0.001],
                        ['angleDeg','Facing angle (°)',0,90,0.1],
                        ['diameterMm','Diameter (mm)',0,25,0.1],
                        ['maxPasses','Pass limit',1,50,1]
                      ].map(([key,label,min,max,step])=><label className="flex items-center justify-between gap-1" key={key}>{label}<input aria-label={label} className="ws-input w-16" type="number" min={min} max={max} step={step} value={autoConnectSettings[key]} onChange={e=>{const v=e.target.valueAsNumber;if(Number.isFinite(v)&&v>=min&&v<=max&&(key!=='maxPasses'||Number.isInteger(v)))useSketchStore.getState().setAutoConnectSetting(key,v);}}/></label>)}
                    </details>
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

