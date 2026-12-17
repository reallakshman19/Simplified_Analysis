import React,{useMemo} from 'react';
import * as THREE from 'three';
import {useSketchStore} from '../SketcherStore';
const axisY=new THREE.Vector3(0,1,0),silent=()=>{};
export function hasWeldNeckBody(s){
  return s.properties?.componentLengthBasis==='CATALOGUE_WN_LENGTH'&&!!s.properties.catalogueRecord?.weldNeckEnvelope&&['start','end'].includes(s.properties.flangeFacePort);
}
function Body({segment,nodes,editable,onContext}){
  const selected=useSketchStore(s=>s.selectedSegmentId===segment.id||s.selectedItems.segments.includes(segment.id));
  const {catalogueRecord,flangeFacePort}=segment.properties,env=catalogueRecord.weldNeckEnvelope;
  const profile=useMemo(()=>env.profile.map(([r,y])=>new THREE.Vector2(r,y)),[env]);
  const a=nodes[flangeFacePort==='start'?segment.startNode:segment.endNode]?.pos,b=nodes[flangeFacePort==='start'?segment.endNode:segment.startNode]?.pos;
  if(!a||!b)return null;
  const d=new THREE.Vector3(...b).sub(new THREE.Vector3(...a)),span=d.length();
  if(!span)return null;
  const q=new THREE.Quaternion().setFromUnitVectors(axisY,d.normalize());
  const pick=(e,context)=>{const s=useSketchStore.getState();if(!context&&s.activeTool!=='select')return;e.stopPropagation();s.setSelectedItems({nodes:[],segments:[]});s.setSelectedSegmentId(segment.id);if(context)onContext?.(e,'segment');};
  // Do not stretch source geometry to fit a port error; orange indicates mismatch.
  const mismatch=Math.abs(span-env.length)>1e-6*Math.max(1,env.length);
  return <mesh position={a} quaternion={q} {...(editable?{onClick:e=>pick(e,false),onContextMenu:e=>pick(e,true)}:{raycast:silent})}>
    <latheGeometry args={[profile,24]}/><meshBasicMaterial color={selected?'#f59e0b':mismatch?'#f97316':'#94a3b8'} side={THREE.DoubleSide}/>
  </mesh>;
}
export function WeldNeckBodies({segments,nodes,editable,onContext}){
  return <group>{segments.map(segment=><Body key={segment.id} {...{segment,nodes,editable,onContext}}/>)}</group>;
}
