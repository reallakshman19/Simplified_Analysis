import React,{useMemo} from 'react';
import * as THREE from 'three';
import {useSketchStore} from '../SketcherStore';
import {blindDiskDimensions,blindDiskHoles} from '../commands/blindFlangeDisk.js';
const Y=new THREE.Vector3(0,1,0),noPick=()=>{};
function Disk({segment,a,b,editable,onContext}){
 const selected=useSketchStore(s=>s.selectedSegmentId===segment.id||s.selectedItems.segments.includes(segment.id));
 const d=blindDiskDimensions(segment),pattern=segment.properties.blindBoltPattern;
 const shape=useMemo(()=>{const s=new THREE.Shape();s.absarc(0,0,d.radius,0,Math.PI*2,false);for(const h of blindDiskHoles(segment)){const hole=new THREE.Path();hole.absarc(h.x,h.y,h.radius,0,Math.PI*2,true);s.holes.push(hole);}return s;},[d.radius,pattern]);
 const options=useMemo(()=>({depth:d.length,bevelEnabled:false,curveSegments:24}),[d.length]);
 if(!a||!b)return null;const v=new THREE.Vector3(...b).sub(new THREE.Vector3(...a)),L=v.length();if(!L)return null;
 const q=new THREE.Quaternion().setFromUnitVectors(Y,v.normalize());
 const pick=(e,context)=>{const s=useSketchStore.getState();if(!context&&s.activeTool!=='select')return;e.stopPropagation();s.setSelectedItems({nodes:[],segments:[]});s.setSelectedSegmentId(segment.id);if(context)onContext?.(e,'segment');};
 return <group position={a} quaternion={q}><mesh rotation={[-Math.PI/2,0,0]} {...(editable?{onClick:e=>pick(e,false),onContextMenu:e=>pick(e,true)}:{raycast:noPick})}><extrudeGeometry args={[shape,options]}/><meshBasicMaterial color={selected?'#f59e0b':Math.abs(L-d.length)>1e-6*Math.max(1,d.length)?'#f97316':'#94a3b8'}/></mesh></group>;
}
export function BlindFlangeBodies({segments,nodes,editable,onContext}){return <group>{segments.map(segment=><Disk key={segment.id} {...{segment,editable,onContext}} a={nodes[segment.startNode]?.pos} b={nodes[segment.endNode]?.pos}/>)}</group>;}
