// Mesh-local AABB hierarchy. Stable slots survive refit and visibility changes.
// A null leaf is invisible/degenerate, not a point at the model origin.
export function unionBounds(a,b){
  if(!a)return b;if(!b)return a;
  return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.min(a[2],b[2]),Math.max(a[3],b[3]),Math.max(a[4],b[4]),Math.max(a[5],b[5])];
}
export function rayHitsBounds(origin,dir,b){
  if(!b)return false;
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
  function build(slots,parent=null,depth=0){
    if(!slots.length)return null;
    const node={parent,depth};
    if(slots.length===1){node.slot=slots[0];node.bounds=bounds[node.slot];leaves.set(node.slot,node);return node;}
    let envelope=null;
    for(const slot of slots){const b=bounds[slot];if(!b)continue;if(!envelope){envelope=b.slice();continue;}for(let k=0;k<3;k++){envelope[k]=Math.min(envelope[k],b[k]);envelope[k+3]=Math.max(envelope[k+3],b[k+3]);}}
    let axis=0;if(envelope)for(let i=1;i<3;i++)if(envelope[i+3]-envelope[i]>envelope[axis+3]-envelope[axis])axis=i;
    const center=i=>bounds[i]?bounds[i][axis]+bounds[i][axis+3]:0;
    slots.sort((a,b)=>center(a)-center(b)||a-b);
    const middle=slots.length>>1;
    node.left=build(slots.slice(0,middle),node,depth+1);node.right=build(slots.slice(middle),node,depth+1);
    node.bounds=unionBounds(node.left.bounds,node.right.bounds);return node;
  }
  const root=build(bounds.map((_,i)=>i));
  function refitMany(updates){
    const levels=new Map();let changed=0,highest=0;
    for(const [slot,box] of updates){
      const leaf=leaves.get(slot);if(!leaf)continue;
      leaf.bounds=box;changed++;
      for(let n=leaf.parent;n;n=n.parent){
        let level=levels.get(n.depth);if(!level){level=new Set();levels.set(n.depth,level);}
        if(level.has(n))break; // this ancestor chain is already registered
        level.add(n);highest=Math.max(highest,n.depth);
      }
    }
    let internal=0;
    for(let depth=highest;depth>=0;depth--)for(const n of levels.get(depth)||[]){n.bounds=unionBounds(n.left.bounds,n.right.bounds);internal++;}
    return {changed,internal};
  }
  return {
    refit(slot,box){if(!leaves.has(slot))return false;refitMany([[slot,box]]);return true;},
    refitMany,
    query(origin,dir){const hits=[],stack=root?[root]:[];while(stack.length){const n=stack.pop();if(!rayHitsBounds(origin,dir,n.bounds))continue;if(n.slot!==undefined)hits.push(n.slot);else stack.push(n.left,n.right);}return hits;}
  };
}
