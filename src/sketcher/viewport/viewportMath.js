/** Camera and selection math, independent of DOM, renderer and engineering state. */
export function fitSketchBounds(points,width,height,direction,up,minimumSpan,padding,fov=50){
  if(!(width>0&&height>0&&minimumSpan>0&&padding>=1))throw new Error("Invalid viewport fit parameters");
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>{const l=Math.hypot(...a);if(!(l>0))throw new Error("Invalid camera basis");return a.map(v=>v/l);};
  const d=unit(direction),right=unit(cross(up,d)),vertical=unit(cross(d,right));
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const p of points){if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite))throw new Error("Nonfinite model coordinate");for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i]);}}
  const center=points.length?lo.map((v,i)=>v+(hi[i]-v)/2):[0,0,0];
  let x=minimumSpan/2,y=minimumSpan/2,depth=minimumSpan/2,radius=minimumSpan/2;
  for(const p of points){const v=p.map((n,i)=>n-center[i]);x=Math.max(x,Math.abs(dot(v,right)));y=Math.max(y,Math.abs(dot(v,vertical)));depth=Math.max(depth,Math.abs(dot(v,d)));radius=Math.max(radius,Math.hypot(...v));}
  const halfAngle=Math.atan(Math.tan(fov*Math.PI/360)*Math.min(1,width/height));
  const distance=padding*radius/Math.sin(halfAngle);
  return {center,direction:d,up:vertical,right,zoom:Math.min(width/(2*x*padding),height/(2*y*padding)),distance,near:Math.max(0.01,distance-radius*1.05),far:distance+radius*2+minimumSpan,depth,radius};
}

export function segmentHitsRect(a,b,rect,contained=false){
  const inside=p=>p[0]>=rect.left&&p[0]<=rect.right&&p[1]>=rect.top&&p[1]<=rect.bottom;
  if(contained)return inside(a)&&inside(b);
  let lo=0,hi=1;
  const dx=b[0]-a[0],dy=b[1]-a[1];
  for(const [p,q] of [[-dx,a[0]-rect.left],[dx,rect.right-a[0]],[-dy,a[1]-rect.top],[dy,rect.bottom-a[1]]]){
    if(p===0){if(q<0)return false;continue;}
    const t=q/p;
    if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);
    if(lo>hi)return false;
  }
  return true;
}

// Clip homogeneous coordinates against depth and positive w before projection.
export function clipDepth(a,b){
  let lo=0,hi=1;
  for(const plane of [p=>p[3]+p[2],p=>p[3]-p[2],p=>p[3]-1e-9]){
    const x=plane(a),y=plane(b);
    if(x<0&&y<0)return null;
    if(x<0)lo=Math.max(lo,x/(x-y));
    if(y<0)hi=Math.min(hi,x/(x-y));
    if(lo>hi)return null;
  }
  const lerp=t=>a.map((v,i)=>v+(b[i]-v)*t);
  return [lerp(lo),lerp(hi)];
}
