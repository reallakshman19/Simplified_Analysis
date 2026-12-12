// Source support locations are not restraint definitions. Integrate only a
// unique same-branch straight-pipe interior at the original exact coordinate.
// Tolerance covers IEEE754 arithmetic, never source/engineering snapping.
export function integrateSourceSupportTopology(nodes,segments,records){
  const connected=new Set(segments.flatMap(s=>[s.startNode,s.endNode])),byBranch=new Map(),splits=new Map(),used=new Set(segments.map(s=>s.id));
  const counts={existingPort:0,attachedInterior:0,ambiguous:0,offPipe:0,splitNodes:0};
  for(const s of segments){if(s.properties?.type!=='PIPE')continue;const branch=s.properties.sourceBranchId;const list=byBranch.get(branch)||[];list.push(s);byBranch.set(branch,list);}
  for(const [id,n] of Object.entries(nodes)){
    const count=n.meta?.sourceSupportRecords?.length||0;if(!count)continue;
    let attachment;
    if(connected.has(id)){counts.existingPort+=count;attachment={status:'EXISTING_GRAPH_PORT'};}
    else{
      const hits=[];let nearest=null;
      for(const s of byBranch.get(n.meta.sourceBranchId)||[]){
        const a=nodes[s.startNode].pos,b=nodes[s.endNode].pos,p=n.pos;
        const v=b.map((x,i)=>x-a[i]),w=p.map((x,i)=>x-a[i]),l2=v.reduce((sum,x)=>sum+x*x,0);
        if(!(l2>0))continue;
        const t=w.reduce((sum,x,i)=>sum+x*v[i],0)/l2;
        const clamped=Math.max(0,Math.min(1,t)),distance=Math.hypot(...w.map((x,i)=>x-clamped*v[i]));
        if(!nearest||distance<nearest.distanceMm)nearest={segmentId:s.id,distanceMm:distance,sourceFraction:clamped,position:a.map((x,i)=>x+clamped*v[i])};
        if(!(t>0&&t<1))continue;
        const residual=Math.hypot(...w.map((x,i)=>x-t*v[i]));
        const roundoff=64*Number.EPSILON*Math.max(1,...a.map(Math.abs),...b.map(Math.abs),...p.map(Math.abs));
        if(residual<=roundoff)hits.push({segment:s,t,residual});
      }
      if(hits.length===1){
        const h=hits[0],list=splits.get(h.segment.id)||[];list.push({id,t:h.t});splits.set(h.segment.id,list);
        counts.attachedInterior+=count;counts.splitNodes++;
        attachment={status:'EXACT_PIPE_INTERIOR',sourceSegmentId:h.segment.id,sourceFraction:h.t,residualMm:h.residual};
      }else{
        const ambiguous=hits.length>1;counts[ambiguous?'ambiguous':'offPipe']+=count;
        attachment={status:ambiguous?'AMBIGUOUS_PIPE_INTERIOR':'NO_EXACT_PIPE_INTERIOR',candidateIds:hits.map(h=>h.segment.id),nearestSameBranchPipe:nearest};
      }
    }
    n.meta={...n.meta,sourceSupportAttachment:attachment};
  }
  const replacements=new Map(),next=[];
  for(const s of segments){
    const list=splits.get(s.id);if(!list){next.push(s);continue;}
    const chain=[s.startNode,...list.sort((a,b)=>a.t-b.t||a.id.localeCompare(b.id)).map(x=>x.id),s.endNode],ids=[];
    for(let i=0;i<chain.length-1;i++){
      let id=s.id;if(i){id=s.id+'-support-'+i;while(used.has(id))id+='-split';used.add(id);}
      const startNode=chain[i],endNode=chain[i+1],a=nodes[startNode].pos,b=nodes[endNode].pos;
      next.push({...s,id,startNode,endNode,length:Math.hypot(...b.map((x,j)=>x-a[j])),properties:{...s.properties,sourceParentSegmentId:s.id,sourceSplitRole:'SUPPORT_LOCATION'}});ids.push(id);
    }
    replacements.set(s.id,ids);
  }
  for(const r of records)r.entityIds=r.entityIds.flatMap(id=>replacements.get(id)||[id]);
  return {segments:next,counts};
}
