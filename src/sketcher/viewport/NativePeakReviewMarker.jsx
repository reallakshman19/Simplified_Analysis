import React,{useMemo} from 'react';
import {Html} from '@react-three/drei';
import {useSketchStore} from '../SketcherStore.js';
import {useAnalysisStore} from '../../3d-analysis/AnalysisStore.js';
import {useAppStore} from '../../store/appStore.js';
import {currentNativePeakFocus} from '../review/nativePeakFocus.js';
export function NativePeakReviewMarker({focus}){
 const nodes=useSketchStore(s=>focus?s.nodes:null),segments=useSketchStore(s=>focus?s.segments:null),source=useSketchStore(s=>focus?s.sourceModel:null),revision=useSketchStore(s=>focus?s.modelRevision:null),calc=useAnalysisStore(c=>focus?c:null),up=useAppStore(s=>s.projectFrame.upAxis);
 const r=useMemo(()=>focus&&calc?currentNativePeakFocus(useSketchStore.getState(),calc,focus,up):null,[focus,nodes,segments,source,revision,calc,up]);
 if(!r)return null;
 const drift=r.displacement;
 return <group position={r.point} userData={{nativePeakReview:true,solverNodeId:r.solverNodeId}}>
  <lineSegments raycast={()=>{}} renderOrder={24}><bufferGeometry><bufferAttribute attach="attributes-position" args={[new Float32Array([0,0,0,...drift]),3]}/></bufferGeometry><lineBasicMaterial color="#fbbf24" depthTest={false}/></lineSegments>
  <Html center style={{pointerEvents:'none'}}><div data-testid="native-elbow-peak-marker" data-solver-node={r.solverNodeId} data-station-mm={r.stationMm} className="rounded border border-amber-400 bg-slate-950/95 text-amber-200 px-1 text-[11px] whitespace-nowrap">◎ {r.caseId} {r.which} {r.valueMm.toPrecision(4)} mm · station {r.stationMm.toFixed(2)} mm</div></Html>
 </group>;
}
