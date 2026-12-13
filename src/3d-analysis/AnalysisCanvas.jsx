import React, { Suspense, useEffect, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Grid, PerspectiveCamera, OrthographicCamera, GizmoHelper, GizmoViewport } from '@react-three/drei';
import * as THREE from 'three';
import { Anchor, Box, BoxSelect, Compass, Crosshair, Layers, Maximize2, PenTool, Table, FolderOpen } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { fitSketchBounds } from '../sketcher/viewport/viewportMath.js';
import { useAnalysisStore } from './AnalysisStore';
import { NodeMesh } from './NodeMesh';
import { SourceRestraintGlyph } from '../components/SourceRestraintGlyph.jsx';
import { SupportGlyph } from './SupportGlyph.jsx';
import { SegmentMesh } from './SegmentMesh';
import { MarqueeOverlay, MarqueeZoom } from './MarqueeZoom';
import { DeflectedShape, DeflectedShapeToggle } from './DeflectedShape.jsx';
import { LargeModelMeshes } from './view/LargeModelMeshes.jsx';
import { isLargeModel } from './view/modelAppearance.js';
import { supportKind } from './model/supportPresets.js';

const isometricView = { direction: [1, 1, 1], up: [0, 1, 0] };
const cameraAxes = {
  top: { direction: [0, 1, 0], up: [0, 0, -1] },
  front: { direction: [0, 0, 1], up: [0, 1, 0] },
};
const validPoint = (point) => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite);
const FIT_PADDING = 1.2;
const MIN_FIT_SPAN = 650;

function perspectiveFitDistance(points, fit, camera) {
  const slopeY = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const slopeX = slopeY * camera.aspect;
  const center = new THREE.Vector3(...fit.center);
  const axis = new THREE.Vector3(...fit.direction);
  const right = new THREE.Vector3(...fit.right);
  const up = new THREE.Vector3(...fit.up);
  const offset = new THREE.Vector3();
  let distance = MIN_FIT_SPAN * FIT_PADDING / (2 * Math.min(slopeX, slopeY));
  // Fit actual model points in their depth planes. A containing sphere can waste most
  // of the viewport on a long route or one seen nearly end-on.
  for (const point of points) {
    offset.fromArray(point).sub(center);
    const extent = Math.max(Math.abs(offset.dot(right)) / slopeX, Math.abs(offset.dot(up)) / slopeY);
    distance = Math.max(distance, offset.dot(axis) + Math.max(MIN_FIT_SPAN / 2, extent * FIT_PADDING));
  }
  return distance;
}

const CameraController = ({ large, orthographic }) => {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls);
  const { width, height } = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const get = useThree((state) => state.get);
  const cameraViewMode = useAnalysisStore((s) => s.cameraViewMode);

  useEffect(() => {
    if (cameraViewMode === 'none' || !width || !height || get().camera !== camera ||
        controls?.object !== camera || !!camera.isOrthographicCamera !== orthographic) return;
    const { nodes, segments, selectedNodeId, selectedSegmentIds, setCameraViewMode } = useAnalysisStore.getState();
    const points = Object.values(nodes).map(node => node.pos).filter(validPoint);
    let fitPoints = points;
    let { direction, up } = cameraAxes[cameraViewMode] ?? isometricView;

    if (cameraViewMode === 'selected') {
      const selected = selectedNodeId ? [nodes[selectedNodeId]?.pos] : segments
        .filter(segment => selectedSegmentIds.has(segment.id))
        .flatMap(segment => [nodes[segment.startNode]?.pos, nodes[segment.endNode]?.pos]);
      const positions = selected.filter(validPoint);
      if (positions.length) {
        fitPoints = positions;
        const currentDirection = camera.position.clone().sub(controls.target).normalize();
        if (currentDirection.lengthSq() > 0 && Math.abs(currentDirection.dot(camera.up)) < 0.9999) {
          direction = currentDirection.toArray();
          up = camera.up.toArray();
        }
      }
    }

    const fit = fitSketchBounds(fitPoints, width, height, direction, up, MIN_FIT_SPAN, FIT_PADDING, camera.fov);
    const distance = orthographic ? fit.distance : perspectiveFitDistance(fitPoints, fit, camera);
    const bounds = new THREE.Box3();
    const corner = new THREE.Vector3();
    for (const point of points) bounds.expandByPoint(corner.fromArray(point));
    const span = bounds.getSize(corner).length();

    // Consume residual orbit motion before setting the new pose.
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    if (damping) controls.update();
    camera.up.fromArray(up);
    controls.target.fromArray(fit.center);
    camera.position.copy(controls.target).addScaledVector(corner.fromArray(fit.direction), distance);
    // Leave room to dolly closer, use the marquee, and pan back to the full model.
    camera.near = Math.min(fit.near, Math.max(1, Math.min(span / 5000, 10)));
    camera.far = Math.max(fit.far * 4, span * 4, 10000);
    controls.maxDistance = camera.far / 2;
    if (orthographic) camera.zoom = fit.zoom;
    camera.updateProjectionMatrix();
    controls.update();
    controls.enableDamping = damping;
    invalidate();
    setCameraViewMode('none');
  }, [camera, controls, width, height, cameraViewMode, orthographic, invalidate, get]);

  return <OrbitControls makeDefault enableDamping={!large} dampingFactor={0.1} />;
};

const InteractivePlane = () => {
  const activeTool = useAnalysisStore((s) => s.activeTool);
  const setActiveTool = useAnalysisStore((s) => s.setActiveTool);
  const snapNodeId = useAnalysisStore((s) => s.snapNodeId);
  const nodes = useAnalysisStore((s) => s.nodes);

  const handleClick = (e) => {
    e.stopPropagation();
    if (activeTool === 'anchor' && snapNodeId && nodes[snapNodeId]) {
      setActiveTool('select');
    }
  };

  return (
    <mesh visible={false} onClick={handleClick}>
      <planeGeometry args={[100000, 100000]} />
      <meshBasicMaterial side={THREE.DoubleSide} />
    </mesh>
  );
};

export const AnalysisCanvas = () => {
  const [isOrtho, setIsOrtho] = React.useState(false);

  const segments = useAnalysisStore((s) => s.segments);
  const nodes = useAnalysisStore((s) => s.nodes);
  const clearSelection = useAnalysisStore((s) => s.clearSelection);
  const activeTool = useAnalysisStore((s) => s.activeTool);
  const setActiveTool = useAnalysisStore((s) => s.setActiveTool);
  const setCameraViewMode = useAnalysisStore((s) => s.setCameraViewMode);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const selectedSourceNode = useAnalysisStore(s=>s.selectedNodeId);
  const verticalAxis = useAnalysisStore(s=>s.verticalAxis);
  const nodeEntries = useMemo(() => Object.entries(nodes), [nodes]);
  const large = isLargeModel(nodeEntries.length, segments.length);
  const isEmpty = !segments.length || !nodeEntries.length;
  const supports = useMemo(() => {
    const adjacency = new Map(nodeEntries.filter(([, node]) => supportKind(node.supportType || node.type))
      .map(([id, node]) => [id, { id, node, segments: [] }]));
    if (!adjacency.size) return { entries: [], span: 0 };
    for (const segment of segments) {
      adjacency.get(segment.startNode)?.segments.push(segment);
      adjacency.get(segment.endNode)?.segments.push(segment);
    }
    const bounds = new THREE.Box3(), point = new THREE.Vector3();
    for (const [, node] of nodeEntries) bounds.expandByPoint(point.fromArray(node.pos));
    return { entries: [...adjacency.values()], span: Math.max(...bounds.getSize(point).toArray()) };
  }, [nodeEntries, segments]);

  return (
    <div data-testid="3d-calc-viewport" data-batched={large} className="flex-1 relative min-w-0 min-h-0 bg-[#020617] overflow-hidden">
      {/* Unified CAD Viewport HUD Toolbar */}
      <div
        className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1 rounded-lg bg-slate-900/90 backdrop-blur-md px-2 py-1.5 border border-slate-700/90"
        style={{ boxShadow: 'var(--ws-shadow-hud)' }}
      >
        <button
          type="button"
          onClick={() => setCameraViewMode('auto')}
          title="Fit entire piping model to viewport"
          className="ws-btn ws-btn-sm ws-btn-primary"
        >
          <Maximize2 size={12} aria-hidden="true" />
          <span>Auto Center</span>
        </button>
        <button
          type="button"
          onClick={() => setCameraViewMode('selected')}
          title="Zoom camera to selected node or segment"
          className="ws-btn ws-btn-sm"
        >
          <Crosshair size={12} aria-hidden="true" />
          <span>Zoom Selected</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setCameraViewMode('none');
            setActiveTool(activeTool === 'marquee' ? 'select' : 'marquee');
          }}
          title="Click and drag to box-zoom"
          className={`ws-btn ws-btn-sm ${activeTool === 'marquee' ? 'ws-btn-danger' : ''}`}
        >
          <BoxSelect size={12} aria-hidden="true" />
          <span>Marquee</span>
        </button>

        <div className="w-px h-4 bg-slate-700 mx-0.5" aria-hidden="true" />

        <div className="inline-flex items-center rounded bg-slate-950/80 border border-slate-800 p-0.5 gap-0.5">
          <button
            type="button"
            onClick={() => setCameraViewMode('top')}
            className="px-2 py-0.5 rounded text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            Top
          </button>
          <button
            type="button"
            onClick={() => setCameraViewMode('front')}
            className="px-2 py-0.5 rounded text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            Front
          </button>
          <button
            type="button"
            onClick={() => setCameraViewMode('iso')}
            className="px-2 py-0.5 rounded text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            Iso
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsOrtho(prev => !prev);
            setCameraViewMode('auto');
          }}
          title="Toggle Orthographic / Perspective projection"
          className={`ws-btn ws-btn-sm ${isOrtho ? 'ws-btn-success' : ''}`}
        >
          {isOrtho ? <Box size={12} aria-hidden="true" /> : <Compass size={12} aria-hidden="true" />}
          <span>{isOrtho ? 'Ortho' : 'Persp'}</span>
        </button>
        <DeflectedShapeToggle />

        <div className="w-px h-4 bg-slate-700 mx-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={() => setActiveTool(activeTool === 'anchor' ? 'select' : 'anchor')}
          title="Click a node to convert it to a fixed anchor"
          className={`ws-btn ws-btn-sm ${activeTool === 'anchor' ? 'ws-btn-danger' : ''}`}
        >
          <Anchor size={12} aria-hidden="true" />
          <span>Add Anchor</span>
        </button>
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
            <p className="m-0 mb-4 text-xs text-slate-300 leading-relaxed">
              Import geometry from Home/Viewer, Sketcher, or PCF to begin 3D screening.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="ws-btn ws-btn-sm ws-btn-primary"
              >
                <FolderOpen size={12} aria-hidden="true" />
                <span>Home / Viewer</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('sketcher')}
                className="ws-btn ws-btn-sm"
              >
                <PenTool size={12} aria-hidden="true" />
                <span>Open Sketcher</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('pcf')}
                className="ws-btn ws-btn-sm"
              >
                <Table size={12} aria-hidden="true" />
                <span>PCF Table</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <Canvas
        frameloop={large ? 'demand' : 'always'}
        dpr={large ? 1 : [1, 2]}
        onPointerMissed={() => {
          if (activeTool === 'select') clearSelection();
        }}
      >
        {isOrtho ? (
          <OrthographicCamera makeDefault position={[5000, 5000, 5000]} />
        ) : (
          <PerspectiveCamera makeDefault position={[5000, 5000, 5000]} fov={50} />
        )}

        <CameraController large={large} orthographic={isOrtho} />

        <ambientLight intensity={0.55} />
        <directionalLight position={[10, 10, 5]} intensity={1} />
        <Grid
          position={[0, -500, 0]}
          args={[50000, 50000]}
          sectionSize={1000}
          cellColor="#1e293b"
          sectionColor="#334155"
          fadeDistance={30000}
        />

        <GizmoHelper alignment="bottom-right" margin={[68, 68]}>
          <GizmoViewport axisColors={['#ef4444', '#22c55e', '#3b82f6']} labelColor="#f8fafc" />
        </GizmoHelper>

        {activeTool === 'anchor' && <InteractivePlane />}

        <MarqueeZoom />

        <Suspense fallback={null}>
          <group>
            {large ? <LargeModelMeshes nodes={nodes} nodeEntries={nodeEntries} segments={segments} /> : <>
              {nodeEntries.map(([id, n]) => (
                <NodeMesh key={id} id={id} pos={n.pos} type={n.type} label={n.label} />
              ))}
              {segments.map(segment => {
                const startNode = nodes[segment.startNode], endNode = nodes[segment.endNode];
                return startNode && endNode && <SegmentMesh key={segment.id} segment={segment}
                  startPos={startNode.pos} endPos={endNode.pos} />;
              })}
            </>}
            {supports.entries.map(({ id, node, segments: attached }) =>
              <SupportGlyph key={id} id={id} node={node} nodes={nodes} segments={attached} span={supports.span} />)}
            {selectedSourceNode && <SourceRestraintGlyph id={selectedSourceNode} nodes={nodes} segments={segments} verticalAxis={verticalAxis}/>}
            <DeflectedShape />
          </group>
        </Suspense>
      </Canvas>
      <MarqueeOverlay />
    </div>
  );
};
