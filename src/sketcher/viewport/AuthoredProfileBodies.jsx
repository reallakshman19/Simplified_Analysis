import React,{useMemo} from 'react';
import * as THREE from 'three';
import {useSketchStore} from '../SketcherStore';
const y=new THREE.Vector3(0,1,0),silent=()=>{};
const Body=React.memo(function Body({s,a,b,editable,onContext}){
 const p=s.properties.authoredRevolvedProfile,selected=useSketchStore(x=>x.selectedSegmentId===s.id||x.selectedItems.segments.includes(s.id));
 const points=useMemo(()=>p.points.map(v=>new THREE.Vector2(...v)),[p]);
 if(!a||!b)return null;
 const d=new THREE.Vector3(...b).sub(new THREE.Vector3(...a)),L=d.length();if(!L)return null;
 const q=new THREE.Quaternion().setFromUnitVectors(y,d.normalize()),mismatch=Math.abs(L-p.lengthMm)>1e-6*Math.max(1,p.lengthMm);
 const pick=(e,c)=>{const st=useSketchStore.getState();if(!c&&st.activeTool!=='select')return;e.stopPropagation();st.setSelectedItems({nodes:[],segments:[]});st.setSelectedSegmentId(s.id);if(c)onContext?.(e,'segment');};
 return <mesh position={a} quaternion={q} {...(editable?{onClick:e=>pick(e,false),onContextMenu:e=>pick(e,true)}:{raycast:silent})}><latheGeometry args={[points,p.radialSegments]}/><meshBasicMaterial color={selected?'#f59e0b':mismatch?'#f97316':'#94a3b8'} side={THREE.DoubleSide}/></mesh>;
});
export function AuthoredProfileBodies({segments,nodes,editable,onContext}){return <group>{segments.map(s=><Body key={s.id} s={s} a={nodes[s.startNode]?.pos} b={nodes[s.endNode]?.pos} {...{editable,onContext}}/>)}</group>;}
