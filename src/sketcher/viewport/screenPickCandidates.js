// Stable camera/graph projection cache. Narrow hover to screen buckets instead
// of dropping hover completely at the industrial-model size threshold.
const CELL = 32;
const caches = new WeakMap();
const key = (x,y) => `${x}:${y}`;
const cell = v => Math.floor(v/CELL);
function add(map,x,y,item){const k=key(x,y);let a=map.get(k);if(!a)map.set(k,a=[]);a.push(item);}
function build({camera,size,nodes,segments,project}) {
  const projected=new Map(),nodeBuckets=new Map(),segBuckets=new Map(),longSegments=[];
  for(const [id,node] of Object.entries(nodes)) {
    const point=project(node?.pos,camera,size);if(!point)continue;
    projected.set(id,point);add(nodeBuckets,cell(point.x),cell(point.y),id);
  }
  for(const seg of segments) {
    const a=projected.get(seg.startNode),b=projected.get(seg.endNode);if(!a||!b)continue;
    const x0=cell(Math.min(a.x,b.x)),x1=cell(Math.max(a.x,b.x)),y0=cell(Math.min(a.y,b.y)),y1=cell(Math.max(a.y,b.y));
    // Huge/offscreen members are still checked, without unbounded box expansion.
    if((x1-x0+1)*(y1-y0+1)>64){longSegments.push(seg);continue;}
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)add(segBuckets,x,y,seg);
  }
  return {projected,nodeBuckets,segBuckets,longSegments};
}
const signature=(camera,size)=>[size.width,size.height,...camera.projectionMatrix.elements,...camera.matrixWorldInverse.elements].join(',');
export function queryScreenPickCandidates({camera,size,nodes,segments,project,px,py,aperture}) {
  const sig=signature(camera,size);let cached=caches.get(camera);
  if(!cached||cached.sig!==sig||cached.nodes!==nodes||cached.segments!==segments) {
    cached={sig,nodes,segments,...build({camera,size,nodes,segments,project})};caches.set(camera,cached);
  }
  const nodeIds=new Set(),candidateSegments=new Set(cached.longSegments);
  for(let x=cell(px-aperture);x<=cell(px+aperture);x++)for(let y=cell(py-aperture);y<=cell(py+aperture);y++) {
    const k=key(x,y);
    for(const id of cached.nodeBuckets.get(k)??[])nodeIds.add(id);
    for(const seg of cached.segBuckets.get(k)??[])candidateSegments.add(seg);
  }
  return {nodeIds,segments:candidateSegments,projected:cached.projected};
}
