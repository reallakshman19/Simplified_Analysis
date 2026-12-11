import { segmentById } from './advanced/modelIndex.js';
import { visibleHit } from './advanced/SectionPlanes.jsx';
import React, { useState } from 'react';
import * as THREE from 'three';
import { Html,Outlines } from '@react-three/drei';
import {pipeLabel} from './workspace/labelPolicy.js';
import {useViewOptions} from './view/viewOptions.js';
import {movementOfSegment,moveColor,legRatio} from './view/resultView.js';
import {hoverMesh,clearHover,openContext} from './view/meshInteraction.js';
import { useAnalysisStore } from './AnalysisStore';

const COLORS = {
  PIPE: '#60a5fa', // Light Blue (better contrast against dark background)
  ELBOW: '#4ade80', // Light Green
  BEND: '#4ade80',
  TEE: '#f472b6', // Light Pink
  VALVE: '#fb923c', // Light Orange
  FLANGE: '#c084fc', // Light Purple
  REDUCER: '#fcd34d', // Light Yellow
  SUPPORT: '#94a3b8' // Light Slate
};

export const SegmentMesh = ({ id, startPos, endPos, compType, length_in, view, comparisonColor }) => {
  const [hovered, setHovered] = useState(false);
  const browserHover=useAnalysisStore(s=>s.hoverId===id);
  const isSelected = useAnalysisStore(s => s.selectedSegmentIds.has(id));
  const toggleSegmentSelection = useAnalysisStore(s => s.toggleSegmentSelection);
  const colorMode = useAnalysisStore(s => s.colorMode);
  const showPipeLabels=useViewOptions(s=>s.showPipeLabels);
  const activeTool = useAnalysisStore(s => s.activeTool);
  const splitSegmentAtPoint = useAnalysisStore(s => s.splitSegmentAtPoint);
  const segmentData = useAnalysisStore(s => segmentById(s.segments,id));



  const startVec = new THREE.Vector3(...startPos);
  const endVec = new THREE.Vector3(...endPos);
  const diff = new THREE.Vector3().subVectors(endVec, startVec);
  const length = diff.length();
  const mid = startVec.clone().add(diff.clone().multiplyScalar(0.5));

  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    diff.clone().normalize()
  );

  const legResults = useAnalysisStore(s => s.legResults);
  const params = useAnalysisStore(s => s.params);
  // Stress method "B31.3 code stress": colour by the worst code ratio of this segment (SUS, EXP, OCC).
  const codeRatio = useAnalysisStore(s => (s.calcMethod === 'CODE_PCD' ? s.codeStress?.ratios?.[id] : undefined));
  const byCode = useAnalysisStore(s => s.calcMethod === 'CODE_PCD');

  let baseColor = COLORS[compType] || COLORS.PIPE;

  if (colorMode === 'stress' && byCode) {
      if (Number.isFinite(codeRatio)) baseColor = codeRatio < 0.5 ? '#32cd32' : codeRatio < 1.0 ? '#ffff00' : '#ff0000';
      else baseColor = '#475569'; // no ratio yet (running, or no source on the allowables)
  } else if (colorMode === 'stress') {
      // Allow for both GC3D (legId, Sb_psi) and Extended (id, ratio, stress) formats
      const res = legResults.find(r => r.legId === id || r.id === id);
      const SA = params.Sa_psi;
      if (res) {
          const ratio = legRatio(res, SA);

          if (!Number.isFinite(ratio)) baseColor = '#475569';
          else if (ratio < 0.5) baseColor = '#32cd32'; // LimeGreen (< 50%)
          else if (ratio < 1.0) baseColor = '#ffff00'; // Yellow (50% - 99%)
          else baseColor = '#ff0000'; // Red (>= 100%)
      } else {
          baseColor = '#475569'; // Grey out if no data
      }
  }

  if(colorMode==='disp')baseColor=moveColor(segmentData?movementOfSegment(segmentData,view?.current?.nodeDisplacements):null,view?.maximum);
  const color = comparisonColor??baseColor;

  // Dynamic radius based on segment OD if available, otherwise fallback to 80
  const radius = segmentData?.od_in ? (segmentData.od_in * 25.4) / 2 : 80;

  return (
    <group position={mid} quaternion={quaternion}>
      <mesh
        userData={{ isSegment: true, id }}
        onClick={(e) => {
          if(!visibleHit(e))return;
          e.stopPropagation();
          if(activeTool==='support'){const kind=useViewOptions.getState().supportToolKind;if(kind&&e.point)splitSegmentAtPoint(id,e.point,kind);}
          else if (activeTool === 'anchor') {
              if (e.point) splitSegmentAtPoint(id, e.point);
          } else {
              toggleSegmentSelection(id, e.shiftKey || e.ctrlKey || e.metaKey);
          }
        }}
        onDoubleClick={e=>{if(visibleHit(e)&&activeTool==='select'){e.stopPropagation();const s=useAnalysisStore.getState();s.selectSegments([id],false);s.requestCamera('selected');}}}
        onPointerMove={e=>hoverMesh(e,'pipe',id)} onContextMenu={e=>openContext(e,'pipe',id)}
        onPointerOver={(e) => {
          if(!visibleHit(e))return;
          e.stopPropagation();
          setHovered(true);
          if (activeTool === 'anchor') document.body.style.cursor = 'crosshair';
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);clearHover('pipe',id);
          if (activeTool === 'anchor') document.body.style.cursor = 'default';
        }}
      >
        <cylinderGeometry args={[radius, radius, length, 16]} />
        <meshStandardMaterial color={color} roughness={0.3} metalness={0.2} emissive={hovered||browserHover?'#444444':'#000000'} />
        {isSelected&&<Outlines color="white" thickness={3}/>}
      </mesh>
      {isSelected && (
        <Html position={[0, 0, radius + 50]} center zIndexRange={[5, 0]}>
          <div style={{ color: '#fff', background: 'rgba(2, 6, 23, 0.88)', border: '1px solid rgba(51, 65, 85, 0.85)', padding: '4px 8px', borderRadius: '4px', fontSize: '12px', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
            {showPipeLabels&&<>{pipeLabel(segmentData,byCode?codeRatio:legRatio(legResults.find(r=>r.legId===id||r.id===id),params.Sa_psi),colorMode)} · </>}L={((length_in || 0) * 25.4).toFixed(0)}mm ({(length_in || 0).toFixed(1)}in)
          </div>
        </Html>
      )}
    </group>
  );
};
