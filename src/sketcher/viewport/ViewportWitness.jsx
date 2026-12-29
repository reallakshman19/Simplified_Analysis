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
  const pipeColors=()=>{const colors={};get().scene.traverseVisible(o=>{if(!o.userData.sketchPipeEntries||!o.instanceColor)return;const c=new THREE.Color();for(const [i,e] of o.userData.sketchPipeEntries.entries()){o.getColorAt(i,c);colors[e.id]='#'+c.getHexString();}});return colors;};
  window.__SKETCHER_PIPE_COLORS__=pipeColors;
  const layers=(pipeId=null)=>{const out=[];get().scene.traverse(layer=>{if(!layer.userData.sketchFullLayer&&!layer.userData.sketchIsolatedLayer)return;const row={kind:layer.userData.sketchFullLayer?'full':'isolated',uuid:layer.uuid,visible:layer.visible,meshes:[],pipe:null};layer.traverse(o=>{if(!o.userData.sketchPipeEntries)return;row.meshes.push({uuid:o.uuid,count:o.count});if(pipeId!=null){const slot=o.userData.sketchPipeEntries.findIndex(e=>e.id===pipeId);if(slot>=0){const matrix=new THREE.Matrix4();o.getMatrixAt(slot,matrix);row.pipe={id:pipeId,center:new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(o.matrixWorld).toArray(),uuid:o.uuid};}}});out.push(row);});return out;};
  window.__SKETCHER_LAYER_WITNESS__=layers;
  // E2E-only render readiness, distinct from the already-restored Zustand
  // graph. Read actual visible instance transforms, not authored positions.
  const nodeRender=id=>{const out=[];get().scene.traverseVisible(o=>{if(!o.isInstancedMesh||!o.userData.sketchNodeIds)return;const slot=o.userData.sketchNodeIds.indexOf(id);if(slot<0||slot>=o.count)return;const m=new THREE.Matrix4();o.getMatrixAt(slot,m);const scale=new THREE.Vector3().setFromMatrixScale(m);if(scale.lengthSq()===0)return;o.updateWorldMatrix(true,false);out.push(new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(o.matrixWorld).toArray());});return out;};
  window.__SKETCHER_NODE_RENDER_WITNESS__=nodeRender;
  return ()=>{if(window.__SKETCHER_PROJECT_POINT__===project)delete window.__SKETCHER_PROJECT_POINT__;if(window.__SKETCHER_RESULT_GRAPHICS__===resultGraphics)delete window.__SKETCHER_RESULT_GRAPHICS__;if(window.__SKETCHER_PIPE_COLORS__===pipeColors)delete window.__SKETCHER_PIPE_COLORS__;if(window.__SKETCHER_LAYER_WITNESS__===layers)delete window.__SKETCHER_LAYER_WITNESS__;if(window.__SKETCHER_NODE_RENDER_WITNESS__===nodeRender)delete window.__SKETCHER_NODE_RENDER_WITNESS__;};
 },[get]);
 return null;
}
