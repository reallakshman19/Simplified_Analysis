/** One circular centerline basis for selection and results; no fabricated station stress. */
const finite=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function isoArcPoint(seg,start,t){
 const a=seg?.meta?.arc;if(!a||!finite(a.centerMm)||!finite(a.normal)||!Number.isFinite(a.sweepRad))return null;
 const p=Array.isArray(start)?start:[start?.x,start?.y,start?.z],n=Math.hypot(...a.normal);
 if(!finite(p)||!(n>0))return null;
 const u=p.map((x,i)=>x-a.centerMm[i]),v=cross(a.normal.map(x=>x/n),u),th=t*a.sweepRad;
 return a.centerMm.map((x,i)=>x+u[i]*Math.cos(th)+v[i]*Math.sin(th));
}
export function isoArcScreenPolyline(seg,start,project,steps=16){
 if(!isoArcPoint(seg,start,0))return null;
 return Array.from({length:steps+1},(_,i)=>project(isoArcPoint(seg,start,i/steps)));
}
export function isoArcDisplacedPoints(seg,start,solveRes,scale){
 const stations=solveRes.arcStations?.[seg.id];
 if(scale===0)return Array.from({length:17},(_,i)=>isoArcPoint(seg,start,i/16)).filter(Boolean);
 // Only show numerical displacements at actual computed stations, not an invented interpolation.
 if(!stations?.length)return null;
 const d=solveRes.nodeDisplacements??{};
 if(!stations.every(s=>finite(d[s.nodeId])))return null;
 if(stations.every(s=>Math.hypot(...d[s.nodeId])===0))return Array.from({length:17},(_,i)=>isoArcPoint(seg,start,i/16)).filter(Boolean);
 if(stations.length<3)return null; // No interior numerical stations available for a nonzero deflected curve.
 return stations.map(s=>isoArcPoint(seg,start,s.t)?.map((x,i)=>x+d[s.nodeId][i]*scale)).filter(Boolean);
}
