import {useFrame,useThree} from '@react-three/fiber';
import {useLayoutEffect,useMemo} from 'react';
import * as THREE from 'three';
import {useSketchStore} from '../SketcherStore.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {stationWitness,contextDock,compactContextDock} from '../commands/routeStation.js';
export function ContextProjection({overlayRef,compact=false,ghost=null}){
 const scratch=useMemo(()=>new THREE.Vector3(),[]);
 const invalidate=useThree(s=>s.invalidate);
 const nodeId=useSketchStore(s=>s.selectedNodeId), segmentId=useSketchStore(s=>s.selectedSegmentId),tool=useSketchStore(s=>s.activeTool),mode=useSketchStore(s=>s.interactionMode);
 // The demand-render canvas must reposition after DOM mount/size change, not only
 // when an unrelated camera/hover event schedules the next frame.
 useLayoutEffect(()=>{
  invalidate();
  let observer;
  const frame=requestAnimationFrame(()=>{const el=overlayRef.current;if(!el)return;observer=new ResizeObserver(()=>invalidate());observer.observe(el);invalidate();});
  return()=>{cancelAnimationFrame(frame);observer?.disconnect();};
 },[nodeId,segmentId,tool,mode,overlayRef,invalidate,compact,ghost]);
 useFrame(({camera,size})=>{
  const el=overlayRef.current;if(!el)return;
  const s=useSketchStore.getState(),n=s.nodes[s.selectedNodeId],span=connectionIndex(s.segments).byId.get(s.selectedSegmentId);
  let pos=n?.pos;
  if(!pos&&span){const a=s.nodes[span.startNode]?.pos,b=s.nodes[span.endNode]?.pos,w=s.selectedStation?.segmentId===span.id?stationWitness(s,span.id,{hit:s.selectedStation.hit}):null;pos=w?.position??(a&&b?a.map((v,i)=>(v+b[i])/2):null);}
  let p=null;if(pos){scratch.fromArray(pos).project(camera);p={x:(scratch.x+1)*size.width/2,y:(1-scratch.y)*size.height/2,z:scratch.z};}
  const project=q=>{scratch.fromArray(q).project(camera);return {x:(scratch.x+1)*size.width/2,y:(1-scratch.y)*size.height/2,z:scratch.z};};
  const preview=compact?(ghost?.lines??[]).slice(0,100).flatMap(l=>Array.isArray(l.points)&&l.points.length===6?[project(l.points.slice(0,3)),project(l.points.slice(3,6)),project(l.points.slice(0,3).map((x,i)=>(x+l.points[i+3])/2))]:[]):[];
  const d=compact?compactContextDock(p,size.width,size.height,el.offsetWidth,el.offsetHeight,preview):contextDock(p,size.width,size.height,el.offsetWidth,el.offsetHeight);
  el.dataset.dockCovered=String(d.covered??0);
  el.style.left=Math.round(d.x)+'px';el.style.top=Math.round(d.y)+'px';
 });
 return null;
}
