import React,{useLayoutEffect,useMemo,useRef} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {useSketchStore} from '../SketcherStore';
import {elbowRenderPose} from '../adapters/sourcePhysicalEvidence.js';
import {refreshInstanceIndex,indexedInstanceRaycast} from './instancePicking.js';
import {localRenderPoint,renderOrigin} from './localRenderOrigin.js';
const noPick=()=>{};
const poseCache=new WeakMap();
export function sourceElbowRenderGroups(segments,nodes,previous){
  const groups=new Map(),ids=new Set();
  for(const seg of segments){
    if(!seg.properties?.sourceElbowArc&&!seg.properties?.editedElbowArc)continue;
    const a=nodes[seg.startNode],b=nodes[seg.endNode],cached=poseCache.get(seg);
    const pose=cached&&cached.a===a&&cached.b===b?cached.pose:elbowRenderPose(seg,nodes);
    if(!cached||cached.a!==a||cached.b!==b)poseCache.set(seg,{a,b,pose});
    if(!pose)continue;
    // Group by display mesh ratio only; original dimensions remain in the graph.
    const ratio=Number((pose.od/(2*pose.radius)).toFixed(8));
    if(!(ratio>0&&ratio<1))continue;
    const sweep=pose.sweep??Math.PI/2;
    const key=ratio+':'+sweep.toFixed(8);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({id:seg.id,pose});ids.add(seg.id);
  }
  if(previous)for(const [key,items] of groups){const old=previous.groups.get(key);if(old&&old.length===items.length&&items.every((x,i)=>x.id===old[i].id&&x.pose===old[i].pose))groups.set(key,old);}
  return {groups,ids};
}
const ElbowGroup=React.memo(function ElbowGroup({items,ratio,sweep,editable,onContext}){
  const mesh=useRef(null),invalidate=useThree(s=>s.invalidate);
  const selected=useSketchStore(s=>s.selectedSegmentId),multi=useSketchStore(s=>s.selectedItems.segments);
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
    items.forEach(({id},i)=>m.setColorAt(i,color.set(id===selected||chosen.has(id)?'#f59e0b':'#94a3b8')));
    m.instanceColor.needsUpdate=true;invalidate();
  },[items,selected,chosen,invalidate]);
  const pick=(e,context)=>{const id=items[e.instanceId]?.id,s=useSketchStore.getState();if(!id||(!context&&s.activeTool!=='select'))return;e.stopPropagation();s.setSelectedItems({nodes:[],segments:[]});s.setSelectedSegmentId(id);if(context)onContext?.(e,'segment');};
  return <instancedMesh key={items.length} ref={mesh} args={[undefined,undefined,items.length]} {...(editable?{raycast:indexedInstanceRaycast,onClick:e=>pick(e,false),onContextMenu:e=>pick(e,true)}:{raycast:noPick})}>
    <torusGeometry args={[1,ratio,8,16,sweep]}/><meshBasicMaterial/>
  </instancedMesh>;
});
export function SourceElbowBodies({groups,editable,onContext}){
  return <group>{[...groups].map(([key,items])=>{const [ratio,sweep]=key.split(':').map(Number);return <ElbowGroup key={key+':'+items.length} {...{items,ratio,sweep,editable,onContext}}/>;})}</group>;
}
