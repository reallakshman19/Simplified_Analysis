import React, { useState } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { useAnalysisStore } from './AnalysisStore';
import { componentDisplaySize, componentShape, legRatio, segmentColor } from './view/modelAppearance.js';
import ComponentGeometry from './view/ComponentGeometry.jsx';

export const SegmentMesh = ({ segment, startPos, endPos }) => {
  const { id, compType, length_in } = segment;
  const [hovered, setHovered] = useState(false);
  const isSelected = useAnalysisStore(s => s.selectedSegmentIds.has(id));
  const toggleSegmentSelection = useAnalysisStore(s => s.toggleSegmentSelection);
  const colorMode = useAnalysisStore(s => s.colorMode);
  const activeTool = useAnalysisStore(s => s.activeTool);
  const splitSegmentAtPoint = useAnalysisStore(s => s.splitSegmentAtPoint);

  const startVec = new THREE.Vector3(...startPos);
  const endVec = new THREE.Vector3(...endPos);
  const diff = new THREE.Vector3().subVectors(endVec, startVec);
  const length = diff.length();
  const mid = startVec.clone().add(diff.clone().multiplyScalar(0.5));

  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    diff.clone().normalize()
  );

  const ratio = useAnalysisStore(s => {
    if (s.colorMode !== 'stress') return undefined;
    if (s.calcMethod === 'CODE_PCD') return s.codeStress?.ratios?.[id];
    return legRatio(s.legResults.find(r => r.legId === id || r.id === id), s.params.Sa_psi);
  });
  const baseColor = segmentColor(compType, colorMode, ratio);

  const color = isSelected ? '#ffa500' : (hovered ? '#ffffff' : baseColor);

  const shape = componentShape(compType);
  const [radius, displayLength] = componentDisplaySize(segment, length, shape);

  return (
    <group position={mid} quaternion={quaternion}>
      <mesh
        userData={{ isSegment: true, id }}
        scale={[radius, displayLength, radius]}
        onClick={(e) => {
          e.stopPropagation();
          if (activeTool === 'anchor') {
              if (e.point) splitSegmentAtPoint(id, e.point);
          } else {
              toggleSegmentSelection(id, e.shiftKey || e.ctrlKey || e.metaKey);
          }
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          if (activeTool === 'anchor') document.body.style.cursor = 'crosshair';
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
          if (activeTool === 'anchor') document.body.style.cursor = 'default';
        }}
      >
        <ComponentGeometry valve={shape === 'VALVE'} />
        <meshStandardMaterial color={color} roughness={0.3} metalness={0.2} />
      </mesh>
      {isSelected && (
        <Html position={[0, 0, radius + 50]} center zIndexRange={[5, 0]}>
          <div style={{ color: '#fff', background: 'rgba(2, 6, 23, 0.88)', border: '1px solid rgba(51, 65, 85, 0.85)', padding: '4px 8px', borderRadius: '4px', fontSize: '12px', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
            L={((length_in || 0) * 25.4).toFixed(0)}mm ({(length_in || 0).toFixed(1)}in)
          </div>
        </Html>
      )}
    </group>
  );
};
