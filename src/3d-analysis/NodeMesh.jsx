import {useViewOptions} from './view/viewOptions.js';
import {showNodeLabel} from './workspace/labelPolicy.js';
import {nodeRadius,labelVisible} from './view/resultView.js';
import {supportKind} from './model/supportPresets.js';
import {hoverMesh,clearHover,openContext} from './view/meshInteraction.js';
import {upVector} from './view/cameraMath.js';
import { visibleHit } from './advanced/sectionHit.js';
import React, { useState } from 'react';
import { Html, Outlines } from '@react-three/drei';
import { useAnalysisStore } from './AnalysisStore';

export const NodeMesh = ({ id, pos, type, label, nodeCount, autoLabel }) => {
  const [hovered, setHovered] = useState(false);
  const browserHover=useAnalysisStore(s=>s.hoverId===id);
  const isSelected = useAnalysisStore(s => s.selectedNodeId === id);
  const setSelectedNode = useAnalysisStore(s => s.setSelectedNode);
  const isSnapped = useAnalysisStore(s => s.snapNodeId === id);
  const setSnapNodeId = useAnalysisStore(s => s.setSnapNodeId);


  const node=useAnalysisStore(s=>s.nodes[id]),segments=useAnalysisStore(s=>s.segments),count=nodeCount,vertical=useAnalysisStore(s=>s.verticalAxis),labels=useViewOptions(s=>s.labels);
  const isSupport=!!supportKind(node?.supportType||node?.type);
  // Supports take their symbol's colour (GraphicMappingProtocol.v1).
  let color = { rest: '#f8c34a', guide: '#18d5c0', spring: '#d273ff' }[supportKind(node?.supportType||node?.type)] ?? '#ffa500'; // free
  let radius = nodeRadius(id,node??{type},segments)??15;
  if (type === 'anchor') { color = '#1e90ff'; }
  else if (type === 'elbow') { color = '#800080'; }
  else if (type === 'tee') { color = '#ffd700'; }

  if (isSnapped) {
    color = '#ef4444'; // Red for snap

  }

  const activeTool = useAnalysisStore(s => s.activeTool);
  const convertNodeToAnchor = useAnalysisStore(s => s.convertNodeToAnchor);

  const handleClick = (e) => {
      if(!visibleHit(e))return;
      e.stopPropagation();
      const store = useAnalysisStore.getState();
      if(store.activeTool==='support'){store.setNodeSupport(id,{type:useViewOptions.getState().supportToolKind});setSelectedNode(id);}
      else if (store.activeTool === 'anchor' && type !== 'anchor') {
          convertNodeToAnchor(id);
      } else {
          setSelectedNode(id);
      }
  };

  return (
    <mesh
      position={pos}
      onClick={handleClick}
      onPointerMove={e=>hoverMesh(e,'node',id)} onContextMenu={e=>openContext(e,'node',id)}
      onDoubleClick={e=>{if(visibleHit(e)&&activeTool==='select'){e.stopPropagation();setSelectedNode(id);useAnalysisStore.getState().requestCamera('selected');}}}
      onPointerOver={(e) => {
          if(!visibleHit(e))return;
          e.stopPropagation();
          setHovered(true);
          setSnapNodeId(id);
          if (activeTool === 'anchor' && type !== 'anchor') document.body.style.cursor = 'crosshair';
      }}
      onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);clearHover('node',id);
          if (useAnalysisStore.getState().snapNodeId === id) setSnapNodeId(null);
          if (activeTool === 'anchor') document.body.style.cursor = 'default';
      }}
    >
      <sphereGeometry args={[radius, 32, 32]} />
      <meshStandardMaterial
        color={color}
        emissive={(hovered||browserHover) ? color : '#000000'}
        emissiveIntensity={0.3}
      />
      {isSelected && <Outlines color="white" thickness={3} />}
      {/* The ball is slim so the symbol's arrowheads show. Its click area is 0.85 of the pipe OD: looking partly along
          the pipe (the opening view of the L-bend) the pipe's own wall is 0.82 OD in front of the node. */}
      {isSupport && <mesh scale={0.85/0.53}><sphereGeometry args={[radius, 16, 16]} /><meshBasicMaterial visible={false} /></mesh>}
      {showNodeLabel(labels,autoLabel,isSupport,isSelected||hovered||browserHover)&&<Html position={upVector(vertical).map(x=>x*(radius+50))} center zIndexRange={[5, 0]} style={{pointerEvents:'none'}}>
        <div data-calc3d-label={id} data-label-priority={isSelected||hovered||browserHover?2:isSupport?1:0} style={{ color: '#fff', background: 'rgba(2, 6, 23, 0.85)', border: '1px solid rgba(51, 65, 85, 0.8)', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
          {label || id}
        </div>
      </Html>}
    </mesh>
  );
};
