const bounds=items=>{const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];let radius=0;for(const {piece:p} of items){for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p.a[k],p.b[k]);hi[k]=Math.max(hi[k],p.a[k],p.b[k]);}radius=Math.max(radius,p.radius);}return {lo,hi,radius};};
function build(items){
 const box=bounds(items);if(items.length<=8)return {...box,items,count:items.length};
 const axis=[0,1,2].reduce((a,b)=>box.hi[b]-box.lo[b]>box.hi[a]-box.lo[a]?b:a),mid=Math.floor(items.length/2),sorted=[...items].sort((a,b)=>(a.piece.a[axis]+a.piece.b[axis])-(b.piece.a[axis]+b.piece.b[axis])||a.i-b.i);
 return {...box,count:items.length,children:[build(sorted.slice(0,mid)),build(sorted.slice(mid))]};
}
const lower=(a,b)=>Math.hypot(...a.lo.map((x,k)=>Math.max(0,x-b.hi[k],b.lo[k]-a.hi[k])))-a.radius-b.radius;
/** Exact minimum for the supplied capsule pieces, including negative clearance.
 * AABB lower bounds use the maximum radius of each subtree. No missed pairs.
 */
export function indexedClearance(a,b,closest){
 if(!a.length||!b.length)return null;
 const A=build(a.map((piece,i)=>({piece,i}))),B=build(b.map((piece,i)=>({piece,i})));let best=null,tests=0;
 function visit(x,y){
  if(best&&lower(x,y)>best.clearanceMm+1e-12)return;
  if(x.items&&y.items){for(const p of x.items)for(const q of y.items){
   tests++;const hit=closest(p.piece.a,p.piece.b,q.piece.a,q.piece.b),clearanceMm=hit.distanceMm-p.piece.radius-q.piece.radius;
   if(!best||clearanceMm<best.clearanceMm||(clearanceMm===best.clearanceMm&&(p.i<best.i||p.i===best.i&&q.i<best.j)))best={clearanceMm,i:p.i,j:q.i,hit};
  }return;}
  const split=!x.items&&(y.items||x.count>=y.count)?x.children.map(z=>[z,y]):y.children.map(z=>[x,z]);
  split.sort((p,q)=>lower(...p)-lower(...q));for(const [p,q] of split)visit(p,q);
 }
 visit(A,B);if(!best)return null;
 const p=a[best.i],q=b[best.j],h=best.hit;
 return {clearanceMm:best.clearanceMm,criticalSegments:[p.id,q.id],points:[h.pointA,h.pointB],fractions:[p.t0+(p.t1-p.t0)*h.s,q.t0+(q.t1-q.t0)*h.t],evaluatedPairs:tests,possiblePairs:a.length*b.length};
}
