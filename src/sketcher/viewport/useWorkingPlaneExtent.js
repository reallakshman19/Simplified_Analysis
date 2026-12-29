import {exactNodeBounds} from './nodeBounds.js';
import { useMemo,useRef } from 'react';
import { useSketchStore } from '../SketcherStore';

export function useWorkingPlaneExtent(workingPlane){
  const nodes=useSketchStore(s=>s.nodes);
  const elevation=useSketchStore(s=>s.workingElevation);
  const grid=useSketchStore(s=>s.gridSize);
  const previous=useRef(null);
  return useMemo(()=>{
    const {lo,hi}=exactNodeBounds(nodes,previous.current);previous.current=nodes;
    const center=lo.map((v,i)=>Number.isFinite(v)?v+(hi[i]-v)/2:0);
    const axis=workingPlane==='XY'?2:workingPlane==='XZ'?1:0;
    center[axis]=elevation;
    const span=Math.max(grid*10,...hi.map((v,i)=>Number.isFinite(v-lo[i])?v-lo[i]:0));
    return {center,span:span*4};
  },[nodes,elevation,grid,workingPlane]);
}
