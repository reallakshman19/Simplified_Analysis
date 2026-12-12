// Screen-space label collision layout. Input order is priority order.
export function screenLabelLayout(labels,width,height){
 const cells=new Map(),visible=new Set(),cell=64;
 for(const l of labels){
  const {id,x,y,w,h}=l;if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0)continue;
  const r={left:x-w/2,right:x+w/2,top:y-h/2,bottom:y+h/2};
  if(r.left<0||r.right>width||r.top<0||r.bottom>height)continue;
  const keys=[];for(let i=Math.floor(r.left/cell);i<=Math.floor(r.right/cell);i++)for(let j=Math.floor(r.top/cell);j<=Math.floor(r.bottom/cell);j++)keys.push(i+':'+j);
  if(keys.some(k=>(cells.get(k)||[]).some(a=>a.left<r.right&&a.right>r.left&&a.top<r.bottom&&a.bottom>r.top)))continue;
  for(const k of keys){if(!cells.has(k))cells.set(k,[]);cells.get(k).push(r);}visible.add(id);
 }
 return visible;
}
export function worldPerScreenPixel(projectionY,depth,height,perspective){
 if(!Number.isFinite(projectionY)||projectionY===0||!(height>0)||perspective&&!(depth>0))return null;
 return 2*(perspective?depth:1)/(Math.abs(projectionY)*height);
}
