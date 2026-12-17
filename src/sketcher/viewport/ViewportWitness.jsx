import {useEffect} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
export function ViewportWitness(){
 const get=useThree(s=>s.get);
 useEffect(()=>{
  if(!window.__SIMPLIFIED_ANALYSIS_E2E__)return;
  const project=point=>{const {camera,gl}=get(),r=gl.domElement.getBoundingClientRect();camera.updateMatrixWorld();const p=new THREE.Vector3(...point).project(camera);return {x:r.left+(p.x+1)*r.width/2,y:r.top+(1-p.y)*r.height/2,z:p.z};};
  window.__SKETCHER_PROJECT_POINT__=project;
  return ()=>{if(window.__SKETCHER_PROJECT_POINT__===project)delete window.__SKETCHER_PROJECT_POINT__;};
 },[get]);
 return null;
}
