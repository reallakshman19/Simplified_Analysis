/** Closest points between two finite 3D centerline intervals. */
const sub = (a,b) => a.map((x,i)=>x-b[i]);
const dot = (a,b) => a.reduce((sum,x,i)=>sum+x*b[i],0);
const clamp = x => Math.max(0,Math.min(1,x));
export const isoBetweenPoints = (a,b,t) => a.map((x,i)=>x+(b[i]-x)*t);
export const isoPointDistance = (a,b) => Math.hypot(...sub(a,b));

export function isoIntervalsDistance(a,b,c,d) {
  const u=sub(b,a),v=sub(d,c),w=sub(a,c);
  const uu=dot(u,u),vv=dot(v,v),uv=dot(u,v),uw=dot(u,w),vw=dot(v,w);
  const pairs=[
    [0,vv?clamp(vw/vv):0],
    [1,vv?clamp((vw+uv)/vv):0],
    [uu?clamp(-uw/uu):0,0],
    [uu?clamp((uv-uw)/uu):0,1],
  ];
  const determinant=uu*vv-uv*uv;
  if (determinant>uu*vv*1e-14) {
    const s=(uv*vw-vv*uw)/determinant,t=(uu*vw-uv*uw)/determinant;
    if (s>=0 && s<=1 && t>=0 && t<=1) pairs.push([s,t]);
  }
  let best;
  for (const [s,t] of pairs) {
    const left=isoBetweenPoints(a,b,s), right=isoBetweenPoints(c,d,t);
    const distance=isoPointDistance(left,right);
    if (!best || distance<best.distance) best={left,right,distance,s,t};
  }
  return best;
}
