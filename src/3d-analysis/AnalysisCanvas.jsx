import React, { Suspense, useMemo,useEffect,useRef,useState } from 'react';
import {observeLabelCollision} from './workspace/labelCollision.js';
import { Canvas } from '@react-three/fiber';
import {safeCanvasEvents} from '../core/viewport/safeCanvasEvents.js';
import { PerspectiveCamera, OrthographicCamera, GizmoHelper, GizmoViewport } from '@react-three/drei';
import { Anchor, Box, BoxSelect, ChartNoAxesCombined, Compass, Crosshair, Eye, Layers, Maximize2 } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { NodeMesh } from './NodeMesh';
import { SupportGlyph } from './SupportGlyph.jsx';
import { SegmentMesh } from './SegmentMesh';
import { Legend } from './view/Legend.jsx';
import { HoverTip } from './view/HoverTip.jsx';
import { ContextMenu } from './view/ContextMenu.jsx';
import { SupportLoadArrows } from './view/SupportLoadArrows.jsx';
import { SUPPORT_OPTIONS, supportOptionLabel } from './view/supportTool.js';
import { useResultView } from './view/useResultView.js';
import { PictureButton, ReportCapture } from './professional/ReportCapture.jsx';
import { ThermalControl, ThermalGrowth } from './professional/ThermalGrowth.jsx';
import { useComparisonPaint } from './advanced/useComparisonPaint.js';
import { SectionControls } from './advanced/SectionControls.jsx';
import { SectionPlanes } from './advanced/SectionPlanes.jsx';
import { MeasurementLine } from './advanced/MeasurementPanel.jsx';
import { useAdvancedView } from './advanced/viewStore.js';
import { visibility,insideSection } from './advanced/section.js';
import { EquipmentMarkers, EquipmentControls, PumpMarkers, PumpControls } from './advanced/EquipmentMarkers.jsx';
import { UnitsControl } from './advanced/UnitsControl.jsx';
import { ModeShape } from './advanced/ModeShape.jsx';
import { InstancedStraightPipes } from './advanced/InstancedStraightPipes.jsx';
import { batchStraightPipes } from './advanced/instancing.js';
import { CameraRig } from './view/CameraRig.jsx';
import { ViewProbe } from './view/ViewProbe.jsx';
import { gridPlacement } from './view/cameraMath.js';
import { odMm,finitePoint } from './view/vectorMath.js';
import { BoxTool } from './view/BoxTool.jsx';
import { BoxOverlay } from './view/BoxOverlay.jsx';
import { useViewKeys } from './view/useViewKeys.js';
import { labelSet } from './workspace/labelPolicy.js';
import { useViewOptions } from './view/viewOptions.js';
import { sharedElbowPlan as planElbows,trimmedEnds } from './view/elbowGeometry.js';
import { ElbowMesh } from './ElbowMesh.jsx';
import { DeflectedShape, DeflectedShapeToggle } from './DeflectedShape.jsx';
import { SourceRestraintGlyph } from '../components/SourceRestraintGlyph.jsx';
import { LargeModelMeshes } from './view/LargeModelMeshes.jsx';
import { isLargeModel } from './view/modelAppearance.js';
import { supportKind } from './model/supportPresets.js';

const toolGroups = [
  { id: 'camera', label: 'Camera', icon: <Compass size={14} aria-hidden="true" /> },
  { id: 'edit', label: 'Edit', icon: <BoxSelect size={14} aria-hidden="true" /> },
  { id: 'display', label: 'Display', icon: <Eye size={14} aria-hidden="true" /> },
  { id: 'results', label: 'Overlays', icon: <ChartNoAxesCombined size={14} aria-hidden="true" /> },
];

export const AnalysisCanvas = ({ onProperties, onEquipment, onLoadResult, onRigids, onCatalogRigid }) => {
  const [toolGroup, setToolGroup] = useState(null);
  const labelContainer=useRef(null),labelMode=useViewOptions(s=>s.labels);
  useEffect(()=>{const el=labelContainer.current;if(el)return observeLabelCollision(el,()=>useViewOptions.getState().labels==='auto');},[labelMode]);
  const isOrtho = useViewOptions(s=>s.ortho), toggleOrtho = useViewOptions(s=>s.toggleOrtho);
  const scale=useViewOptions(s=>s.symbolScale),setScale=useViewOptions(s=>s.setSymbolScale);
  const tags=useViewOptions(s=>s.showSupportTags),toggleTags=useViewOptions(s=>s.toggleSupportTags);
  const resultView=useResultView();
  const labels=useViewOptions(s=>s.labels),setLabels=useViewOptions(s=>s.setLabels);
  const showLoads=useViewOptions(s=>s.showLoads),toggleLoads=useViewOptions(s=>s.toggleLoads);
  const supportToolKind=useViewOptions(s=>s.supportToolKind),setSupportToolKind=useViewOptions(s=>s.setSupportToolKind);
  const history=useAnalysisStore(s=>s.history),undo=useAnalysisStore(s=>s.undo),redo=useAnalysisStore(s=>s.redo),setHistoryLimit=useAnalysisStore(s=>s.setHistoryLimit);
  useViewKeys();

  const segments = useAnalysisStore((s) => s.segments);
  const nodes = useAnalysisStore((s) => s.nodes);
  const clearSelection = useAnalysisStore((s) => s.clearSelection);
  const activeTool = useAnalysisStore((s) => s.activeTool);
  const setActiveTool = useAnalysisStore((s) => s.setActiveTool);
  const setCameraViewMode = useAnalysisStore((s) => s.setCameraViewMode);

  const verticalAxis=useAnalysisStore(s=>s.verticalAxis),loadCases=useAnalysisStore(s=>s.loadCases);
  const grid=useMemo(()=>{let maxOd=0;for(const s of segments){const od=odMm(s);if(Number.isFinite(od))maxOd=Math.max(maxOd,od);}return gridPlacement({points:Object.values(nodes).map(n=>n.pos).filter(finitePoint),verticalAxis,maxOd});},[nodes,segments,verticalAxis]);
  const plan=useMemo(()=>planElbows({nodes,segments,verticalAxis,loadCases}),[nodes,segments,verticalAxis,loadCases]);
  const displayElbowLegs=useMemo(()=>new Set(plan.arcs.flatMap(a=>a.legs)),[plan]);
  const hidden=useAdvancedView(s=>s.hidden),isolated=useAdvancedView(s=>s.isolated),section=useAdvancedView(s=>s.section),demand=useAdvancedView(s=>s.demand);
  const showHangers=useAdvancedView(s=>s.showHangers),setShowHangers=useAdvancedView(s=>s.setShowHangers);
  const nodeCount=useMemo(()=>Object.keys(nodes).length,[nodes]);
  const labelBudget=useViewOptions(s=>s.labelBudget),setLabelBudget=useViewOptions(s=>s.setLabelBudget),showPipeLabels=useViewOptions(s=>s.showPipeLabels),setShowPipeLabels=useViewOptions(s=>s.setShowPipeLabels);
  const labelsAllowed=useMemo(()=>labelSet(nodes,segments,labelBudget),[nodes,segments,labelBudget]);
  const visible=useMemo(()=>visibility(nodes,segments,hidden,isolated),[nodes,segments,hidden,isolated]);
  const comparison=useComparisonPaint();
  const instanceEnabled=useAdvancedView(s=>s.instancedPipes),selectedForBatch=useAnalysisStore(s=>s.selectedSegmentIds),batchColorMode=useAnalysisStore(s=>s.colorMode);
  const batch=useMemo(()=>batchStraightPipes({segments:visible.segments,nodes,trims:plan.trims,selected:selectedForBatch,enabled:instanceEnabled&&!comparison,colorMode:batchColorMode,tool:activeTool,elbowLegs:displayElbowLegs}),[visible.segments,nodes,plan,selectedForBatch,instanceEnabled,comparison,batchColorMode,activeTool,displayElbowLegs]);
  const isEmpty = segments.length === 0 || nodeCount === 0;
  // Large imports (main #53): one batched mesh set instead of a component per node and piece.
  const large = isLargeModel(nodeCount, segments.length);
  const nodeEntries = useMemo(() => Object.entries(nodes), [nodes]);
  const selectedSourceNode = useAnalysisStore(s => s.selectedNodeId);

  return (
    <div ref={labelContainer} data-testid="3d-simplified-viewport" tabIndex={0} aria-label="3D viewport; keyboard shortcuts active when focused" className="flex-1 relative isolate min-w-0 min-h-0 bg-[#020617] overflow-hidden" onPointerDownCapture={e=>{if(e.target?.tagName==='CANVAS')e.currentTarget.focus({preventScroll:true});if(e.button===2)useViewOptions.getState().setRightStart([e.clientX,e.clientY]);}} onPointerMoveCapture={e=>{const v=useViewOptions.getState();if((e.buttons&2)&&v.rightStart&&Math.hypot(e.clientX-v.rightStart[0],e.clientY-v.rightStart[1])>4)v.setRightStart(null);}} onPointerLeave={()=>useViewOptions.getState().setHoverTip(null)} onContextMenu={e=>e.preventDefault()}>
      <div
        data-testid="3d-simplified-viewport-tools"
        className="absolute top-2 left-2 right-2 z-[21] flex flex-col max-h-[max(72px,42%)] rounded-lg bg-slate-900/95 backdrop-blur-md border border-slate-700/90"
        style={{ boxShadow: 'var(--ws-shadow-hud)' }}
      >
        <div className="flex shrink-0 items-center gap-1 px-2 py-1 overflow-x-auto" role="group" aria-label="Viewport tool groups">
          {toolGroups.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              data-testid={'3d-simplified-tool-group-' + id}
              aria-expanded={toolGroup === id}
              aria-controls={'calc3d-tools-' + id}
              title={label}
              className={'ws-btn ws-btn-sm' + (toolGroup === id ? ' ws-btn-primary' : '')}
              onClick={() => setToolGroup(current => current === id ? null : id)}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div hidden={toolGroup !== 'camera'} id="calc3d-tools-camera" className="min-h-0 overflow-auto border-t border-slate-700">
          <div className="flex w-max min-w-full items-center gap-1 px-1.5 py-1.5">
            <button
              type="button"
              data-testid="3d-simplified-view-fit"
              onClick={() => setCameraViewMode('auto')}
              title="Fit entire piping model to viewport"
              className="ws-btn ws-btn-sm ws-btn-primary"
            >
              <Maximize2 size={12} aria-hidden="true" />
              <span>Auto Center</span>
            </button>
            <button
              type="button"
              data-testid="3d-simplified-view-selected"
              onClick={() => setCameraViewMode('selected')}
              title="Zoom camera to selected node or segment"
              className="ws-btn ws-btn-sm"
            >
              <Crosshair size={12} aria-hidden="true" />
              <span>Zoom Selected</span>
            </button>
            <button
              type="button"
              data-testid="3d-simplified-tool-box-zoom" aria-pressed={activeTool==='marquee'} onClick={()=>useAnalysisStore.setState({activeTool:activeTool==='marquee'?'select':'marquee'})}
              title="Click and drag to box-zoom"
              className={`ws-btn ws-btn-sm ${activeTool === 'marquee' ? 'ws-btn-danger' : ''}`}
            >
              <BoxSelect size={12} aria-hidden="true" />
              <span>Box zoom</span>
            </button>

            <div className="inline-flex items-center rounded bg-slate-950/80 border border-slate-800 p-0.5 gap-0.5">
              <button
                type="button"
                data-testid="3d-simplified-view-top"
              onClick={() => setCameraViewMode('top')}
                className="px-2 py-0.5 rounded text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                Top
              </button>
              <button
                type="button"
                data-testid="3d-simplified-view-front"
              onClick={() => setCameraViewMode('front')}
                className="px-2 py-0.5 rounded text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                Front
              </button>
              <button
                type="button"
                data-testid="3d-simplified-view-iso"
              onClick={() => setCameraViewMode('iso')}
                className="px-2 py-0.5 rounded text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                Iso
              </button>
              <button type="button" data-testid="3d-simplified-view-right" onClick={()=>setCameraViewMode('right')} className="px-2 py-0.5 rounded text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer">Right</button>
            </div>

            <button
              type="button"
              data-testid="3d-simplified-view-ortho" aria-pressed={isOrtho} onClick={toggleOrtho}
              title="Toggle Orthographic / Perspective projection"
              className={`ws-btn ws-btn-sm ${isOrtho ? 'ws-btn-success' : ''}`}
            >
              {isOrtho ? <Box size={12} aria-hidden="true" /> : <Compass size={12} aria-hidden="true" />}
              <span>{isOrtho ? 'Ortho' : 'Persp'}</span>
            </button>
          </div>
        </div>
        <div hidden={toolGroup !== 'edit'} id="calc3d-tools-edit" className="min-h-0 overflow-auto border-t border-slate-700">
          <div className="flex w-max min-w-full items-center gap-1.5 px-2 py-1.5">
            <button type="button" data-testid="3d-simplified-tool-box-select" aria-pressed={activeTool==='box-select'} className="ws-btn ws-btn-sm" onClick={()=>useAnalysisStore.setState({activeTool:activeTool==='box-select'?'select':'box-select'})}><BoxSelect size={12}/>Box select</button>
            <button
              type="button"
              data-testid="3d-simplified-tool-support" onClick={() => setActiveTool(activeTool === 'support' ? 'select' : 'support')}
              title="Place or change a support"
              className={`ws-btn ws-btn-sm ${activeTool === 'support' ? 'ws-btn-danger' : ''}`}
            >
              <Anchor size={12} aria-hidden="true" />
              <span>Support</span>
            </button>
            <select aria-label="Support kind" className="ws-select" data-testid="3d-simplified-tool-support-kind" value={supportToolKind} onChange={e=>setSupportToolKind(e.target.value)}>{SUPPORT_OPTIONS.map(k=><option key={k} value={k}>{supportOptionLabel(k)}</option>)}</select>
            <button type="button" className="ws-btn ws-btn-sm" data-testid="3d-simplified-undo" disabled={!history.past.length} onClick={undo}>Undo</button>
            <button type="button" className="ws-btn ws-btn-sm" data-testid="3d-simplified-redo" disabled={!history.future.length} onClick={redo}>Redo</button>
            <label className="text-xs">History <input className="ws-input w-12" type="number" min="1" max="200" value={history.limit} onChange={e=>setHistoryLimit(Number(e.target.value))}/></label>
          </div>
        </div>
        <div hidden={toolGroup !== 'display'} id="calc3d-tools-display" className="min-h-0 overflow-auto border-t border-slate-700">
          <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5">
            <SectionControls />
            <UnitsControl />
            <label className="text-xs">Labels <select className="ws-select" data-testid="3d-simplified-labels" value={labels} onChange={e=>setLabels(e.target.value)}>{['auto','all','supports','none'].map(k=><option key={k}>{k}</option>)}</select></label>
            <label className="text-xs text-slate-300">Symbols <select aria-label="Symbol scale" data-testid="3d-simplified-symbol-scale" className="ws-input" value={scale} onChange={e=>setScale(Number(e.target.value))}>{[.5,1,2,4].map(v=><option key={v} value={v}>×{v}</option>)}</select></label>
            <label className="text-xs text-slate-300"><input data-testid="3d-simplified-support-tags" type="checkbox" checked={tags} onChange={toggleTags}/> Tags</label>
            <label className="text-xs">Auto label budget <input aria-label="Auto label budget" type="number" min="1" max="500" className="ws-input w-16" value={labelBudget} onChange={e=>setLabelBudget(Number(e.target.value))}/></label>
            <label className="text-xs"><input type="checkbox" checked={showPipeLabels} onChange={e=>setShowPipeLabels(e.target.checked)}/> Selected pipe details</label>
          </div>
        </div>
        <div hidden={toolGroup !== 'results'} id="calc3d-tools-results" className="min-h-0 overflow-auto border-t border-slate-700">
          <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5">
            <DeflectedShapeToggle />
            <ThermalControl />
            <label className="text-xs"><input type="checkbox" data-testid="3d-simplified-show-loads" checked={showLoads} onChange={toggleLoads}/> Loads</label>
            <EquipmentControls />
            <PumpControls />
            {Object.values(nodes).some(node=>node.springMount==='hanger')&&<label className="text-xs"><input type="checkbox" checked={showHangers} onChange={e=>setShowHangers(e.target.checked)}/> Hanger symbols</label>}
            <PictureButton />
          </div>
        </div>
      </div>

      {/* Contextual Empty-State Card */}
      {isEmpty && (
        <div
          data-testid="3d-simplified-empty-state"
          className="absolute inset-0 z-20 flex items-center justify-center p-6 pointer-events-none"
        >
          <div
            className="pointer-events-auto max-w-md w-full rounded-xl bg-slate-900/95 backdrop-blur-md border border-slate-700 p-5 text-center"
            style={{ boxShadow: 'var(--ws-shadow-popover)' }}
          >
            <div className="w-10 h-10 rounded-lg bg-blue-500/15 border border-blue-500/30 text-sky-400 flex items-center justify-center mx-auto mb-3">
              <Layers size={20} aria-hidden="true" />
            </div>
            <h3 className="m-0 mb-1.5 text-sm font-bold text-slate-100">
              No 3D Piping Geometry Loaded
            </h3>
            <p className="text-xs text-slate-300">Open a project or choose a sample to get started.</p>
          </div>
        </div>
      )}

      <style>{`[data-calc3d-label][data-label-overlap]{visibility:hidden}`}</style>
      <div data-testid="3d-calc-viewport" data-batched={String(large)} style={{display:'contents'}}>
      <Canvas events={safeCanvasEvents} className="isolate" frameloop={demand||large?'demand':'always'} dpr={large ? 1 : [1, 2]}
        onPointerMissed={() => {
          if (activeTool === 'select') clearSelection();
        }}
      >
        {isOrtho ? (
          <OrthographicCamera makeDefault position={[5000, 5000, 5000]} near={0.1} far={1e7} />
        ) : (
          <PerspectiveCamera makeDefault position={[5000, 5000, 5000]} fov={50} />
        )}

        <CameraRig />
        <ViewProbe />
        <SectionPlanes />

        <ambientLight intensity={0.55} />
        <directionalLight position={[10, 10, 5]} intensity={1} />
        {grid && <gridHelper args={[grid.size,grid.divisions,'#334155','#1e293b']} position={grid.position} rotation={grid.rotation} />}

        <GizmoHelper alignment="bottom-right" margin={[68, 68]}>
          <GizmoViewport axisColors={['#ef4444', '#22c55e', '#3b82f6']} labelColor="#f8fafc" />
        </GizmoHelper>



        <BoxTool />

        <Suspense fallback={null}>
          <group>
            {large ? <LargeModelMeshes nodes={nodes} nodeEntries={nodeEntries} segments={segments} /> : <>
            {plan.arcs.filter(arc=>arc.legs.every(id=>visible.ids.has(id))).map(arc=><ElbowMesh key={arc.corner} arc={arc} view={resultView} comparisonColor={comparison?comparison.colors[`elbow ${arc.corner}`]??'#475569':null}/>)}
            {Object.entries(visible.nodes).filter(([,n])=>insideSection(n.pos,section)).map(([id, n]) => (
              <NodeMesh key={id} id={id} pos={n.pos} type={n.type} label={n.label} nodeCount={nodeCount} autoLabel={labelsAllowed.has(id)} />
            ))}
            <InstancedStraightPipes rows={batch.rows} />
            {batch.individual.map((s) => {
              const startNode = nodes[s.startNode];
              const endNode = nodes[s.endNode];
              if (!startNode || !endNode) return null;
              const ends=trimmedEnds(startNode.pos,endNode.pos,plan.trims[s.id]);if(!ends)return null;
              return (
                <SegmentMesh
                  key={s.id}
                  id={s.id}
                  startPos={ends.start}
                  endPos={ends.end}
                  compType={s.compType === 'ELBOW' && displayElbowLegs.has(s.id) ? 'PIPE' : s.compType}
                  length_in={s.length_in} view={resultView} comparisonColor={comparison?comparison.colors[s.id]??'#475569':null}
                />
              );
            })}
            </>}
            {Object.entries(visible.nodes).filter(([,n])=>supportKind(n.supportType||n.type)&&insideSection(n.pos,section)).map(([id, n]) => <SupportGlyph key={`g-${id}`} id={id} node={n} onProperties={onProperties} />)}
            {selectedSourceNode && <SourceRestraintGlyph id={selectedSourceNode} nodes={nodes} segments={segments} verticalAxis={verticalAxis}/>}
            <DeflectedShape />
            <ThermalGrowth />
            <MeasurementLine />
            <EquipmentMarkers />
            <PumpMarkers nodes={visible.nodes} section={section} onSelect={onEquipment} />
            <ModeShape />
            <ReportCapture displaySegments={[...segments.map(s=>({...s,compType:s.compType==='ELBOW'&&displayElbowLegs.has(s.id)?'PIPE':s.compType})),...plan.arcs.map(()=>({compType:'ELBOW'}))]} />
            <SupportLoadArrows onSelect={onLoadResult} />
          </group>
        </Suspense>
      </Canvas>
      </div>
      <BoxOverlay />
      {comparison?<div className="absolute bottom-2 left-2 z-10 bg-slate-900 text-xs p-2">Ratio change B−A · {comparison.category}<br/><span className="text-red-300">Increase</span> · <span className="text-blue-300">Decrease</span> · Grey: unchanged/missing (see table)</div>:<Legend displaySegments={[...segments.map(s=>({...s,compType:s.compType==='ELBOW'&&displayElbowLegs.has(s.id)?'PIPE':s.compType})),...plan.arcs.map(()=>({compType:'ELBOW'}))]} />}
      <HoverTip />
      <ContextMenu onRigids={onRigids} onCatalogRigid={onCatalogRigid} />
    </div>
  );
};
