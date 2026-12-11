import React, { useLayoutEffect, useRef, useCallback } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { useAnalysisStore } from '../AnalysisStore';
import { fitCamera, upVector, viewDirection } from './cameraMath.js';
import { finitePoint, odMm } from './vectorMath.js';

const v3 = a => new THREE.Vector3(...a);
export function pointsFor(state,kind,extra) {
  if(kind==='points') return (extra??[]).filter(finitePoint);
  if(kind==='selected') {
    const node=state.nodes[state.selectedNodeId];
    if(node&&finitePoint(node.pos)) return [node.pos];
    const ends=state.segments.filter(s=>state.selectedSegmentIds.has(s.id))
      .flatMap(s=>[state.nodes[s.startNode]?.pos,state.nodes[s.endNode]?.pos]).filter(finitePoint);
    return ends;
  }
  return Object.values(state.nodes).map(n=>n.pos).filter(finitePoint);
}
export function CameraRig() {
  const camera=useThree(s=>s.camera), size=useThree(s=>s.size),invalidate=useThree(s=>s.invalidate);
  const axis=useAnalysisStore(s=>s.verticalAxis), command=useAnalysisStore(s=>s.cameraCommand);
  const controls=useRef(null), animation=useRef(null), previous=useRef(null), pose=useRef(null);
  // OrbitControls captures camera.up in its constructor. Set it before controls mount.
  camera.up.set(...upVector(axis));
  const fit=useCallback((cmd,animate)=>{
    const c=controls.current, state=useAnalysisStore.getState();
    if(!c||size.width<=0||size.height<=0) return;
    const points=pointsFor(state,cmd.kind,cmd.points);
    if(!points.length) return;
    const now=camera.position.clone().sub(c.target);
    const direction=cmd.view ? viewDirection(cmd.view,axis) : pose.current?.direction??(now.lengthSq()>1e-6?now.normalize().toArray():viewDirection('iso',axis));
    let maxOd=0;for(const s of state.segments){const od=odMm(s);if(Number.isFinite(od))maxOd=Math.max(maxOd,od);}
    const goal=fitCamera({points,pad:2.5*maxOd,direction,up:upVector(axis),width:size.width,height:size.height,fovDeg:camera.fov??50,ortho:camera.isOrthographicCamera});
    invalidate();animation.current={goal,t:animate?0:1,from:{position:camera.position.clone(),target:c.target.clone(),zoom:camera.zoom}};
  },[camera,size.width,size.height,axis,invalidate]);
  useLayoutEffect(()=>{
    const prior=previous.current;
    const changed=prior?.camera!==camera||prior?.axis!==axis;
    const newCommand=command&&command.seq!==prior?.seq;
    if(changed||newCommand){
      const cmd=newCommand?command:{kind:'fit',view:prior?.axis!==axis?'iso':null};
      fit(cmd,!changed);
    }
    previous.current={camera,axis,seq:command?.seq};
  },[camera,axis,command,fit]);
  useFrame((_,delta)=>{
    const c=controls.current,a=animation.current;
    if(!c)return;
    if(a){
      a.t=Math.min(1,a.t+delta/0.3);const k=1-(1-a.t)**3;
      camera.position.lerpVectors(a.from.position,v3(a.goal.position),k);
      c.target.lerpVectors(a.from.target,v3(a.goal.target),k);
      if(camera.isOrthographicCamera)camera.zoom=a.from.zoom+(a.goal.zoom-a.from.zoom)*k;
      camera.near=a.goal.near;camera.far=a.goal.far;camera.updateProjectionMatrix();
      Object.assign(c,{maxDistance:a.goal.maxDistance,minZoom:a.goal.minZoom,maxZoom:a.goal.maxZoom});
      c.update();if(a.t>=1)animation.current=null;else invalidate();
    }
    const d=camera.position.clone().sub(c.target);if(d.lengthSq()>1e-6)pose.current={direction:d.normalize().toArray()};
  });
  return <OrbitControls key={`${axis}-${camera.uuid}`} ref={controls} makeDefault enableDamping dampingFactor={0.15}
    zoomToCursor mouseButtons={{LEFT:THREE.MOUSE.ROTATE,MIDDLE:THREE.MOUSE.PAN,RIGHT:THREE.MOUSE.PAN}}
    onStart={()=>{animation.current=null;}}/>;
}
