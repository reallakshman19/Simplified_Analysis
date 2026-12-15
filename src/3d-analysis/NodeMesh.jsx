import React, { useState } from 'react';
import { Html, Outlines } from '@react-three/drei';
import { useAnalysisStore } from './AnalysisStore';
import { nodeAppearance } from './view/modelAppearance.js';

export const NodeMesh = ({ id, pos, type, label }) => {
  const [hovered, setHovered] = useState(false);
  const isSelected = useAnalysisStore(s => s.selectedNodeId === id);
  const setSelectedNode = useAnalysisStore(s => s.setSelectedNode);
  const isSnapped = useAnalysisStore(s => s.snapNodeId === id);
  const setSnapNodeId = useAnalysisStore(s => s.setSnapNodeId);
  const source = useAnalysisStore(s=>s.nodes[id]?.meta?.uxmlSupportRecords ?? s.nodes[id]?.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords ?? s.nodes[id]?.rawProperties?.sketcherSourceMeta?.sourceSupportEvidence);
  const {color,radius:normalRadius}=nodeAppearance(type,isSnapped);
  const radius=source?.length?(isSelected?30:22):normalRadius;

  const activeTool = useAnalysisStore(s => s.activeTool);
  const convertNodeToAnchor = useAnalysisStore(s => s.convertNodeToAnchor);

  const handleClick = (e) => {
      e.stopPropagation();
      if (activeTool === 'anchor' && type !== 'anchor') {
          convertNodeToAnchor(id);
      } else {
          setSelectedNode(id);
      }
  };

  return (
    <mesh
      position={pos}
      onClick={handleClick}
      onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          setSnapNodeId(id);
          if (activeTool === 'anchor' && type !== 'anchor') document.body.style.cursor = 'crosshair';
      }}
      onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
          if (useAnalysisStore.getState().snapNodeId === id) setSnapNodeId(null);
          if (activeTool === 'anchor') document.body.style.cursor = 'default';
      }}
    >
      <sphereGeometry args={[radius, 32, 32]} />
      <meshStandardMaterial
        color={color}
        emissive={hovered ? color : '#000000'}
        emissiveIntensity={0.3}
      />
      {isSelected && <Outlines color="white" thickness={0.1} />}
      {(!source?.length||!isSelected)&&<Html position={[0, radius + 50, 0]} center zIndexRange={[5, 0]}>
        <div style={{ color: '#fff', background: 'rgba(2, 6, 23, 0.85)', border: '1px solid rgba(51, 65, 85, 0.8)', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
          {label || id}
        </div>
      </Html>}
    </mesh>
  );
};
