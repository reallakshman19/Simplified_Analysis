import React from 'react';
import * as THREE from 'three';
import {useSketchStore} from '../SketcherStore';
const axisY=new THREE.Vector3(0,1,0),noPick=()=>{};
import {valveDimensionPose} from '../commands/valveDimensionFrame.js';
export function hasCatalogueEnvelope(s){return s.properties?.catalogueEnvelopeOnly===true&&s.properties.od_mm>0&&s.properties.componentLength_mm>0;}
const Body=React.memo(function Body({segment,a,b,editable,onContext}){
 const selected=useSketchStore(s=>s.selectedSegmentId===segment.id||s.selectedItems.segments.includes(segment.id));
 if(!a||!b)return null;
 const p=segment.properties,d=new THREE.Vector3(...b).sub(new THREE.Vector3(...a)),L=d.length();
 if(!L)return null;const q=new THREE.Quaternion().setFromUnitVectors(axisY,d.normalize()),declared=p.componentLength_mm;
 const mismatch=Math.abs(L-declared)>1e-6*Math.max(1,declared);
 // Source-sized envelope follows its first live endpoint, not a stretched body.
 // Translucency indicates the source does not provide the curved cap/tee profile.
 const center=new THREE.Vector3(...a).addScaledVector(d,declared/2);
 const pick=(e,context)=>{const s=useSketchStore.getState();if(!context&&s.activeTool!=='select')return;e.stopPropagation();s.setSelectedItems({nodes:[],segments:[]});s.setSelectedSegmentId(segment.id);if(context)onContext?.(e,'segment');};
 return <mesh position={center} quaternion={q} {...(editable?{onClick:e=>pick(e,false),onContextMenu:e=>pick(e,true)}:{raycast:noPick})}>
   <cylinderGeometry args={[p.od_mm/2,p.od_mm/2,declared,16]}/><meshBasicMaterial color={selected?'#f59e0b':mismatch?'#f97316':'#38bdf8'} transparent opacity={.45}/>
 </mesh>;
});
export function CatalogueEnvelopeBodies({segments,nodes,editable,onContext}){
 return <group>{segments.map(s=><Body key={s.id} segment={s} a={nodes[s.startNode]?.pos} b={nodes[s.endNode]?.pos} {...{editable,onContext}}/>)}</group>;
}

// Dimension-only valve witness: a handwheel diameter ring and height line, not an invented valve body.
export function ValveDimensionWitnesses({segments,nodes}){
 return <group>{segments.map(s=>{
  const p=valveDimensionPose(s,nodes);if(!p)return null;
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),new THREE.Vector3(...p.up));
  const points=[0,0,0,...p.wheel.map((v,i)=>v-p.center[i])];
  return <group key={s.id} position={p.center}><lineSegments raycast={noPick}><bufferGeometry><bufferAttribute attach="attributes-position" args={[new Float32Array(points),3]}/></bufferGeometry><lineBasicMaterial color="#38bdf8"/></lineSegments><mesh position={points.slice(3)} quaternion={q} raycast={noPick}><ringGeometry args={[p.wheelDiameterMm*.49,p.wheelDiameterMm*.5,32]}/><meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} transparent opacity={.55}/></mesh></group>;
 })}</group>;
}
