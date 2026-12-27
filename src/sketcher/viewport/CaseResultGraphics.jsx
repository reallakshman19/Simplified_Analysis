import React,{useMemo} from 'react';
import * as THREE from 'three';
import {displacedChords} from '../adapters/sketchCaseResults.js';
// Annotation-only layer. No pick interception, solver edits, or invented vectors.
export function CaseResultGraphics({rows,mode,scale,nodes,segments}){
 const data=useMemo(()=>{
  const positions=[],colors=[];
  const line=(a,b,color)=>{if(!a||!b)return;positions.push(...a,...b);const c=new THREE.Color(color);colors.push(c.r,c.g,c.b,c.r,c.g,c.b);};
  if(mode==='stress'){
   const byId=new Map(rows.map(r=>[r.id,r]));
   for(const s of segments){const r=byId.get(s.id);if(r)line(nodes[s.startNode]?.pos,nodes[s.endNode]?.pos,r.color);}
  }else if(mode==='movement'){
   for(const c of displacedChords(segments,rows,scale))line(...c.points,'#22d3ee');
  }else if(mode==='support'){
   const live=rows.filter(r=>nodes[r.id]&&r.force?.every(Number.isFinite)&&Math.hypot(...r.force)>0);
   const max=live.reduce((m,r)=>Math.max(m,Math.hypot(...r.force)),0);
   const lengths=segments.map(s=>{const a=nodes[s.startNode]?.pos,b=nodes[s.endNode]?.pos;return a&&b?Math.hypot(...a.map((v,i)=>v-b[i])):0;});
   const span=lengths.reduce((m,v)=>Math.max(m,v),0)*.25;
   for(const r of live){
    const p=new THREE.Vector3(...r.anchor),f=new THREE.Vector3(...r.force),len=span*f.length()/max;
    if(!(len>0))continue;f.normalize();const tip=p.clone().addScaledVector(f,len),side=new THREE.Vector3().crossVectors(f,Math.abs(f.z)<.9?new THREE.Vector3(0,0,1):new THREE.Vector3(1,0,0)).normalize();
    line(p.toArray(),tip.toArray(),'#38bdf8');
    for(const sign of [-1,1])line(tip.toArray(),tip.clone().addScaledVector(f,-len*.2).addScaledVector(side,sign*len*.12).toArray(),'#38bdf8');
   }
  }
  const origin=positions.slice(0,3);return {origin,positions:new Float32Array(positions.map((v,i)=>v-origin[i%3])),colors:new Float32Array(colors)};
 },[rows,mode,scale,nodes,segments]);
 if(!data.positions.length)return null;
 return <lineSegments position={data.origin} userData={{sketchCaseGraphics:mode}} raycast={()=>{}} renderOrder={20}><bufferGeometry key={data.positions.length}><bufferAttribute attach="attributes-position" args={[data.positions,3]}/><bufferAttribute attach="attributes-color" args={[data.colors,3]}/></bufferGeometry><lineBasicMaterial vertexColors depthTest={false} transparent opacity={.95}/></lineSegments>;
}
