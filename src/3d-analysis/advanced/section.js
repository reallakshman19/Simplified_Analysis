import { finitePoint } from '../view/vectorMath.js';
export function boundsOf(nodes) {
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for (const n of Object.values(nodes)) if (finitePoint(n?.pos)) n.pos.forEach((v,i)=>{min[i]=Math.min(min[i],v);max[i]=Math.max(max[i],v);});
  return min.every(Number.isFinite)?{min,max}:null;
}
export const validBounds = b => finitePoint(b?.min)&&finitePoint(b?.max)&&b.min.every((v,i)=>v<=b.max[i]);
export function planeSpecs(b) {
  if(!validBounds(b)) return [];
  return [0,1,2].flatMap(i=>{const a=[0,0,0],z=[0,0,0];a[i]=1;z[i]=-1;return [{normal:a,constant:-b.min[i]},{normal:z,constant:b.max[i]}];});
}
export const insideSection = (p,b) => !validBounds(b)||(finitePoint(p)&&p.every((v,i)=>v>=b.min[i]&&v<=b.max[i]));
export function visibility(nodes,segments,hidden,isolated) {
  const shown=segments.filter(s=>!hidden.has(s.id)&&(!isolated||isolated.has(s.id)));
  const connected=new Set(shown.flatMap(s=>[s.startNode,s.endNode]));
  const allConnected=new Set(segments.flatMap(s=>[s.startNode,s.endNode]));
  const visibleNodes=Object.fromEntries(Object.entries(nodes).filter(([id])=>connected.has(id)||(!isolated&&!allConnected.has(id))));
  return {segments:shown,nodes:visibleNodes,ids:new Set(shown.map(s=>s.id))};
}
export function segmentSelection(state) {
  const ids=new Set(state.selectedSegmentIds);
  if(state.selectedNodeId) for(const s of state.segments) if(s.startNode===state.selectedNodeId||s.endNode===state.selectedNodeId)ids.add(s.id);
  return ids;
}

// A clipped ray intersection must not consume selection, hover or context events.
// Missing/invalid hit points are accepted only when clipping is disabled.
export const visibleSectionPoint=(point,bounds)=>!validBounds(bounds)||(finitePoint(point)&&insideSection(point,bounds));
