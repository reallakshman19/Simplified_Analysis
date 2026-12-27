import {useEffect} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
export function ViewportWitness(){
 const get=useThree(s=>s.get);
 useEffect(()=>{
  if(!window.__SIMPLIFIED_ANALYSIS_E2E__)return;
  const project=point=>{const {camera,gl}=get(),r=gl.domElement.getBoundingClientRect();camera.updateMatrixWorld();const p=new THREE.Vector3(...point).project(camera);return {x:r.left+(p.x+1)*r.width/2,y:r.top+(1-p.y)*r.height/2,z:p.z};};
  window.__SKETCHER_PROJECT_POINT__=project;
  const resultGraphics=()=>{const out=[];get().scene.traverse(o=>{if(!o.userData.sketchCaseGraphics)return;out.push({mode:o.userData.sketchCaseGraphics,origin:o.position.toArray(),positions:Array.from(o.geometry.attributes.position.array),colors:Array.from(o.geometry.attributes.color.array)});});return out;};
  window.__SKETCHER_RESULT_GRAPHICS__=resultGraphics;
  const pipeColors=()=>{const colors={};get().scene.traverse(o=>{if(!o.userData.sketchPipeEntries||!o.instanceColor)return;const c=new THREE.Color();for(const [i,e] of o.userData.sketchPipeEntries.entries()){o.getColorAt(i,c);colors[e.id]='#'+c.getHexString();}});return colors;};
  window.__SKETCHER_PIPE_COLORS__=pipeColors;
  return ()=>{if(window.__SKETCHER_PROJECT_POINT__===project)delete window.__SKETCHER_PROJECT_POINT__;if(window.__SKETCHER_RESULT_GRAPHICS__===resultGraphics)delete window.__SKETCHER_RESULT_GRAPHICS__;if(window.__SKETCHER_PIPE_COLORS__===pipeColors)delete window.__SKETCHER_PIPE_COLORS__;};
 },[get]);
 return null;
}
