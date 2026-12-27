import React,{useMemo} from 'react';
import * as THREE from 'three';
import {resultVectorLines} from '../svg/currentViewVector.js';
// Annotation-only layer. Vector export and actual renderer share the same
// committed result-line calculation, no draft or ghost geometry.
export function CaseResultGraphics({rows,mode,scale,nodes,segments}){
 const data=useMemo(()=>{
  const positions=[],colors=[];
  for(const l of resultVectorLines({nodes,segments},rows,{mode,scale})){
   positions.push(...l.a,...l.b);const c=new THREE.Color(l.color);colors.push(c.r,c.g,c.b,c.r,c.g,c.b);
  }
  const origin=positions.slice(0,3);return {origin,positions:new Float32Array(positions.map((v,i)=>v-origin[i%3])),colors:new Float32Array(colors)};
 },[rows,mode,scale,nodes,segments]);
 if(!data.positions.length)return null;
 return <lineSegments position={data.origin} userData={{sketchCaseGraphics:mode}} raycast={()=>{}} renderOrder={20}><bufferGeometry key={data.positions.length}><bufferAttribute attach="attributes-position" args={[data.positions,3]}/><bufferAttribute attach="attributes-color" args={[data.colors,3]}/></bufferGeometry><lineBasicMaterial vertexColors depthTest={false} transparent opacity={.95}/></lineSegments>;
}
