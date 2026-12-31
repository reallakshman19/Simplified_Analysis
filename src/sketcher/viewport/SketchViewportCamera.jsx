import {cachedNodeCount} from './localSelection.js';
import React, { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { OrthographicCamera, PerspectiveCamera, OrbitControls, GizmoHelper, GizmoViewport } from '@react-three/drei';
import * as THREE from 'three';
import { useSketchStore } from '../SketcherStore';
import { fitSketchBounds } from './viewportMath.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {scopedGraph} from '../modelBranchIndex.js';

const directions = { XY: [[0,0,1],[0,1,0]], XZ: [[0,-1,0],[0,0,1]], YZ: [[1,0,0],[0,0,1]], ISO: [[1,-1,1],[0,0,1]], Perspective: [[1,-1,1],[0,0,1]] };
export function SketchCamera({view, request,branchId}) {
  const { camera, controls, size, invalidate } = useThree();
  const trigger=useSketchStore(s=>s.autoCenterTrigger);
  const hasNodes=useSketchStore(s=>cachedNodeCount(s.nodes)>0);
  const previous=useRef(null);
  useEffect(()=>{
    if(!controls || !size.width || !size.height)return;
    const current=useSketchStore.getState();
    const visible=scopedGraph(current.nodes,current.segments,current.sourceModel,branchId);
    const explicit=previous.current?.request!==request;
    const viewChanged=previous.current?.view!==view;
    if(!explicit&&!viewChanged&&(current.activeTool!=='select'||current.draftingState?.isDrawing))return;
    let points;
    if(explicit&&request?.kind==='nativePeak'&&Array.isArray(request.point)&&request.point.length===3&&request.point.every(Number.isFinite)){const margin=Math.max(150,current.gridSize*2);points=[-1,1].flatMap(x=>[-1,1].flatMap(y=>[-1,1].map(z=>request.point.map((v,i)=>v+[x,y,z][i]*margin))));}
    if(explicit&&request?.kind==='support'&&current.selectedNodeId===request.nodeId){
      const position=visible.nodes[request.nodeId]?.pos;
      const diameters=(connectionIndex(current.segments).byNode.get(request.nodeId)??[])
        .map(s=>s.properties?.pipe?.od_mm??s.properties?.od_mm??0).filter(Number.isFinite);
      const margin=Math.max(580,Math.max(0,...diameters)*.6+450);
      // Fit a local volume, not a zero-size point: restraint arrows and labels
      // must stay inside the clipping planes in plan as well as ISO.
      if(position)points=[-1,1].flatMap(x=>[-1,1].flatMap(y=>[-1,1].map(z=>position.map((v,i)=>v+[x,y,z][i]*margin))));
    }
    if(explicit&&['selection','result'].includes(request?.kind)){
      const ids=new Set([...current.selectedItems.nodes,current.selectedNodeId].filter(Boolean)),byId=connectionIndex(current.segments).byId;
      for(const id of [...current.selectedItems.segments,current.selectedSegmentId]){const s=byId.get(id);if(s){ids.add(s.startNode);ids.add(s.endNode);}}
      if(request.kind==='result'&&current.selectedNodeId){for(const s of connectionIndex(current.segments).byNode.get(current.selectedNodeId)??[]){ids.add(s.startNode);ids.add(s.endNode);}}
      points=[...ids].map(id=>visible.nodes[id]?.pos).filter(Boolean);
    }
    if(!points?.length)points=Object.values(visible.nodes).map(n=>n.pos);
    const [baseDir,baseUp]=directions[view];
    const currentDirection=camera.position.clone().sub(controls.target);
    const direction=!viewChanged&&view==='Perspective'&&currentDirection.lengthSq()>0&&Math.abs(currentDirection.clone().normalize().dot(new THREE.Vector3(...baseUp)))<0.9999?currentDirection.toArray():baseDir;
    const minSpan=points.length>=2?Math.max(1,current.gridSize):Math.max(6000,current.gridSize*60);
    const fit=fitSketchBounds(points,size.width,size.height,direction,baseUp,minSpan,1.2,camera.fov||50);
    camera.up.set(...baseUp);
    controls.target.set(...fit.center);
    camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(...fit.direction),fit.distance);
    camera.near=fit.near;camera.far=fit.far;
    if(camera.isOrthographicCamera)camera.zoom=fit.zoom;
    camera.updateProjectionMatrix();
    camera.lookAt(controls.target);controls.update();invalidate();
    previous.current={view,request};
  },[camera,controls,size.width,size.height,view,request,trigger,hasNodes,invalidate,branchId]);
  return null;
}
export function SketchViewportCamera({view,request,selectionMode,orbitMode=false,preview=false,branchId=null}){
  const perspective=view==='Perspective';
  const orbit=perspective||view==='ISO';
  return <>
    {perspective?<PerspectiveCamera makeDefault fov={50} position={[5000,-5000,5000]}/>:<OrthographicCamera makeDefault position={[0,0,10000]} near={0.01} far={10000000}/>}
    <OrbitControls makeDefault enabled={!selectionMode} enableRotate={orbit} zoomToCursor mouseButtons={{LEFT:preview||orbitMode?THREE.MOUSE.ROTATE:null,MIDDLE:THREE.MOUSE.PAN,RIGHT:orbit?THREE.MOUSE.ROTATE:THREE.MOUSE.PAN}} enableDamping={false}/>
    <SketchCamera view={view} request={request} branchId={branchId}/>
    {!preview&&<GizmoHelper alignment="bottom-right" margin={[65,65]}><GizmoViewport axisColors={['#ef4444','#22c55e','#60a5fa']} labelColor="white"/></GizmoHelper>}
  </>;
}
