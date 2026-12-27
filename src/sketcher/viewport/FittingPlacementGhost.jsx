import React,{useEffect,useMemo} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {localRenderPoint,renderOrigin} from './localRenderOrigin.js';
import {useSketchStore} from '../SketcherStore.js';
import {branchPreviewCurrent} from '../commands/generateCatalogueBranch.js';
const noPick=()=>{};
export function FittingPlacementGhost({preview}){return preview?<ActiveGhost preview={preview}/>:null;}
function ActiveGhost({preview}){
 const nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),interactionEpoch=useSketchStore(s=>s.interactionEpoch),modelRevision=useSketchStore(s=>s.modelRevision),selectedNodeId=useSketchStore(s=>s.selectedNodeId),selectedSegmentId=useSketchStore(s=>s.selectedSegmentId),interactionMode=useSketchStore(s=>s.interactionMode),activeTool=useSketchStore(s=>s.activeTool),sourceModel=useSketchStore(s=>s.sourceModel);
 const s={nodes,segments,interactionEpoch,modelRevision,selectedNodeId,selectedSegmentId,interactionMode,activeTool,sourceModel},invalidate=useThree(st=>st.invalidate);
 const current=preview?.kind==='catalogue'?preview.baseNodes===s.nodes&&preview.baseSegments===s.segments&&preview.epoch===s.interactionEpoch&&preview.selectedNodeId===s.selectedNodeId&&preview.selectedSegmentId===s.selectedSegmentId&&s.interactionMode==='edit'&&s.activeTool==='select':branchPreviewCurrent(s,preview);
 const geometry=useMemo(()=>{
   if(!current||!preview.lines?.length)return null;
   const origin=renderOrigin(preview.lines[0].points.slice(0,3)),positions=[],colors=[],ports=[];
   for(const l of preview.lines){
     const a=localRenderPoint(l.points.slice(0,3),origin),b=localRenderPoint(l.points.slice(3,6),origin);
     positions.push(...a,...b);const c=new THREE.Color(l.fitting?'#fbbf24':'#22d3ee');colors.push(c.r,c.g,c.b,c.r,c.g,c.b);
     if(l.fitting)ports.push(...a,...b);
   }
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
   const pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.Float32BufferAttribute(ports,3));return {g,pg,origin};
 },[current,preview]);
 useEffect(()=>{invalidate();return()=>{geometry?.g.dispose();geometry?.pg.dispose();invalidate();};},[geometry,invalidate]);
 return geometry?<group position={geometry.origin} renderOrder={25}>
   <lineSegments geometry={geometry.g} raycast={noPick}><lineBasicMaterial vertexColors depthTest={false} transparent opacity={.95}/></lineSegments>
   <points geometry={geometry.pg} raycast={noPick}><pointsMaterial color="#fbbf24" size={7} sizeAttenuation={false} depthTest={false}/></points>
 </group>:null;
}
