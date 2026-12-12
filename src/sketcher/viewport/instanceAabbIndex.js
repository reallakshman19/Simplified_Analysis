// AABB tree in mesh-local coordinates. Slots never change during refit.
export function unionBounds(a,b){
  return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.min(a[2],b[2]),Math.max(a[3],b[3]),Math.max(a[4],b[4]),Math.max(a[5],b[5])];
}
export function rayHitsBounds(origin,dir,b){
  let lo=0,hi=Infinity;
  for(let i=0;i<3;i++){
    if(dir[i]===0){if(origin[i]<b[i]||origin[i]>b[i+3])return false;continue;}
    let a=(b[i]-origin[i])/dir[i],z=(b[i+3]-origin[i])/dir[i];
    if(a>z)[a,z]=[z,a];lo=Math.max(lo,a);hi=Math.min(hi,z);if(hi<lo)return false;
  }
  return true;
}
export function createInstanceAabbIndex(bounds){
  const leaves=new Map();
  function build(slots,parent=null){
    if(!slots.length)return null;
    const node={parent};
    if(slots.length===1){node.slot=slots[0];node.bounds=bounds[node.slot];leaves.set(node.slot,node);return node;}
    const envelope=slots.map(i=>bounds[i]).reduce(unionBounds);
    let axis=0;for(let i=1;i<3;i++)if(envelope[i+3]-envelope[i]>envelope[axis+3]-envelope[axis])axis=i;
    slots.sort((a,b)=>(bounds[a][axis]+bounds[a][axis+3])-(bounds[b][axis]+bounds[b][axis+3])||a-b);
    const middle=slots.length>>1;
    node.left=build(slots.slice(0,middle),node);node.right=build(slots.slice(middle),node);
    node.bounds=unionBounds(node.left.bounds,node.right.bounds);return node;
  }
  const root=build(bounds.map((_,i)=>i));
  return {
    refit(slot,box){let n=leaves.get(slot);if(!n)return false;n.bounds=box;while(n.parent){n=n.parent;n.bounds=unionBounds(n.left.bounds,n.right.bounds);}return true;},
    query(origin,dir){const hits=[],stack=root?[root]:[];while(stack.length){const n=stack.pop();if(!rayHitsBounds(origin,dir,n.bounds))continue;if(n.slot!==undefined)hits.push(n.slot);else stack.push(n.left,n.right);}return hits;}
  };
}
