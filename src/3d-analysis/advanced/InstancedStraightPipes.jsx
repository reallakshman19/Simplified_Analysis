import React,{useLayoutEffect,useRef,useMemo} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {useAnalysisStore} from '../AnalysisStore';
import {visibleHit} from './SectionPlanes.jsx';
import {hoverMesh,clearHover,openContext} from '../view/meshInteraction.js';
import {instanceId,instanceIndex,hoverPaintChanges,effectiveInstanceHover,hoverUploadRanges,retainedInstanceHover} from './instancing.js';
import {useViewOptions} from '../view/viewOptions.js';
export function InstancedStraightPipes({rows}){
 const ref=useRef(null),invalidate=useThree(s=>s.invalidate),hover=useRef(null),painted=useRef(null),fullPaint=useRef(true),browserHover=useAnalysisStore(s=>s.hoverId),index=useMemo(()=>instanceIndex(rows),[rows]),activeHover=useViewOptions(s=>effectiveInstanceHover(index,s.hoverTip,browserHover));
 useLayoutEffect(()=>{const mesh=ref.current;if(!mesh)return;const object=new THREE.Object3D(),up=new THREE.Vector3(0,1,0);rows.forEach((r,i)=>{object.position.set(...r.mid);object.quaternion.setFromUnitVectors(up,new THREE.Vector3(...r.axis));object.scale.set(r.radius,r.length,r.radius);object.updateMatrix();mesh.setMatrixAt(i,object.matrix);});mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();invalidate();},[rows,invalidate]);
 useLayoutEffect(()=>{const mesh=ref.current;if(!mesh)return;const color=new THREE.Color('#60a5fa');rows.forEach((_,i)=>mesh.setColorAt(i,color));painted.current=null;fullPaint.current=true;if(mesh.instanceColor){mesh.instanceColor.clearUpdateRanges?.();mesh.instanceColor.onUpload?.(()=>{fullPaint.current=false;});mesh.instanceColor.needsUpdate=true;}invalidate();},[rows,invalidate]);
 useLayoutEffect(()=>{const mesh=ref.current;if(!mesh)return;const changes=hoverPaintChanges(index,painted.current,activeHover);if(!changes.length)return;for(const c of changes)mesh.setColorAt(c.index,new THREE.Color(c.highlight?'#93c5fd':'#60a5fa'));painted.current=activeHover;const color=mesh.instanceColor;if(color){for(const range of hoverUploadRanges(changes,fullPaint.current))color.addUpdateRange?.(range.start,range.count);color.needsUpdate=true;}invalidate();},[index,activeHover,invalidate]);
 useLayoutEffect(()=>{const old=hover.current;if(old!==null&&retainedInstanceHover(index,old)===null){clearHover('pipe',old);hover.current=null;}},[index]);
 useLayoutEffect(()=>()=>{if(hover.current!==null)clearHover('pipe',hover.current);hover.current=null;},[]);
 if(!rows.length)return null;
 const idOf=e=>visibleHit(e)?instanceId(rows,e.instanceId):null;
 const select=(e,fit=false)=>{const id=idOf(e);if(id===null)return;e.stopPropagation();const s=useAnalysisStore.getState();if(s.activeTool!=='select')return;s.toggleSegmentSelection(id,!!(e.nativeEvent.shiftKey||e.nativeEvent.ctrlKey||e.nativeEvent.metaKey));if(fit)s.requestCamera('selected');};
 return <instancedMesh ref={ref} key={rows.length} args={[undefined,undefined,rows.length]} onClick={e=>select(e)} onDoubleClick={e=>{const id=idOf(e);if(id!==null){e.stopPropagation();const s=useAnalysisStore.getState();if(s.activeTool!=='select')return;s.selectSegments([id]);s.requestCamera('selected');}}} onPointerMove={e=>{const id=idOf(e);if(id===null){if(hover.current!==null)clearHover('pipe',hover.current);hover.current=null;return;}if(hover.current&&hover.current!==id)clearHover('pipe',hover.current);hover.current=id;hoverMesh(e,'pipe',id);}} onPointerOut={()=>{if(hover.current!==null)clearHover('pipe',hover.current);hover.current=null;}} onContextMenu={e=>{const id=idOf(e);if(id!==null)openContext(e,'pipe',id);}} userData={{instancedPipeCount:rows.length}}><cylinderGeometry args={[1,1,1,16]}/><meshStandardMaterial roughness={.3} metalness={.2}/></instancedMesh>;
}
