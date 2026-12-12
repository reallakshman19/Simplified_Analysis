import {useAdvancedView} from '../advanced/viewStore.js';
import {visibility,insideSection} from '../advanced/section.js';
import React,{useMemo} from 'react';
import {isImperial} from '../advanced/units.js';
import * as THREE from 'three';
import {Html} from '@react-three/drei';
import {useAnalysisStore} from '../AnalysisStore';
import {useViewOptions} from './viewOptions.js';
import {useResultView} from './useResultView.js';
import {supportArrows} from './loadArrows.js';
export function SupportLoadArrows({onSelect}) {
 const view=useResultView(),{nodes,segments,verticalAxis,unitSystem,activeTool}=useAnalysisStore();
 const scale=useViewOptions(s=>s.symbolScale),show=useViewOptions(s=>s.showLoads);
 const {hidden,isolated,section}=useAdvancedView();
 const shown=useMemo(()=>visibility(nodes,segments,hidden,isolated),[nodes,segments,hidden,isolated]);
 const caseId=view.supportLoads?.loadCases ? view.current?.id : null;
 const rows=useMemo(()=>show?supportArrows({loads:view.supportLoads,caseId,nodes,segments,verticalAxis,scale}):[],[show,view.supportLoads,caseId,nodes,segments,verticalAxis,scale]);
 return rows.filter(a=>shown.nodes[a.nodeId]&&insideSection(nodes[a.nodeId].pos,section)).map(a=>{
  const value=isImperial(unitSystem)?`${(a.magnitude/4.4482216153).toFixed(1)} lbf`:`${(a.magnitude/1000).toFixed(2)} kN`;
  const tag=nodes[a.nodeId].supportTag||a.nodeId;
  return <group key={a.nodeId} position={nodes[a.nodeId].pos} userData={{supportLoad:a.nodeId,force:a.force}}>
   <arrowHelper args={[new THREE.Vector3(...a.direction),new THREE.Vector3(),a.length,0xf59e0b,Math.min(a.length*.4,a.od*.4),a.od*.16]}/>
   <Html position={a.direction.map(x=>x*a.length)} style={{pointerEvents:activeTool==='select'?'auto':'none'}}>
    <button type="button" aria-label={`Open ${caseId||'weight-only'} load for ${tag}`} title={caseId ? 'Support force on pipe' : 'Weight-only support force on pipe'}
      data-testid={`3d-simplified-load-marker-${a.nodeId}`} disabled={activeTool!=='select'}
      className="text-xs whitespace-nowrap rounded px-1 bg-slate-900 text-amber-300 hover:text-white focus-visible:outline focus-visible:outline-amber-300"
      onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();onSelect?.(a.nodeId,caseId);}}>{value}</button>
   </Html>
  </group>;
 });
}
