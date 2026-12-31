/** Reconcile a deliberate split of a single, straight, unsplit source pipe without rewriting its neighbours. */
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const xyz=n=>[n.x,n.y,n.z];
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const pt=a=>Array.isArray(a.point)?a.point:[a.point.x,a.point.y,a.point.z];
const close=(a,b)=>Math.hypot(...sub(a,b))<=0.01;
const coord=(a,p)=>Array.isArray(a.point)?p:{x:p[0],y:p[1],z:p[2]};
const segFields=s=>{const {id,startNodeId,endNodeId,...data}=s;return data;};
const find=(items,id)=>items.find(x=>x.id===id);

export function findIsoSourcePipeSplits(source,doc) {
  if(source.scale!==1) return [];
  const oldIds=new Set(source.segments.map(s=>s.id)), oldNodes=new Set(source.nodes.map(n=>n.id));
  const nodes=new Map(doc.nodes.map(n=>[n.id,n])), byParent=new Map();
  for(const s of doc.segments){
    const k=s.meta?.sourceComponentId;if(k)byParent.set(k,[...(byParent.get(k)??[]),s]);
  }
  const counts=new Map();
  for(const s of source.segments){const k=s.meta?.sourceComponentId;counts.set(k,(counts.get(k)??0)+1);}
  const found=[];
  for(const old of source.segments){
    const parent=old.meta?.sourceComponentId, parts=byParent.get(parent)??[];
    if(counts.get(parent)!==1||old.type!=='PIPE'||parts.length!==2)continue;
    const a=parts.find(s=>s.id===old.id&&s.startNodeId===old.startNodeId);
    const b=a&&parts.find(s=>!oldIds.has(s.id)&&s.startNodeId===a.endNodeId&&s.endNodeId===old.endNodeId);
    const mid=b&&nodes.get(b.startNodeId);
    if(!mid||oldNodes.has(mid.id)||Object.keys(mid.meta??{}).length||mid.restraint&&mid.restraint!=='FREE')continue;
    if(doc.segments.filter(s=>s.startNodeId===mid.id||s.endNodeId===mid.id).length!==2)continue;
    if(!eq(segFields(old),segFields(a))||!eq(segFields(old),segFields(b)))continue;
    const start=nodes.get(old.startNodeId),end=nodes.get(old.endNodeId);
    if(!start||!end)continue;
    const p=xyz(start),q=xyz(end),v=sub(q,p),len=Math.hypot(...v),station=dot(sub(xyz(mid),p),v)/len;
    if(!(station>0.01&&station<len-0.01)||!close(xyz(mid),p.map((x,i)=>x+v[i]*station/len)))continue;
    found.push({old,first:a,second:b,mid,station,len});
  }
  return found;
}

export function collapseIsoSourcePipeSplits(doc,splits){
  const first=new Map(splits.map(x=>[x.first.id,x.old])), tail=new Set(splits.map(x=>x.second.id)), mids=new Set(splits.map(x=>x.mid.id));
  return {...doc,nodes:doc.nodes.filter(n=>!mids.has(n.id)),segments:doc.segments.filter(s=>!tail.has(s.id)).map(s=>first.get(s.id)??s)};
}

export function applyIsoSourcePipeSplits(input,splits) {
  const graph=structuredClone(input);
  // Unknown per-parent section references cannot be safely rewritten.
  if(['mappings','pipelines','topologyHints','rayEvidence','lossContract'].some(k=>graph[k]?.length)) return null;
  for(const {old,mid,station,len} of splits){
    const comp=find(graph.components,old.meta.sourceComponentId),s=find(graph.segments,old.meta.sourceSegmentId);
    if(!comp||!s||comp.type!=='PIPE'||s.type!=='PIPE_AXIS'||comp.anchorIds?.length!==2||comp.portIds?.length!==2||comp.segmentIds?.length!==1)return null;
    const a=find(graph.anchors,s.startAnchorId),b=find(graph.anchors,s.endAnchorId);
    if(!a||!b||Math.abs(Math.hypot(...sub(pt(b),pt(a)))-len)>0.01)return null;
    const p1=graph.ports.find(p=>p.componentId===comp.id&&p.anchorId===a.id),p2=graph.ports.find(p=>p.componentId===comp.id&&p.anchorId===b.id);
    if(!p1||!p2)return null;
    if(Object.keys(comp.rawAttributes??{}).some(k=>/length|station/i.test(k)))return null;
    if((comp.derived?.engineeringTopologyLinks??[]).some(l=>!Array.isArray(l.anchorIds)||l.anchorIds.includes(a.id)&&l.anchorIds.includes(b.id)))return null;
    const childId=comp.id+':ISO-SPLIT:'+Math.round(station*1000);
    const innerA=childId+':joint-in',innerB=childId+':joint-out',innerP1=childId+':port-in',innerP2=childId+':port-out',childSeg=childId+':SEG';
    if(graph.components.some(c=>c.id===childId)||graph.anchors.some(x=>[innerA,innerB].includes(x.id))||graph.ports.some(x=>[innerP1,innerP2].includes(x.id))||graph.segments.some(x=>x.id===childSeg))return null;
    const clone=structuredClone(comp),originalEnd=b.id,originalPort=p2.id;
    const links=comp.derived?.engineeringTopologyLinks??[];
    const joint={anchorIds:[innerA,innerB],metadata:{kind:'iso-physical-split',parentComponentId:comp.id,stationMm:station}};
    if(comp.derived)comp.derived.engineeringTopologyLinks=[...links.filter(l=>!l.anchorIds.includes(originalEnd)),joint];
    if(clone.derived)clone.derived.engineeringTopologyLinks=links.filter(l=>l.anchorIds.includes(originalEnd));
    const p=xyz(mid);
    graph.anchors.push({...structuredClone(b),id:innerA,point:coord(b,p),sourceField:'ISO_SPLIT',confidence:'DERIVED_GEOMETRY'}, {...structuredClone(a),id:innerB,componentId:childId,point:coord(a,p),sourceField:'ISO_SPLIT',confidence:'DERIVED_GEOMETRY'});
    graph.ports.push({...structuredClone(p2),id:innerP1,anchorId:innerA,connectsTo:innerP2,connectionConfidence:'EXPLICIT_ENGINEERING'}, {...structuredClone(p1),id:innerP2,componentId:childId,anchorId:innerB,connectsTo:innerP1,connectionConfidence:'EXPLICIT_ENGINEERING'});
    b.componentId=childId;p2.componentId=childId;
    comp.anchorIds=[a.id,innerA];comp.portIds=[p1.id,innerP1];
    const nextSeg={...structuredClone(s),id:childSeg,componentId:childId,startAnchorId:innerB,endAnchorId:originalEnd,length:len-station,lengthUnit:'MM'};
    s.endAnchorId=innerA;s.length=station;s.lengthUnit='MM';
    Object.assign(clone,{id:childId,name:childId,anchorIds:[innerB,originalEnd],portIds:[innerP2,originalPort],segmentIds:[childSeg]});
    for(const target of [clone.rawAttributes,clone.derived?.engineeringAttributes]){
      if(!target)continue;
      target['ISO-SPLIT-PARENT']=comp.id;target['ISO-SPLIT-STATION-MM']=station;
      if(Object.hasOwn(target,'SEGMENT_ID'))target.SEGMENT_ID=childId;
      if(Object.hasOwn(target,'segmentId'))target.segmentId=childId;
    }
    graph.components.push(clone);graph.segments.push(nextSeg);
    for(const sup of graph.supports)for(const h of sup.hostCandidates??[]){
      if(h.componentId!==comp.id||h.segmentId!==s.id)continue;
      if(!Number.isFinite(h.stationMm)||h.stationMm<0||h.stationMm>len+0.01)return null;
      if(h.stationMm>station){h.componentId=childId;h.segmentId=childSeg;h.stationMm-=station;}
    }
  }
  return graph;
}
