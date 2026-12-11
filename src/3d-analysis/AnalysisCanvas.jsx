import React, { Suspense, useEffect, useRef } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, PerspectiveCamera, OrthographicCamera, GizmoHelper, GizmoViewport } from '@react-three/drei';
import * as THREE from 'three';
import { Anchor, Box, BoxSelect, Compass, Crosshair, Layers, Maximize2, PenTool, Table, FolderOpen } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAnalysisStore } from './AnalysisStore';
import { NodeMesh } from './NodeMesh';
import { SupportGlyph } from './SupportGlyph.jsx';
import { SegmentMesh } from './SegmentMesh';
import { MarqueeZoom } from './MarqueeZoom';
import { DeflectedShape, DeflectedShapeToggle } from './DeflectedShape.jsx';

const CameraController = () => {
  const { camera } = useThree();
  const controlsRef = useRef();

  const selectedSegmentIds = useAnalysisStore((s) => s.selectedSegmentIds);
  const selectedNodeId = useAnalysisStore((s) => s.selectedNodeId);
  const nodes = useAnalysisStore((s) => s.nodes);
  const cameraViewMode = useAnalysisStore((s) => s.cameraViewMode);

  const targetCenter = useRef(new THREE.Vector3(0, 0, 0));
  const targetDistance = useRef(10000);
  const targetPosition = useRef(new THREE.Vector3(5000, 5000, 5000));

  useEffect(() => {
    const box = new THREE.Box3();
    let hasSelection = false;

    if (selectedNodeId && nodes[selectedNodeId]) {
      const pos = nodes[selectedNodeId].pos;
      box.expandByPoint(new THREE.Vector3(pos[0], pos[1], pos[2]));
      hasSelection = true;
    } else if (selectedSegmentIds.size > 0) {
      selectedSegmentIds.forEach((id) => {
        const seg = useAnalysisStore.getState().segments.find((s) => s.id === id);
        if (seg) {
          const n1 = nodes[seg.startNode];
          const n2 = nodes[seg.endNode];
          if (n1) box.expandByPoint(new THREE.Vector3(...n1.pos));
          if (n2) box.expandByPoint(new THREE.Vector3(...n2.pos));
        }
      });
      if (!box.isEmpty()) hasSelection = true;
    }

    if (!hasSelection || cameraViewMode === 'auto' || ['top', 'front', 'iso'].includes(cameraViewMode)) {
      const nodeValues = Object.values(nodes);
      if (nodeValues.length > 0) {
        nodeValues.forEach((n) => box.expandByPoint(new THREE.Vector3(...n.pos)));
      } else {
        box.min.set(-100, -100, -100);
        box.max.set(100, 100, 100);
      }
    }

    box.getCenter(targetCenter.current);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const safeMaxDim = maxDim === 0 ? 1000 : maxDim;

    const fov = (camera.type === 'PerspectiveCamera' ? camera.fov : 50) * (Math.PI / 180);
    const boundingSphereRadius = (safeMaxDim / 2) * Math.sqrt(3);
    const dist = (boundingSphereRadius * 1.2) / Math.sin(fov / 2);
    targetDistance.current = Math.max(dist, 1500);

    if (cameraViewMode === 'iso' || cameraViewMode === 'auto') {
      const offset = Math.sqrt((targetDistance.current * targetDistance.current) / 3);
      targetPosition.current.set(
        targetCenter.current.x + offset,
        targetCenter.current.y + offset,
        targetCenter.current.z + offset,
      );
    } else if (cameraViewMode === 'top') {
      targetPosition.current.set(
        targetCenter.current.x,
        targetCenter.current.y + targetDistance.current,
        targetCenter.current.z,
      );
    } else if (cameraViewMode === 'front') {
      targetPosition.current.set(
        targetCenter.current.x,
        targetCenter.current.y,
        targetCenter.current.z + targetDistance.current,
      );
    } else if (cameraViewMode === 'selected') {
      const currentDir = new THREE.Vector3()
        .subVectors(camera.position, controlsRef.current?.target || targetCenter.current)
        .normalize();
      if (currentDir.length() < 0.1) currentDir.set(1, 1, 1).normalize();
      targetPosition.current.copy(targetCenter.current).add(currentDir.multiplyScalar(targetDistance.current));
    }

    if (!box.isEmpty()) {
      camera.near = Math.max(1, safeMaxDim * 0.001);
      camera.far = Math.max(safeMaxDim * 100, targetDistance.current * 10);
      camera.updateProjectionMatrix();

      if (controlsRef.current) {
        controlsRef.current.maxDistance = camera.far * 0.9;
      }
    }
  }, [selectedNodeId, selectedSegmentIds, nodes, camera, cameraViewMode]);

  useFrame((state, delta) => {
    if (!controlsRef.current) return;
    const lerpFactor = 1 - Math.exp(-4 * delta);
    controlsRef.current.target.lerp(targetCenter.current, lerpFactor);

    if (cameraViewMode !== 'none') {
      camera.position.lerp(targetPosition.current, lerpFactor);
      if (camera.position.distanceTo(targetPosition.current) < 10) {
        useAnalysisStore.getState().setCameraViewMode('none');
      }
    }

    controlsRef.current.update();
  });

  return <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.1} />;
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

  const isEmpty = segments.length === 0 || Object.keys(nodes).length === 0;

  return (
    <div className="flex-1 relative min-w-0 min-h-0 bg-[#020617] overflow-hidden">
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
          onClick={() => setActiveTool(activeTool === 'marquee' ? 'select' : 'marquee')}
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
          onClick={() => setIsOrtho((prev) => !prev)}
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
        onPointerMissed={() => {
          if (activeTool === 'select') clearSelection();
        }}
      >
        {isOrtho ? (
          <OrthographicCamera makeDefault position={[5000, 5000, 5000]} zoom={0.1} />
        ) : (
          <PerspectiveCamera makeDefault position={[5000, 5000, 5000]} fov={50} />
        )}

        <CameraController />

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
            {Object.entries(nodes).map(([id, n]) => (
              <NodeMesh key={id} id={id} pos={n.pos} type={n.type} label={n.label} />
            ))}
            {Object.entries(nodes).map(([id, n]) => <SupportGlyph key={`g-${id}`} id={id} node={n} />)}
            {segments.map((s) => {
              const startNode = nodes[s.startNode];
              const endNode = nodes[s.endNode];
              if (!startNode || !endNode) return null;
              return (
                <SegmentMesh
                  key={s.id}
                  id={s.id}
                  startPos={startNode.pos}
                  endPos={endNode.pos}
                  compType={s.compType}
                  length_in={s.length_in}
                />
              );
            })}
            <DeflectedShape />
          </group>
        </Suspense>
      </Canvas>
    </div>
  );
};
