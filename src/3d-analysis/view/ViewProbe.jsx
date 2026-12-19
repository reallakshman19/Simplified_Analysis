import {useEffect} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {useAnalysisStore} from '../AnalysisStore';
import {useViewOptions} from './viewOptions.js';
import {planElbows} from './elbowGeometry.js';
import {supportDisplay} from '../model/supportDisplay.js';
export function ViewProbe(){
  const {camera,size,controls,scene,gl}=useThree();
  useEffect(()=>{
    if(typeof window==='undefined'||window.__SIMPLIFIED_ANALYSIS_E2E__!==true)return;
    const project=p=>{camera.updateMatrixWorld();const v=new THREE.Vector3(...p).project(camera);return [(v.x+1)*size.width/2,(1-v.y)*size.height/2];};
    window.__SIMPLIFIED_ANALYSIS_VIEW__={size:()=>({width:size.width,height:size.height}),project:()=>Object.fromEntries(Object.entries(useAnalysisStore.getState().nodes).map(([id,n])=>[id,project(n.pos)])),camera:()=>({position:camera.position.toArray(),target:controls?.target?.toArray()??null,up:camera.up.toArray(),zoom:camera.zoom,ortho:!!camera.isOrthographicCamera}),
      instancedPipes:()=>{let count=0;scene.traverse(o=>{if(o.isInstancedMesh&&o.userData?.instancedPipeCount)count+=o.count;});return count;},
      renderStats:()=>({calls:gl.info.render.calls,triangles:gl.info.render.triangles}),
      loads:()=>{const rows=[];scene.traverse(o=>{if(o.userData?.supportLoad)rows.push({node:o.userData.supportLoad,F_N:o.userData.force});});return rows;},
      elbows:()=>{const p=planElbows(useAnalysisStore.getState());return [...p.arcs.map(a=>({corner:a.corner,R_mm:a.R_mm,angle_deg:a.angleRad*180/Math.PI,drawn:'arc',solverReason:a.solverReason})),...p.sharp.map(a=>({...a,drawn:'sharp'}))];},
      supports:()=>{const s=useAnalysisStore.getState(),scale=useViewOptions.getState().symbolScale;return Object.entries(s.nodes).flatMap(([id,node])=>{const d=supportDisplay({...s,id,node,scale});if(!d)return [];const p=d.items[0]?.primitives[0];const relative=p?.tipMm?p.tipMm.map((x,i)=>(x+p.baseMm[i])/2):p?.centerMm??[0,0,0];return [{node:id,kind:d.kind,families:d.families,parts:d.items.flatMap(i=>i.primitives),screen:project(node.pos.map((x,i)=>x+relative[i]))}];});},
    };return()=>{delete window.__SIMPLIFIED_ANALYSIS_VIEW__;};
  },[camera,size,controls,scene,gl]);return null;
}
