/** Screen-space index for current projected geometry. Exact hit distances remain in caller. */
const CELL=64,MAX_CELLS=256;
const cached=new WeakMap();
const cell=x=>Math.floor(x/CELL);
const key=(x,y)=>x+','+y;
function insert(map,wide,item,minX,minY,maxX,maxY,index){
  const a=cell(minX),b=cell(minY),c=cell(maxX),d=cell(maxY);
  const entry={item,index};
  if(![a,b,c,d].every(Number.isFinite)||(c-a+1)*(d-b+1)>MAX_CELLS){wide.push(entry);return;}
  for(let x=a;x<=c;x++)for(let y=b;y<=d;y++){
    const k=key(x,y),items=map.get(k)??[];items.push(entry);map.set(k,items);
  }
}
function build(proj,doc){
  const segments=new Map(),nodes=new Map(),wideSegments=[],wideNodes=[];
  (proj.segProj??[]).forEach((s,i)=>{const ps=s.line??[s.a,s.b];insert(segments,wideSegments,s,Math.min(...ps.map(p=>p.x))-28,Math.min(...ps.map(p=>p.y))-28,Math.max(...ps.map(p=>p.x))+28,Math.max(...ps.map(p=>p.y))+28,i);});
  doc.nodes.forEach((n,i)=>{const p=proj.nodeProj?.get(n.id);if(p)insert(nodes,wideNodes,n,p.x-24,p.y-24,p.x+24,p.y+24,i);});
  return {docNodes:doc.nodes,segments,nodes,wideSegments,wideNodes};
}
export function isoScreenCandidates(proj,doc,x,y){
  let index=cached.get(proj);
  if(!index||index.docNodes!==doc.nodes){index=build(proj,doc);cached.set(proj,index);}
  const k=key(cell(x),cell(y));
  const get=(map,wide)=>[...(map.get(k)??[]),...wide].sort((a,b)=>a.index-b.index).map(x=>x.item);
  return {segments:get(index.segments,index.wideSegments),nodes:get(index.nodes,index.wideNodes)};
}
