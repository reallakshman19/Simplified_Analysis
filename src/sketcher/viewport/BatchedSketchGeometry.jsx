import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useSketchStore } from '../SketcherStore';

const axisY = new THREE.Vector3(0, 1, 0);
const silentRaycast = () => {};
const nodeColor = {anchor:'#ef4444',support:'#10b981',guide:'#a855f7',elbow:'#3b82f6',fitting:'#3b82f6',free:'#ffa500'};

// Group by primitive; instanceId maps back to the original engineering ID.
function NodeBatch({ entries, type, is3D, editable, onContext }) {
  const mesh = useRef(null);
  const drag = useRef(null);
  const invalidate = useThree(s=>s.invalidate);
  const selected = useSketchStore(s=>s.selectedNodeId);
  const multi = useSketchStore(s=>s.selectedItems.nodes);
  const snapped = useSketchStore(s=>s.snapNodeId);
  const size = is3D ? 100 : 50;
  useLayoutEffect(()=>{
    const m=mesh.current, matrix=new THREE.Matrix4();
    entries.forEach(([,n],i)=>m.setMatrixAt(i,matrix.makeTranslation(...n.pos)));
    m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();invalidate();
  },[entries,invalidate]);
  useLayoutEffect(()=>{
    const m=mesh.current, set=new Set(multi), color=new THREE.Color();
    entries.forEach(([id],i)=>m.setColorAt(i,color.set(id===selected||set.has(id)?'#38bdf8':id===snapped?'#facc15':nodeColor[type]||nodeColor.free)));
    if(m.instanceColor)m.instanceColor.needsUpdate=true;invalidate();
  },[entries,selected,multi,snapped,type,invalidate]);
  const idAt=e=>entries[e.instanceId]?.[0];
  const down=e=>{
    if(e.button!==0)return;
    const id=idAt(e);if(!id)return;e.stopPropagation();
    const s=useSketchStore.getState();
    if(s.activeTool!=='select'){s.handleInteractionClick(e.point,id,e.shiftKey,e.altKey);return;}
    s.setSelectedItems({nodes:[],segments:[]});s.setSelectedNodeId(id);
    const start=[...s.nodes[id].pos];
    const normal=s.workingPlane==='XY'?[0,0,1]:s.workingPlane==='XZ'?[0,1,0]:[1,0,0];
    const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...normal),new THREE.Vector3(...start));
    const hit=e.ray.intersectPlane(plane,new THREE.Vector3());
    drag.current={id,start,normal,plane,offset:hit?new THREE.Vector3(...start).sub(hit):new THREE.Vector3(),saved:false};
    e.target.setPointerCapture(e.pointerId);
  };
  const move=e=>{
    const d=drag.current;if(!d)return;e.stopPropagation();
    const hit=e.ray.intersectPlane(d.plane,new THREE.Vector3());if(!hit)return;
    const pos=hit.add(d.offset).toArray();const axes=[0,1,2].filter(i=>!d.normal[i]);
    if(e.shiftKey){const [a,b]=axes;if(Math.abs(pos[a]-d.start[a])>=Math.abs(pos[b]-d.start[b]))pos[b]=d.start[b];else pos[a]=d.start[a];}
    const s=useSketchStore.getState();if(!s.nodes[d.id])return;
    if(pos.every((v,i)=>Math.abs(v-s.nodes[d.id].pos[i])<1e-8))return;
    if(!d.saved){s.saveSnapshot();d.saved=true;}
    s.updateNode(d.id,{pos},true);
  };
  const up=e=>{if(!drag.current)return;e.stopPropagation();drag.current=null;e.target.releasePointerCapture(e.pointerId);};
  const handlers=editable?{onPointerDown:down,onPointerMove:move,onPointerUp:up,onPointerCancel:()=>{drag.current=null;},onPointerOver:e=>{const id=idAt(e);if(id){e.stopPropagation();useSketchStore.getState().setSnapNodeId(id);}},onPointerOut:e=>{const s=useSketchStore.getState();if(s.snapNodeId===idAt(e))s.setSnapNodeId(null);},onContextMenu:e=>{const id=idAt(e);if(id){e.stopPropagation();const s=useSketchStore.getState();s.setSelectedItems({nodes:[],segments:[]});s.setSelectedNodeId(id);onContext?.(e,'node');}}}:{raycast:silentRaycast};
  return <instancedMesh key={entries.length} ref={mesh} args={[undefined,undefined,entries.length]} {...handlers}>
    {type==='anchor'?<tetrahedronGeometry args={[size*1.5,0]}/>:type==='support'?<boxGeometry args={[size*1.5,size*1.5,size*1.5]}/>:type==='guide'?<cylinderGeometry args={[size,size,size*2,8]}/>:<sphereGeometry args={[size,8,6]}/>}
    <meshBasicMaterial/>
  </instancedMesh>;
}

export function segmentVisualRadius(seg,is3D,schematicRadius){
  const od=Number(seg.properties?.pipe?.od_mm ?? seg.properties?.od_mm ?? seg.od_mm ?? seg.properties?.pipeOdMm ?? seg.pipeOdMm);
  return is3D&&Number.isFinite(od)&&od>0?od/2:schematicRadius;
}
function PipeBatch({ entries, editable, onContext }) {
  const mesh=useRef(null), invalidate=useThree(s=>s.invalidate);
  const selected=useSketchStore(s=>s.selectedSegmentId),multi=useSketchStore(s=>s.selectedItems.segments);
  useLayoutEffect(()=>{
    const m=mesh.current, matrix=new THREE.Matrix4(),q=new THREE.Quaternion();
    entries.forEach((item,i)=>{const a=new THREE.Vector3(...item.a),b=new THREE.Vector3(...item.b),d=b.clone().sub(a),length=d.length();
      q.setFromUnitVectors(axisY,d.normalize());matrix.compose(a.lerp(b,.5),q,new THREE.Vector3(item.radius,length,item.radius));m.setMatrixAt(i,matrix);});
    m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();invalidate();
  },[entries,invalidate]);
  useLayoutEffect(()=>{
    const m=mesh.current,set=new Set(multi),color=new THREE.Color();
    entries.forEach((item,i)=>m.setColorAt(i,color.set(item.id===selected||set.has(item.id)?'#f59e0b':item.fitting?'#32cd32':item.unknownOD?'#b4a284':'#94a3b8')));
    if(m.instanceColor)m.instanceColor.needsUpdate=true;invalidate();
  },[entries,selected,multi,invalidate]);
  const pick=(e,context)=>{const id=entries[e.instanceId]?.id,s=useSketchStore.getState();if(!id||(!context&&s.activeTool!=='select'))return;e.stopPropagation();s.setSelectedItems({nodes:[],segments:[]});s.setSelectedSegmentId(id);if(context)onContext?.(e,'segment');};
  return <instancedMesh key={entries.length} ref={mesh} args={[undefined,undefined,entries.length]} {...(editable?{onClick:e=>pick(e,false),onContextMenu:e=>pick(e,true)}:{raycast:silentRaycast})}>
    <cylinderGeometry args={[1,1,1,8]}/><meshBasicMaterial/>
  </instancedMesh>;
}
export function BatchedSketchGeometry({nodes,segments,is3D,editable,onContext}){
  const gridSize=useSketchStore(s=>s.gridSize);
  // This radius is a display symbol, not an inferred engineering diameter.
  const schematicRadius=gridSize*.4;
  const groups=useMemo(()=>{const g={};for(const entry of Object.entries(nodes)){const type=entry[1].type||'free';(g[type]??=[]).push(entry);}return g;},[nodes]);
  const pipes=useMemo(()=>segments.flatMap(s=>{
    const a=nodes[s.startNode]?.pos,b=nodes[s.endNode]?.pos;
    if(!a||!b||Math.hypot(...a.map((v,i)=>v-b[i]))===0)return [];
    const od=Number(s.properties?.pipe?.od_mm??s.properties?.od_mm??s.od_mm??s.properties?.pipeOdMm??s.pipeOdMm);
    return [{id:s.id,a,b,radius:segmentVisualRadius(s,is3D,schematicRadius),unknownOD:is3D&&!(od>0&&Number.isFinite(od)),fitting:(s.properties?.type??s.type)==='FITTING_LEG'}];
  }),[nodes,segments,is3D,schematicRadius]);
  return <group>{Object.entries(groups).map(([type,entries])=><NodeBatch key={type+':'+entries.length} {...{entries,type,is3D,editable,onContext}}/>)}{pipes.length>0&&<PipeBatch key={pipes.length} entries={pipes} editable={editable} onContext={onContext}/>}</group>;
}
