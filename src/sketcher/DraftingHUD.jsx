import React from 'react';
import { useSketchStore } from './SketcherStore';
export function DraftingHUD(){
  const draft=useSketchStore(s=>s.draftingState);
  const start=useSketchStore(s=>s.nodes[draft.startNodeId]?.pos);
  if(!draft.isDrawing||!draft.currentPos||!start)return null;
  const p=[draft.currentPos.x,draft.currentPos.y,draft.currentPos.z];
  const d=p.map((v,i)=>v-start[i]),length=Math.hypot(...d);
  const angle=Math.atan2(d[1],d[0])*180/Math.PI;
  return <div data-testid="sketcher-drafting-hud" className="absolute bottom-10 left-2 z-20 rounded border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs text-slate-100 pointer-events-none">
    <div>XYZ: {p.map(v=>v.toFixed(2)).join(' / ')} mm</div>
    <div>ΔXYZ: {d.map(v=>v.toFixed(2)).join(' / ')} mm</div>
    <div>Length: {length.toFixed(2)} mm · XY azimuth: {angle.toFixed(1)}°</div>
  </div>;
}
