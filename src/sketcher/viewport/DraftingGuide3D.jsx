import React, { useMemo } from 'react';
import { Html, Line } from '@react-three/drei';
import { useSketchStore } from '../SketcherStore';
import { useSketchViewportStore } from './viewportUiStore.js';
import { resolveDraftingTarget as resolveDraftTarget } from '../commands/draftingCoordinates.js';

function dominantAxisLabel(dx, dy, dz) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const az = Math.abs(dz);
  const max = Math.max(ax, ay, az);
  if (max < 1) return '';
  if (ax === max && ay < 0.5 && az < 0.5) return dx >= 0 ? '+X' : '-X';
  if (ay === max && ax < 0.5 && az < 0.5) return dy >= 0 ? '+Y' : '-Y';
  if (az === max && ax < 0.5 && ay < 0.5) return dz >= 0 ? '+Z' : '-Z';
  return '3D';
}

export function DraftingGuide3D() {
  const activeTool = useSketchStore((s) => s.activeTool);
  const draftingState = useSketchStore((s) => s.draftingState);
  const nodes = useSketchStore((s) => s.nodes);
  const snapNodeId = useSketchStore((s) => s.snapNodeId);
  const workingPlane = useSketchStore((s) => s.workingPlane);
  const workingElevation = useSketchStore((s) => s.workingElevation);
  const orthoMode = useSketchStore((s) => s.orthoMode);
  const snapToGrid = useSketchStore((s) => s.snapToGrid);
  const gridSize = useSketchStore((s) => s.gridSize);
  const cursorWorld = useSketchViewportStore((s) => s.cursorWorld);

  const enabled = activeTool === 'draw_pipe' || activeTool === 'add_node';
  const startNode = draftingState?.isDrawing && draftingState?.startNodeId ? nodes[draftingState.startNodeId] : null;
  const snapNode = snapNodeId && nodes[snapNodeId] ? nodes[snapNodeId] : null;

  const target = useMemo(() => {
    if (!enabled) return null;
    if (snapNode) return { targetId: snapNodeId, pos: snapNode.pos };
    if (!cursorWorld) return null;
    const snapFn = (v) => (snapToGrid ? Math.round(v / gridSize) * gridSize : v);
    return resolveDraftTarget({
      point: cursorWorld,
      plane: workingPlane,
      elevation: workingElevation,
      start: startNode?.pos,
      snapNode: null,
      shift: orthoMode,
      alt: false,
      snap: snapFn,
    });
  }, [enabled, snapNode, snapNodeId, cursorWorld, workingPlane, workingElevation, startNode?.pos, orthoMode, snapToGrid, gridSize]);

  if (!enabled) return null;

  const endPos = target?.pos || null;
  const startPos = startNode?.pos || null;
  let len = 0;
  let dx = 0;
  let dy = 0;
  let dz = 0;
  let axis = '';
  let mid = null;
  if (startPos && endPos) {
    dx = endPos[0] - startPos[0];
    dy = endPos[1] - startPos[1];
    dz = endPos[2] - startPos[2];
    len = Math.hypot(dx, dy, dz);
    axis = dominantAxisLabel(dx, dy, dz);
    mid = [(startPos[0] + endPos[0]) * 0.5, (startPos[1] + endPos[1]) * 0.5, (startPos[2] + endPos[2]) * 0.5];
  }

  return (
    <group>
      {startPos && (
        <>
          <Line
            points={[
              [startPos[0] - 4000, startPos[1], startPos[2]],
              [startPos[0] + 4000, startPos[1], startPos[2]],
            ]}
            color="#ef4444"
            lineWidth={1}
            transparent
            opacity={0.28}
            dashed
            dashSize={80}
            gapSize={80}
          />
          <Line
            points={[
              [startPos[0], startPos[1] - 4000, startPos[2]],
              [startPos[0], startPos[1] + 4000, startPos[2]],
            ]}
            color="#22c55e"
            lineWidth={1}
            transparent
            opacity={0.28}
            dashed
            dashSize={80}
            gapSize={80}
          />
          <Line
            points={[
              [startPos[0], startPos[1], startPos[2] - 4000],
              [startPos[0], startPos[1], startPos[2] + 4000],
            ]}
            color="#3b82f6"
            lineWidth={1}
            transparent
            opacity={0.28}
            dashed
            dashSize={80}
            gapSize={80}
          />
        </>
      )}

      {startPos && endPos && len > 0.1 && (
        <>
          <Line
            points={[startPos, endPos]}
            color="#38bdf8"
            lineWidth={2.5}
            dashed
            dashSize={120}
            gapSize={60}
          />
          <Html position={mid} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
            <div className="px-2 py-0.5 rounded bg-slate-950/90 border border-sky-400/70 text-[11px] font-mono text-sky-100 whitespace-nowrap shadow-lg">
              <span className="font-semibold text-sky-300">{Math.round(len)} mm</span>
              {axis ? <span className="ml-1.5 text-emerald-300">{axis}</span> : null}
              {snapNodeId ? <span className="ml-1.5 text-amber-300">SNAP {snapNodeId}</span> : null}
            </div>
          </Html>
        </>
      )}

      {snapNode && (
        <mesh position={snapNode.pos}>
          <sphereGeometry args={[28, 14, 14]} />
          <meshBasicMaterial color="#fde047" wireframe transparent opacity={0.9} />
        </mesh>
      )}

      {endPos && !snapNode && (
        <mesh position={endPos}>
          <sphereGeometry args={[18, 12, 12]} />
          <meshBasicMaterial color={activeTool === 'add_node' ? '#f59e0b' : '#38bdf8'} transparent opacity={0.85} />
        </mesh>
      )}
    </group>
  );
}
