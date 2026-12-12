import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { indexedInstanceRaycast, refreshInstanceIndex } from '../../sketcher/viewport/instancePicking.js';
import { useAnalysisStore } from '../AnalysisStore';
import ComponentGeometry from './ComponentGeometry.jsx';
import { componentDisplaySize, componentShape, legRatio, nodeAppearance, segmentColor, segmentRadius } from './modelAppearance.js';

const UP = new THREE.Vector3(0, 1, 0);

function InstanceBatch({ rows, kind, colors, onPick, onHover, showHover }) {
  const mesh = useRef(null);
  const hovered = useRef(undefined);
  const invalidate = useThree(state => state.invalidate);

  useLayoutEffect(() => {
    if (!mesh.current) return;
    const transform = new THREE.Object3D();
    rows.forEach((row, i) => {
      transform.position.copy(row.position);
      transform.quaternion.copy(row.rotation);
      transform.scale.copy(row.scale);
      transform.updateMatrix();
      mesh.current.setMatrixAt(i, transform.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
    refreshInstanceIndex(mesh.current, [], true);
    hovered.current = undefined;
    invalidate();
  }, [rows, invalidate]);

  useLayoutEffect(() => {
    if (!mesh.current) return;
    const color = new THREE.Color();
    colors.forEach((value, i) => mesh.current.setColorAt(i, color.set(i === hovered.current && showHover ? '#fff' : value)));
    mesh.current.instanceColor.needsUpdate = true;
    invalidate();
  }, [colors, showHover, invalidate]);

  function highlight(index) {
    if (hovered.current === index) return;
    if (showHover) {
      const color = new THREE.Color();
      if (hovered.current !== undefined) mesh.current.setColorAt(hovered.current, color.set(colors[hovered.current]));
      if (index !== undefined) mesh.current.setColorAt(index, color.set('#fff'));
      mesh.current.instanceColor.needsUpdate = true;
      invalidate();
    }
    hovered.current = index;
    onHover?.(rows[index]?.id ?? null);
  }

  if (!rows.length) return null;
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, rows.length]} raycast={indexedInstanceRaycast}
      onClick={e => { e.stopPropagation(); if (rows[e.instanceId]) onPick(rows[e.instanceId], e); }}
      onPointerMove={e => { if (!e.buttons) { e.stopPropagation(); highlight(e.instanceId); } }}
      onPointerOut={e => { if (e.instanceId === hovered.current) highlight(undefined); }}>
      {kind === 'node' ? <sphereGeometry args={[1, 6, 4]} /> : <ComponentGeometry valve={kind === 'valve'} sides={10} />}
      <meshStandardMaterial roughness={0.3} metalness={0.2} />
    </instancedMesh>
  );
}

export function LargeModelMeshes({ nodes, nodeEntries, segments }) {
  const selectedNode = useAnalysisStore(state => state.selectedNodeId);
  const selectedSegments = useAnalysisStore(state => state.selectedSegmentIds);
  const snapped = useAnalysisStore(state => state.snapNodeId);
  const colorMode = useAnalysisStore(state => state.colorMode);
  const byCode = useAnalysisStore(state => state.calcMethod === 'CODE_PCD');
  const codeRatios = useAnalysisStore(state => state.codeStress?.ratios);
  const legResults = useAnalysisStore(state => state.legResults);
  const allowable = useAnalysisStore(state => state.params.Sa_psi);
  const { nodeRows, cylinders, valves, byId } = useMemo(() => {
    const pipeRadii = new Map();
    const cylinders = [], valves = [], byId = new Map();
    for (const segment of segments) {
      const a = nodes[segment.startNode], b = nodes[segment.endNode];
      if (!a || !b) continue;
      const start = new THREE.Vector3(...a.pos), end = new THREE.Vector3(...b.pos);
      const direction = end.clone().sub(start), length = direction.length();
      if (!(length > 0)) continue;
      const shape = componentShape(segment.compType);
      const [radius, displayLength] = componentDisplaySize(segment, length, shape);
      const row = { id: segment.id, segment, position: start.lerp(end, 0.5), length,
        rotation: new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize()),
        scale: new THREE.Vector3(radius, displayLength, radius) };
      (shape === 'VALVE' ? valves : cylinders).push(row);
      byId.set(row.id, row);
      const pipeRadius = segmentRadius(segment);
      for (const id of [segment.startNode, segment.endNode]) {
        pipeRadii.set(id, Math.max(pipeRadii.get(id) ?? 0, pipeRadius));
      }
    }
    const nodeRows = nodeEntries.map(([id, node]) => {
      const radius = node.type === 'anchor' ? 125 : Math.max(18, Math.min(70, (pipeRadii.get(id) ?? 80) * 0.42));
      return { id, type: node.type, position: new THREE.Vector3(...node.pos),
        rotation: new THREE.Quaternion(), scale: new THREE.Vector3(radius, radius, radius) };
    });
    return { nodeRows, cylinders, valves, byId };
  }, [nodes, nodeEntries, segments]);
  const nodeColors = useMemo(() => nodeRows.map(row => row.id === selectedNode
    ? '#fff' : row.type === 'free' ? '#64748b' : nodeAppearance(row.type).color), [nodeRows, selectedNode]);
  const segmentColors = useMemo(() => {
    const ratios = new Map();
    if (colorMode === 'stress' && !byCode) {
      for (const result of legResults) {
        for (const id of [result.legId, result.id]) {
          if (id != null && !ratios.has(id)) ratios.set(id, legRatio(result, allowable));
        }
      }
    }
    const colorsFor = rows => rows.map(row => selectedSegments.has(row.id) ? '#ffa500'
      : segmentColor(row.segment.compType, colorMode, byCode ? codeRatios?.[row.id] : ratios.get(row.id)));
    return { cylinder: colorsFor(cylinders), valve: colorsFor(valves) };
  }, [cylinders, valves, selectedSegments, colorMode, byCode, codeRatios, legResults, allowable]);

  const labelId = snapped ?? selectedNode;
  const labelNode = nodes[labelId];
  const selectedPipe = byId.get(selectedSegments.values().next().value);
  const labelStyle = { pointerEvents: 'none', whiteSpace: 'nowrap' };
  const pickSegment = (row, event) => {
    const state = useAnalysisStore.getState();
    if (state.activeTool === 'anchor') state.splitSegmentAtPoint(row.id, event.point);
    else if (state.activeTool === 'select') state.toggleSegmentSelection(row.id, event.shiftKey || event.ctrlKey || event.metaKey);
  };
  return (
    <>
      <InstanceBatch kind="node" rows={nodeRows} colors={nodeColors}
        onHover={id => {
          const state = useAnalysisStore.getState();
          if (id !== state.snapNodeId) state.setSnapNodeId(id);
        }}
        onPick={row => {
          const state = useAnalysisStore.getState();
          if (state.activeTool === 'anchor' && row.type !== 'anchor') state.convertNodeToAnchor(row.id);
          else if (state.activeTool === 'select') state.setSelectedNode(row.id);
        }} />
      <InstanceBatch kind="cylinder" rows={cylinders} colors={segmentColors.cylinder} onPick={pickSegment} showHover />
      <InstanceBatch kind="valve" rows={valves} colors={segmentColors.valve} onPick={pickSegment} showHover />
      {labelNode && <Html position={[labelNode.pos[0], labelNode.pos[1] + 300, labelNode.pos[2]]} center zIndexRange={[5, 0]} style={labelStyle}>
        <span className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-white">{labelNode.label || labelId}</span>
      </Html>}
      {selectedPipe && <Html position={selectedPipe.position} center zIndexRange={[5, 0]} style={labelStyle}>
        <span className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs text-white">L={selectedPipe.length.toFixed(0)}mm ({(selectedPipe.length / 25.4).toFixed(1)}in)</span>
      </Html>}
    </>
  );
}
