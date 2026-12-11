import {visibleHit} from './advanced/SectionPlanes.jsx';
import React,{useMemo} from 'react';
import {Outlines} from '@react-three/drei';
import {hoverMesh,clearHover,openContext} from './view/meshInteraction.js';
import {moveColor,magnitude} from './view/resultView.js';
import * as THREE from 'three';
import {useViewOptions} from './view/viewOptions.js';
import { useAnalysisStore } from './AnalysisStore';
export function ElbowMesh({arc,view,comparisonColor}){
  const mode=useAnalysisStore(s=>s.colorMode),method=useAnalysisStore(s=>s.calcMethod);
  const code=useAnalysisStore(s=>s.codeStress?.ratios),leg=useAnalysisStore(s=>s.legResults),sa=useAnalysisStore(s=>s.params.Sa_psi);
  const selected=useAnalysisStore(s=>s.selectedNodeId===arc.corner),hovered=useAnalysisStore(s=>s.hoverId===arc.corner);
  const curve=useMemo(()=>new THREE.CatmullRomCurve3(arc.points.map(p=>new THREE.Vector3(...p))),[arc]);
  let color='#4ade80';if(mode==='stress'){
    const values=arc.legs.map(id=>{if(method==='CODE_PCD')return code?.[id];const r=leg.find(v=>v.legId===id||v.id===id);return r?.ratio??(r&&sa>0?r.Sb_psi/sa:undefined);}).filter(Number.isFinite);
    const r=Math.max(...values);color=!values.length?'#475569':r<.5?'#32cd32':r<1?'#ffff00':'#ff0000';
  }
  if(mode==='disp'){const m=magnitude(view.ds?.[arc.corner]);color=moveColor(m,view.maximum);}
  const select=e=>{if(!visibleHit(e))return false;e.stopPropagation();const s=useAnalysisStore.getState();if(s.activeTool==='support')s.setNodeSupport(arc.corner,{type:useViewOptions.getState().supportToolKind});s.setSelectedNode(arc.corner);return true;};
  return <mesh userData={{elbow:arc.corner,solverReason:arc.solverReason}} onClick={select} onPointerMove={e=>hoverMesh(e,'elbow',arc.corner,arc)} onPointerOut={()=>clearHover('elbow',arc.corner)} onContextMenu={e=>openContext(e,'elbow',arc.corner)} onDoubleClick={e=>{if(select(e))useAnalysisStore.getState().requestCamera('selected');}}>
    <tubeGeometry args={[curve,2*arc.points.length,arc.od_mm/2,16,false]}/><meshStandardMaterial color={comparisonColor??color} emissive={selected||hovered?'#aaaaaa':'#000000'} emissiveIntensity={.3}/>
  {selected&&<Outlines color="white" thickness={3}/>}</mesh>;
}
