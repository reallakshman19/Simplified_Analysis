import React,{useLayoutEffect,useMemo,useRef} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {useSketchStore} from '../SketcherStore';
import {useSketchViewportStore} from './viewportUiStore.js';
import {refreshInstanceIndex,indexedInstanceRaycast} from './instancePicking.js';
import {localRenderPoint,renderOrigin} from './localRenderOrigin.js';
const noPick=()=>{};
const ElbowGroup=React.memo(function ElbowGroup({items,ratio,sweep,editable,onContext}){
  const mesh=useRef(null),invalidate=useThree(s=>s.invalidate);
  const selected=useSketchStore(s=>s.selectedSegmentId),multi=useSketchStore(s=>s.selectedItems.segments);
  const hoveredId=useSketchViewportStore(s=>s.hoveredEntity?.kind==='segment'?s.hoveredEntity.id:null);
  const chosen=useMemo(()=>new Set(multi),[multi]);
  useLayoutEffect(()=>{
    const m=mesh.current,origin=renderOrigin(items[0]?.pose.center);
    m.position.set(...origin);m.updateMatrixWorld(true);
    const matrix=new THREE.Matrix4(),basis=new THREE.Matrix4(),q=new THREE.Quaternion();
    items.forEach(({pose},i)=>{
      const x=new THREE.Vector3(...pose.start),z=x.clone().cross(new THREE.Vector3(...pose.end)).normalize(),y=z.clone().cross(x).normalize();
      q.setFromRotationMatrix(basis.makeBasis(x,y,z));
      m.setMatrixAt(i,matrix.compose(new THREE.Vector3(...localRenderPoint(pose.center,origin)),q,new THREE.Vector3().setScalar(pose.radius)));
    });
    m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();refreshInstanceIndex(m,[],true);invalidate();
  },[items,invalidate]);
  useLayoutEffect(()=>{
    const m=mesh.current,color=new THREE.Color();
    items.forEach(({id},i)=>m.setColorAt(i,color.set(id===selected||chosen.has(id)?'#f59e0b':id===hoveredId?'#7dd3fc':'#94a3b8')));
    m.instanceColor.needsUpdate=true;invalidate();
  },[items,selected,chosen,hoveredId,invalidate]);
  const pick=(e,context)=>{const id=items[e.instanceId]?.id,s=useSketchStore.getState();if(!id||(!context&&s.activeTool!=='select'))return;e.stopPropagation();s.setSelectedItems({nodes:[],segments:[]});s.setSelectedSegmentId(id);if(context)onContext?.(e,'segment');};
  return <instancedMesh key={items.length} ref={mesh} args={[undefined,undefined,items.length]} {...(editable?{raycast:indexedInstanceRaycast,onClick:e=>pick(e,false),onContextMenu:e=>pick(e,true)}:{raycast:noPick})}>
    <torusGeometry args={[1,ratio,8,16,sweep]}/><meshBasicMaterial/>
  </instancedMesh>;
});
export function SourceElbowBodies({groups,editable,onContext}){
  return <group>{[...groups].map(([key,items])=>{const [ratio,sweep]=key.split(':').map(Number);return <ElbowGroup key={key+':'+items.length} {...{items,ratio,sweep,editable,onContext}}/>;})}</group>;
}
