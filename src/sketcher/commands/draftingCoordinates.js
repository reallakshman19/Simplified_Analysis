// Single coordinate rule for cursor preview and committed geometry. Units: mm.
export function resolveDraftingTarget({point,plane,elevation,start,snapNode,shift=false,alt=false,snap=v=>v}){
  const p=Array.isArray(point)?point:[point.x,point.y,point.z];
  const normal={XY:2,XZ:1,YZ:0}[plane];
  if(!p.every(Number.isFinite)||normal===undefined||!Number.isFinite(elevation))return null;
  if(snapNode&&!shift&&!alt)return {pos:[...snapNode.pos],targetId:snapNode.id};
  const axes=[0,1,2].filter(i=>i!==normal);
  let out=p.map(snap);out[normal]=elevation;
  if(start&&alt){
    out=[...start];const inputAxis=plane==='XY'?1:2;
    out[normal]=snap(start[normal]+p[inputAxis]-start[inputAxis]);
  }else if(start&&shift){
    const [a,b]=axes;
    if(Math.abs(p[a]-start[a])>=Math.abs(p[b]-start[b]))out[b]=start[b];else out[a]=start[a];
    out[normal]=start[normal];
  }
  return {pos:out,targetId:null};
}
export function parseTypedXYZ(text){
  const raw=text.trim().split(/[\s,;]+/);
  if(raw.length!==3||raw.some(v=>v===''||!Number.isFinite(Number(v))))return null;
  return raw.map(Number);
}
