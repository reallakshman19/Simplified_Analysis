import { useMemo } from 'react';
import { useSketchStore } from '../SketcherStore';

export function useWorkingPlaneExtent(workingPlane){
  const nodes=useSketchStore(s=>s.nodes);
  const elevation=useSketchStore(s=>s.workingElevation);
  const grid=useSketchStore(s=>s.gridSize);
  return useMemo(()=>{
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const n of Object.values(nodes))for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],n.pos[i]);hi[i]=Math.max(hi[i],n.pos[i]);}
    const center=lo.map((v,i)=>Number.isFinite(v)?v+(hi[i]-v)/2:0);
    const axis=workingPlane==='XY'?2:workingPlane==='XZ'?1:0;
    center[axis]=elevation;
    const span=Math.max(grid*10,...hi.map((v,i)=>Number.isFinite(v-lo[i])?v-lo[i]:0));
    return {center,span:span*4};
  },[nodes,elevation,grid,workingPlane]);
}
