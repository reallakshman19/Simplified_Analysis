import {useFrame} from '@react-three/fiber';
import {useMemo} from 'react';
import * as THREE from 'three';
import {useSketchStore} from '../SketcherStore.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {stationWitness,contextDock} from '../commands/routeStation.js';
export function ContextProjection({overlayRef}){
 const scratch=useMemo(()=>new THREE.Vector3(),[]);
 useFrame(({camera,size})=>{
  const el=overlayRef.current;if(!el)return;
  const s=useSketchStore.getState(),n=s.nodes[s.selectedNodeId],span=connectionIndex(s.segments).byId.get(s.selectedSegmentId);
  let pos=n?.pos;
  if(!pos&&span){const a=s.nodes[span.startNode]?.pos,b=s.nodes[span.endNode]?.pos,w=s.selectedStation?.segmentId===span.id?stationWitness(s,span.id,{hit:s.selectedStation.hit}):null;pos=w?.position??(a&&b?a.map((v,i)=>(v+b[i])/2):null);}
  let p=null;if(pos){scratch.fromArray(pos).project(camera);p={x:(scratch.x+1)*size.width/2,y:(1-scratch.y)*size.height/2,z:scratch.z};}
  const d=contextDock(p,size.width,size.height,el.offsetWidth,el.offsetHeight);
  el.style.left=Math.round(d.x)+'px';el.style.top=Math.round(d.y)+'px';
 });
 return null;
}
