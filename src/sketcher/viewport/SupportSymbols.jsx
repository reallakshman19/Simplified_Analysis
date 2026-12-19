import React,{useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {useSketchStore} from '../SketcherStore';
import {useAppStore} from '../../store/appStore.js';
import {symbolGeometry} from '../../core/graphics/symbolGeometry.js';
import {localRenderPoint,renderOrigin} from './localRenderOrigin.js';
import {sketchSupportGroups} from './supportSymbols.js';
const noPick=()=>{}; // the support ball on the pipe is the handle: select, drag and snap use it
function Group({items,positions}){
 const mesh=useRef(null),invalidate=useThree(s=>s.invalidate),shape=JSON.stringify(items);
 const geometry=useMemo(()=>symbolGeometry(items),[shape]);
 useEffect(()=>()=>geometry?.dispose(),[geometry]);
 useLayoutEffect(()=>{
  const m=mesh.current;if(!m)return;const origin=renderOrigin(positions[0]),matrix=new THREE.Matrix4();
  m.position.set(...origin);positions.forEach((p,i)=>m.setMatrixAt(i,matrix.makeTranslation(...localRenderPoint(p,origin))));
  m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();invalidate();
 },[positions,geometry,invalidate]);
 return geometry&&<instancedMesh ref={mesh} args={[geometry,undefined,positions.length]} raycast={noPick} userData={{supportSymbols:positions.length}}><meshBasicMaterial vertexColors toneMapped={false}/></instancedMesh>;
}
/** Every support in the Sketcher, drawn by the graphic mapping protocol. Display only. */
export const SupportSymbols=React.memo(function SupportSymbols({nodes,segments,diameters}){
 const show=useSketchStore(s=>s.showSupportSymbols),verticalAxis=useAppStore(s=>s.projectFrame.upAxis);
 const groups=useMemo(()=>show?sketchSupportGroups({nodes,segments,diameters,verticalAxis}):new Map(),[show,nodes,segments,diameters,verticalAxis]);
 return <group>{[...groups].map(([key,g])=><Group key={key+':'+g.ids.length} {...g}/>)}</group>;
});
