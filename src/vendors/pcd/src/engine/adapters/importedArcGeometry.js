const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const scale=(a,k)=>a.map(x=>x*k);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>Math.hypot(...a);
const unit=a=>scale(a,1/norm(a));
const coord=n=>[n.x,n.y,n.z];
const point=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const positive=x=>Number.isFinite(x)&&x>0;
export function arcFromTangentIntersection(a,b,intersection,radius,tolerance){
  if(!point(a)||!point(b)||!point(intersection)||!positive(radius))return null;
  const v=sub(a,intersection),w=sub(b,intersection),l=norm(v),m=norm(w);
  if(!positive(l)||!positive(m)||Math.abs(l-m)>tolerance)return null;
  const u=unit(v),z=unit(w),cos=Math.max(-1,Math.min(1,dot(u,z))),half=Math.acos(cos)/2;
  if(!(half>1e-6&&half<Math.PI/2-1e-6))return null;
  if(Math.abs(l*Math.tan(half)-radius)>tolerance)return null;
  return {centerMm:add(intersection,scale(unit(add(u,z)),l/Math.cos(half)))};
}

export function canonicalImportedArc(a,b,{center,intersection,radius,tolerance,normal,sweep}={}){
 const tol=tolerance??64*Number.EPSILON*Math.max(1,...a.map(Math.abs),...b.map(Math.abs),Math.abs(radius??0));
 if(!Number.isFinite(tol)||tol<0)return null;
 const origin=point(center)?center:arcFromTangentIntersection(a,b,intersection,radius,tol)?.centerMm;
 if(!point(origin))return null;
 const u=sub(a,origin),v=sub(b,origin),r=norm(u),r2=norm(v),axis=cross(u,v);
 if(!positive(r)||Math.abs(r-r2)>tol)return null;
 const n=point(normal)&&norm(normal)>0?unit(normal):norm(axis)>Number.EPSILON*r*r?unit(axis):null;
 if(!n||Math.abs(dot(n,u))>tol||Math.abs(dot(n,v))>tol)return null;
 const signed=Number.isFinite(sweep)?sweep:Math.atan2(dot(n,axis),dot(u,v));
 if(Math.abs(signed)<1e-8||Math.abs(signed)>=2*Math.PI)return null;
 const rotated=add(origin,add(scale(u,Math.cos(signed)),scale(cross(n,u),Math.sin(signed))));
 if(norm(sub(rotated,b))>Math.max(tol,64*Number.EPSILON*r))return null;
 return {centerMm:[...origin],normal:n,sweepRad:signed,basis:point(center)?'EXPLICIT_CENTER':'TANGENT_INTERSECTION_RADIUS'};
}
