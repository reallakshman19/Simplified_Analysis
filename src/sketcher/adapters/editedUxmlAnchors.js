// LFEA's anchor-only UXML profile stores the physical points in Anchors.
// Limit coordinate edits to straight-run stations with explicit endpoint owners.
const delta=(a,b)=>a.map((x,i)=>x-b[i]);
const norm=a=>Math.hypot(...a);
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
const xyz=a=>[a.point?.x,a.point?.y,a.point?.z];
const EXACT=1e-6;
export function editedUxmlAnchors(graph,before,after,moved){
  const updates=new Map();
  if(!moved.size)return updates;
  if(String(graph.units?.coordinates).toUpperCase()!=='MM'||
      ['ports','segments','supports','topologyHints','rayEvidence'].some(key=>graph[key]?.length)){
    throw Error('Position export is supported only for millimetre UXML with geometry stored in explicit anchors. Use Sketcher Save for this source profile.');
  }
  const point=a=>xyz(a).every(Number.isFinite);
  const components=new Map(graph.components.map(c=>[c.id,c]));
  if(components.size!==graph.components.length||new Set(graph.anchors.map(a=>a.id)).size!==graph.anchors.length||
    graph.anchors.some(a=>!a.id||!point(a)))throw Error('Source anchor identity or position is ambiguous.');
  for(const id of moved){
    const old=before.nodes[id].pos, next=after[id].pos;
    const refuse=reason=>{throw Error('Node '+id+' position cannot be exported: '+reason+' Use Sketcher Save to keep the edit.');};
    if(!Array.isArray(next)||next.length!==3||!next.every(Number.isFinite))refuse('invalid coordinates.');
    const spans=before.segments.filter(s=>s.startNode===id||s.endNode===id);
    if(spans.length<1||spans.length>2)refuse('only a straight pipe end or a two-pipe straight station is supported.');
    const owningAnchors=new Set(), axes=[];
    for(const s of spans){
      const uid=s.properties.sourceComponentUid, owner=components.get(uid);
      const neighbor=s.startNode===id?s.endNode:s.startNode;
      if(moved.has(neighbor))refuse('both ends of one pipe moved.');
      if(owner?.type!=='PIPE'||s.properties.type!=='PIPE'||before.segments.filter(x=>x.properties.sourceComponentUid===uid).length!==1)
        refuse('the span is not one complete source PIPE.');
      if(Object.keys(owner.derived??{}).some(key=>key!=='engineeringGeometry')||
        Object.keys(owner.derived?.engineeringGeometry??{}).some(key=>!['odMm','wallThicknessMm'].includes(key))||
        Object.keys(owner.rawAttributes??{}).some(key=>/LENGTH|MASS|WEIGHT|CENTRE|CENTER|COORD|VOLUME/i.test(key)))
        refuse('the pipe carries additional geometry or length-dependent data.');
      const ports=graph.anchors.filter(a=>a.componentId===uid);
      if(ports.length!==2||!['EP1','EP2'].every(role=>ports.some(a=>a.role===role&&owner.anchorIds?.includes(a.id))))
        refuse('the source pipe does not have two explicit endpoints.');
      const opposite=before.nodes[neighbor].pos;
      const anchor=ports.find(a=>norm(delta(xyz(a),old))<=EXACT);
      if(!anchor||!ports.some(a=>a!==anchor&&norm(delta(xyz(a),opposite))<=EXACT))
        refuse('source endpoints did not match this span exactly.');
      owningAnchors.add(anchor.id);
      const vector=delta(opposite,old), length=norm(vector), axis=vector.map(x=>x/length);
      const newVector=delta(opposite,next), projected=dot(newVector,axis);
      if(projected<=1||norm(newVector.map((x,i)=>x-projected*axis[i]))>EXACT)
        refuse('the move must stay on the original pipe axis without reversing or collapsing the span.');
      axes.push(axis);
    }
    if(axes.length===2&&norm(axes[0].map((x,i)=>x+axes[1][i]))>1e-9)
      refuse('the two source pipes are not opposite legs of a straight line.');
    const supports=new Set();
    for(const a of graph.anchors){
      const distance=norm(delta(xyz(a),old));
      if(distance>1)continue;
      if(owningAnchors.has(a.id))continue;
      const c=components.get(a.componentId);
      if(distance>EXACT||c?.type!=='SUPPORT'||a.role!=='SUPPORT_POINT'||c.anchorIds?.length!==1||c.anchorIds[0]!==a.id)
        refuse('a nearby anchor belongs to another component or is not exactly coincident.');
      supports.add(c.id);
      owningAnchors.add(a.id);
    }
    const expected=before.nodes[id].meta.uxmlSupportRecords??[];
    if(expected.length!==supports.size||expected.some(r=>!supports.has(r.componentId)))
      refuse('source support ownership did not reconcile.');
    for(const a of graph.anchors){
      if(owningAnchors.has(a.id)){
        updates.set(a.id,{...a,point:{...a.point,x:next[0],y:next[1],z:next[2]}});
      }else if(norm(delta(xyz(a),next))<=1)refuse('the new position would overlap another source anchor.');
    }
  }
  return updates;
}
