import React,{useMemo,useEffect} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {useSketchStore} from '../SketcherStore.js';
import {topologyView,pairWitness} from '../topology/topofixView.js';
import {renderOrigin,localRenderPoint} from './localRenderOrigin.js';
const noPick=()=>{};
function createGeometry(points,colors){
 if(!points.length)return null;const origin=renderOrigin(points[0]),geo=new THREE.BufferGeometry();
 geo.userData.origin=origin;geo.setAttribute('position',new THREE.Float32BufferAttribute(points.flatMap(p=>localRenderPoint(p,origin)),3));
 if(colors)geo.setAttribute('color',new THREE.Float32BufferAttribute(colors.flatMap(x=>{const c=new THREE.Color(x);return [c.r,c.g,c.b];}),3));return geo;
}
export function TopoFixOverlay({enabled,pairIds,repairWitness}){
 const nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),revision=useSketchStore(s=>s.modelRevision),preview=useSketchStore(s=>s.repairPreview),invalidate=useThree(s=>s.invalidate);
 const view=useMemo(()=>enabled?topologyView(nodes,segments):null,[enabled,nodes,segments]);
 const pair=useMemo(()=>enabled?pairWitness(nodes,pairIds):null,[enabled,nodes,pairIds]);
 const current=repairWitness?.nodes===nodes&&repairWitness?.segments===segments&&repairWitness?.revision===revision&&repairWitness?.plan===preview;
 const geometry=useMemo(()=>({
  lines:view?createGeometry(view.lines.flatMap(r=>[r.a,r.b]),view.lines.flatMap(r=>[r.color,r.color])):null,
  ends:view?createGeometry(view.ends.map(r=>r.pos)):null,orphans:view?createGeometry(view.orphans.map(r=>r.pos)):null,
  pair:pair?createGeometry([pair.a,pair.b]):null,
  ghost:enabled&&current?createGeometry(repairWitness.rows.flatMap(r=>[r.a,r.far])):null
 }),[view,pair,enabled,current,repairWitness]);
 useEffect(()=>{invalidate();return()=>Object.values(geometry).forEach(g=>g?.dispose());},[geometry,invalidate]);
 const line=(g,color,order)=>g&&<lineSegments geometry={g} position={g.userData.origin} raycast={noPick} renderOrder={order}><lineBasicMaterial color={color??'#ffffff'} vertexColors={!color} depthTest={false} transparent opacity={.95}/></lineSegments>;
 const markers=(g,color,size,order)=>g&&<points geometry={g} position={g.userData.origin} raycast={noPick} renderOrder={order}><pointsMaterial color={color} size={size} sizeAttenuation={false} depthTest={false}/></points>;
 return <group userData={{topofixOverlay:true}}>{line(geometry.lines,undefined,40)}{markers(geometry.ends,'#facc15',8,41)}{markers(geometry.orphans,'#f87171',12,42)}{line(geometry.pair,'#ffffff',43)}{markers(geometry.pair,'#ffffff',12,44)}{line(geometry.ghost,'#22c55e',45)}</group>;
}
