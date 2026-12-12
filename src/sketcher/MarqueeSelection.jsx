import React, { useEffect, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useSketchStore } from './SketcherStore';
import { segmentHitsRect,clipDepth } from './viewport/viewportMath.js';
import {scopedGraph} from './modelBranchIndex.js';

export const MarqueeSelection=({enabled=false,onComplete,branchId=null})=>{
  const {gl,camera}=useThree();
  const drag=useRef(null);
  const [box,setBox]=useState(null);
  useEffect(()=>{
    if(!enabled)return;
    const canvas=gl.domElement;
    const point=e=>{const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
    const cancel=()=>{drag.current=null;setBox(null);};
    const down=e=>{if(e.button!==0)return;e.stopImmediatePropagation();e.preventDefault();const p=point(e);drag.current=p;setBox({a:p,b:p});canvas.setPointerCapture(e.pointerId);};
    const move=e=>{if(!drag.current)return;e.stopImmediatePropagation();setBox({a:drag.current,b:point(e)});};
    const up=e=>{
      if(!drag.current)return;e.stopImmediatePropagation();
      const a=drag.current,b=point(e);cancel();
      if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
      if(Math.hypot(a[0]-b[0],a[1]-b[1])<4)return;
      const rect={left:Math.min(a[0],b[0]),right:Math.max(a[0],b[0]),top:Math.min(a[1],b[1]),bottom:Math.max(a[1],b[1])};
      const contained=b[0]>=a[0];
      const state=useSketchStore.getState();
      const {setSelectedItems,setSelectedNodeId}=state;
      const {nodes,segments}=scopedGraph(state.nodes,state.segments,state.sourceModel,branchId);
      camera.updateMatrixWorld();
      const matrix=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      const projected=new Map(),homogeneous=new Map();
      const screen=p=>[(p[0]/p[3]+1)*canvas.clientWidth/2,(1-p[1]/p[3])*canvas.clientHeight/2];
      for(const [id,n] of Object.entries(nodes)){const v=new THREE.Vector4(...n.pos,1).applyMatrix4(matrix).toArray();homogeneous.set(id,v);if(v[3]>0&&Math.abs(v[2])<=v[3])projected.set(id,screen(v));}
      const pickedNodes=[...projected].filter(([,p])=>segmentHitsRect(p,p,rect,true)).map(([id])=>id);
      const pickedSegments=segments.filter(s=>{
        if(contained){const p=projected.get(s.startNode),q=projected.get(s.endNode);return p&&q&&segmentHitsRect(p,q,rect,true);}
        const p=homogeneous.get(s.startNode),q=homogeneous.get(s.endNode),clipped=p&&q&&clipDepth(p,q);
        return clipped&&segmentHitsRect(screen(clipped[0]),screen(clipped[1]),rect,false);
      }).map(s=>s.id);
      setSelectedNodeId(null);setSelectedItems({nodes:pickedNodes,segments:pickedSegments});onComplete?.();
    };
    const key=e=>{if(e.key==='Escape'){cancel();onComplete?.();}};
    canvas.addEventListener('pointerdown',down,true);canvas.addEventListener('pointermove',move,true);canvas.addEventListener('pointerup',up,true);canvas.addEventListener('pointercancel',cancel,true);window.addEventListener('keydown',key);
    return()=>{canvas.removeEventListener('pointerdown',down,true);canvas.removeEventListener('pointermove',move,true);canvas.removeEventListener('pointerup',up,true);canvas.removeEventListener('pointercancel',cancel,true);window.removeEventListener('keydown',key);};
  },[enabled,gl,camera,onComplete,branchId]);
  if(!enabled||!box)return null;
  const left=Math.min(box.a[0],box.b[0]),top=Math.min(box.a[1],box.b[1]);
  return <Html fullscreen style={{pointerEvents:'none'}}><div style={{position:'absolute',left,top,width:Math.abs(box.a[0]-box.b[0]),height:Math.abs(box.a[1]-box.b[1]),border:'1px solid #60a5fa',background:'rgba(59,130,246,.18)',pointerEvents:'none'}}/></Html>;
};
export default MarqueeSelection;
