import {useAdvancedView} from '../advanced/viewStore.js';
import {visibility,insideSection} from '../advanced/section.js';
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useAnalysisStore } from '../AnalysisStore';
import { useBoxStore } from './boxStore.js';
import { boxHits,rectOf,validBox } from './boxMath.js';
export function BoxTool(){
  const {gl,camera,controls}=useThree();const tool=useAnalysisStore(s=>s.activeTool);
  useEffect(()=>{
    if(!['marquee','box-select'].includes(tool)||!controls)return;
    const el=gl.domElement;let start=null,id=null,enabled=true;
    const rect=p=>rectOf(start,p);const point=e=>{const b=el.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top];};
    const cancel=()=>{const active=id;id=null;start=null;useBoxStore.getState().setRect(null);controls.enabled=enabled;if(active!==null&&el.hasPointerCapture(active))el.releasePointerCapture(active);};
    const down=e=>{if(e.button!==0||id!==null)return; e.preventDefault();e.stopImmediatePropagation();id=e.pointerId;start=point(e);enabled=controls.enabled;controls.enabled=false;el.setPointerCapture(id);};
    const move=e=>{if(e.pointerId!==id||!start)return;e.stopImmediatePropagation();useBoxStore.getState().setRect(rect(point(e)));};
    const up=e=>{if(e.pointerId!==id||!start)return;e.stopImmediatePropagation();const r=rect(point(e)),s=useAnalysisStore.getState();cancel();useAnalysisStore.setState({activeTool:'select'});if(!validBox(r))return;
      camera.updateMatrixWorld();const b=el.getBoundingClientRect();
      const v=useAdvancedView.getState(),shown=visibility(s.nodes,s.segments,v.hidden,v.isolated);
      const project=p=>{if(!insideSection(p,v.section))return null;const q=new THREE.Vector3(...p).project(camera);return q.z>=-1&&q.z<=1?[(q.x+1)*b.width/2,(1-q.y)*b.height/2]:null;};
      const h=boxHits({nodes:shown.nodes,segments:shown.segments,rect:r,project});
      if(tool==='marquee'){if(h.zoomPoints.length)s.requestCamera('points',null,h.zoomPoints);}
      else if(h.segmentIds.length)s.selectSegments(h.segmentIds,e.shiftKey);
      else if(h.nodeIds.length===1)s.setSelectedNode(h.nodeIds[0]);
    };
    const abort=e=>{if(e.pointerId!==id)return;cancel();useAnalysisStore.getState().setActiveTool('select');};
    el.addEventListener('pointerdown',down,true);el.addEventListener('pointermove',move,true);el.addEventListener('pointerup',up,true);el.addEventListener('pointercancel',abort,true);el.addEventListener('lostpointercapture',abort,true);
    return()=>{el.removeEventListener('pointerdown',down,true);el.removeEventListener('pointermove',move,true);el.removeEventListener('pointerup',up,true);el.removeEventListener('pointercancel',abort,true);el.removeEventListener('lostpointercapture',abort,true);if(id!==null)cancel();};
  },[tool,gl,camera,controls]);return null;
}
