import {localRenderPoint,renderOrigin} from './localRenderOrigin.js';
import React,{useEffect,useMemo} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {useSketchStore} from '../SketcherStore';
import {previewIsCurrent} from '../commands/transformPreview.js';
const noPick=()=>{};
export function TransformGhost(){
  const preview=useSketchStore(s=>s.transformPreview),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),selection=useSketchStore(s=>s.selectedItems),node=useSketchStore(s=>s.selectedNodeId),segment=useSketchStore(s=>s.selectedSegmentId);
  const invalidate=useThree(s=>s.invalidate);
  const current=previewIsCurrent({nodes,segments,selectedItems:selection,selectedNodeId:node,selectedSegmentId:segment},preview);
  const geometry=useMemo(()=>{
    if(!current)return null;
    const g=new THREE.BufferGeometry(),positions=[],colors=[],origin=renderOrigin(preview.lines[0]?.points.slice(0,3));
    g.userData.origin=origin;
    for(const line of preview.lines){positions.push(...localRenderPoint(line.points.slice(0,3),origin),...localRenderPoint(line.points.slice(3,6),origin));const c=new THREE.Color(line.boundary?'#fbbf24':'#38bdf8');colors.push(c.r,c.g,c.b,c.r,c.g,c.b);}
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));return g;
  },[current,preview]);
  useEffect(()=>{invalidate();return()=>geometry?.dispose();},[geometry,invalidate]);
  return geometry?<lineSegments geometry={geometry} position={geometry.userData.origin} raycast={noPick} renderOrder={20}><lineBasicMaterial vertexColors depthTest={false} transparent opacity={.9}/></lineSegments>:null;
}
