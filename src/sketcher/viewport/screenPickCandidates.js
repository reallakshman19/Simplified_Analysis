// Camera/graph projection cache. Graph identity and camera identity are
// independent: moving the camera must not recreate endpoint lookup arrays.
const CELL = 32;
const cameras = new WeakMap();
const graphs = new WeakMap();
const cell = v => Math.floor(v/CELL);
function graphIndex(nodes,segments){
  let bySegments=graphs.get(nodes);
  if(!bySegments){bySegments=new WeakMap();graphs.set(nodes,bySegments);}
  let g=bySegments.get(segments);
  if(g)return g;
  const ids=Object.keys(nodes),index=new Map();
  ids.forEach((id,i)=>index.set(id,i));
  const starts=new Int32Array(segments.length),ends=new Int32Array(segments.length);
  for(let i=0;i<segments.length;i++){
    starts[i]=index.get(segments[i].startNode)??-1;
    ends[i]=index.get(segments[i].endNode)??-1;
  }
  g={ids,index,starts,ends};bySegments.set(segments,g);return g;
}
function add(map,k,item){let a=map.get(k);if(!a)map.set(k,a=[]);a.push(item);}
function build({camera,size,nodes,segments,project,aperture,graph}) {
  const {ids,index,starts,ends}=graph;
  const count=ids.length,values=new Float64Array(count*4),valid=new Uint8Array(count);
  const nodeBuckets=new Map(),segBuckets=new Map(),longSegments=[];
  // A pointer inside the actual canvas cannot hit a screen-space object whose
  // bounding box stays beyond the expanded viewport. Retain projected endpoints
  // for segments crossing the view from outside.
  const minX=cell(-aperture),maxX=cell(size.width+aperture);
  const minY=cell(-aperture),maxY=cell(size.height+aperture);
  const columns=maxX-minX+1,key=(x,y)=>(y-minY)*columns+x-minX;
  const scratch={};
  for(let i=0;i<count;i++){
    const point=project(nodes[ids[i]]?.pos,camera,size,scratch);if(!point)continue;
    const k=i*4;values[k]=point.x;values[k+1]=point.y;values[k+2]=point.z;values[k+3]=point.w;valid[i]=1;
    const x=cell(point.x),y=cell(point.y);
    if(x>=minX&&x<=maxX&&y>=minY&&y<=maxY)add(nodeBuckets,key(x,y),i);
  }
  for(let i=0;i<segments.length;i++){
    const ai=starts[i],bi=ends[i];if(ai<0||bi<0||!valid[ai]||!valid[bi])continue;
    const a=ai*4,b=bi*4;
    const x0=Math.max(minX,cell(Math.min(values[a],values[b]))),x1=Math.min(maxX,cell(Math.max(values[a],values[b])));
    const y0=Math.max(minY,cell(Math.min(values[a+1],values[b+1]))),y1=Math.min(maxY,cell(Math.max(values[a+1],values[b+1])));
    if(x1<x0||y1<y0)continue;
    // Long crossing members remain candidates without unbounded box expansion.
    if((x1-x0+1)*(y1-y0+1)>64){longSegments.push(i);continue;}
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)add(segBuckets,key(x,y),i);
  }
  // Keep the lookup interface but allocate point records only for actual hits.
  const projected={get(id){const i=index.get(id);if(i===undefined||!valid[i])return undefined;const k=i*4;return {x:values[k],y:values[k+1],z:values[k+2],w:values[k+3]};}};
  return {projected,nodeBuckets,segBuckets,longSegments,minX,maxX,minY,maxY,key,graph};
}
const signature=(camera,size,aperture)=>[size.width,size.height,aperture,...camera.projectionMatrix.elements,...camera.matrixWorldInverse.elements].join(',');
export function queryScreenPickCandidates({camera,size,nodes,segments,project,px,py,aperture}) {
  const sig=signature(camera,size,aperture);let cached=cameras.get(camera);
  if(!cached||cached.sig!==sig||cached.nodes!==nodes||cached.segments!==segments) {
    const graph=graphIndex(nodes,segments);
    cached={sig,nodes,segments,...build({camera,size,nodes,segments,project,aperture,graph})};cameras.set(camera,cached);
  }
  // The public pure picker also accepts coordinates outside the canvas; use
  // exhaustive candidate order for those diagnostic callers, never cull them.
  if(px<0||py<0||px>size.width||py>size.height)return {nodeIds:cached.graph.ids,segments,projected:cached.projected};
  const nodeIds=new Set(),candidateSegments=new Set(cached.longSegments);
  for(let x=Math.max(cached.minX,cell(px-aperture));x<=Math.min(cached.maxX,cell(px+aperture));x++)
    for(let y=Math.max(cached.minY,cell(py-aperture));y<=Math.min(cached.maxY,cell(py+aperture));y++) {
      const k=cached.key(x,y);
      for(const i of cached.nodeBuckets.get(k)??[])nodeIds.add(i);
      for(const i of cached.segBuckets.get(k)??[])candidateSegments.add(i);
    }
  // Source traversal order, including depth ties/adjacent buckets, matches
  // the exhaustive picker instead of depending on grid iteration order.
  return {nodeIds:[...nodeIds].sort((a,b)=>a-b).map(i=>cached.graph.ids[i]),
    segments:[...candidateSegments].sort((a,b)=>a-b).map(i=>segments[i]),projected:cached.projected};
}
