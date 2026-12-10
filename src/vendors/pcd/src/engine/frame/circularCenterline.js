const finite=Number.isFinite,vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite),sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
/** Explicit circular arc, same signed axis/centre/sweep convention as the mesh. */
export function circularCenterline(start,end,arc){
 if(!vec(start)||!vec(end)||!vec(arc?.centerMm)||!vec(arc?.normal)||!finite(arc.sweepRad)||Math.abs(arc.sweepRad)<1e-8||Math.abs(arc.sweepRad)>=2*Math.PI)return null;
 const c=arc.centerMm,norm=Math.hypot(...arc.normal),u=sub(start,c),radiusMm=Math.hypot(...u);if(!(norm>0&&radiusMm>0))return null;
 const n=arc.normal.map(x=>x/norm);if(Math.abs(dot(u,n))>1e-7*radiusMm)return null;
 const v=cross(n,u),at=t=>c.map((x,i)=>x+u[i]*Math.cos(t*arc.sweepRad)+v[i]*Math.sin(t*arc.sweepRad));
 if(Math.hypot(...sub(at(1),end))>Math.max(1e-5,radiusMm*1e-7))return null;
 return {radiusMm,sweepRad:arc.sweepRad,at,sagitta:(t0,t1)=>radiusMm*(1-Math.cos(Math.abs(arc.sweepRad*(t1-t0))/2))};
}
