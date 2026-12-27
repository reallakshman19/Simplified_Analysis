import {useLayoutEffect} from 'react';import {useThree} from '@react-three/fiber';import * as THREE from 'three';
import {registerVectorViewport} from '../svg/viewportExportBridge.js';
export function VectorViewportBridge({view,branchId,resultOverlay,resultView}){
 const get=useThree(s=>s.get);
 useLayoutEffect(()=>registerVectorViewport(()=>{const {camera,size}=get();camera.updateMatrixWorld();
 const matrix=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray();
 return {camera:{matrix,width:size.width,height:size.height,view},branchId,resultView:resultOverlay&&resultView.mode!=='screen'?{...resultView}:null};}),[get,view,branchId,resultOverlay,resultView]);
 return null;
}
