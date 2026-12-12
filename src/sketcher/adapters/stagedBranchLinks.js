// Match only explicit branch/record references and exact shared coordinates.
// Never connect merely nearby routes; retain unresolved references for review.
const key=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)?[p.x,p.y,p.z].join('|'):null;
export function reconcileStagedLinks(nodes,segments,branches,records){
  const index=new Map(),coords=new Map(),connected=new Set(segments.flatMap(s=>[s.startNode,s.endNode])),parent=new Map(),links=[];
  const add=(ref,entry)=>{if(!ref)return;const a=index.get(ref)||[];a.push(entry);index.set(ref,a);};
  for(const b of branches)add(b.name,{branchId:b.id});
  for(const r of records)for(const ref of new Set([r.raw.attributes?.REF,r.raw.attributes?.NAME,r.name,r.sourceUid]))add(ref,{branchId:r.branchId,recordId:r.id});
  for(const [id,n] of Object.entries(nodes))if(connected.has(id))coords.set(n.meta.sourceBranchId+'|'+n.pos.join('|'),id);
  const byRecord=new Map(records.map(r=>[r.id,r])),bySegment=new Map(segments.map(s=>[s.id,s])),portsByBranch=new Map();
  for(const [id,n] of Object.entries(nodes)){if(!connected.has(id))continue;const b=n.meta.sourceBranchId;const ports=portsByBranch.get(b)||[];ports.push(id);portsByBranch.set(b,ports);}
  function referencedPorts(target){if(!target.recordId)return portsByBranch.get(target.branchId)||[];const ids=new Set();for(const id of byRecord.get(target.recordId)?.entityIds||[]){if(connected.has(id))ids.add(id);const seg=bySegment.get(id);if(seg){ids.add(seg.startNode);ids.add(seg.endNode);}}return [...ids];}
  const find=id=>{let p=id;while(parent.has(p))p=parent.get(p);return p;};
  for(const b of branches)for(const [rk,pk] of [['HREF','HPOS'],['TREF','TPOS']]){
    const ref=b.attributes?.[rk],p=key(b.attributes?.[pk]);if(!ref)continue;
    const row={branchId:b.id,field:rk,reference:ref,status:'unresolved',sourceCoordinatePresent:!!p};
    const candidates=(index.get(ref)||[]).filter(t=>t.branchId!==b.id);
    const unique=[...new Map(candidates.map(c=>[c.branchId+'|'+(c.recordId||''),c])).values()];
    // Prefer explicit branch name over incidental component aliases.
    const named=unique.filter(c=>!c.recordId),targets=named.length?named:unique;
    row.referenceCandidateCount=targets.length;
    row.evidenceClass=!p?'MISSING_SOURCE_COORDINATE':targets.length===0?'REFERENCE_NOT_FOUND':targets.length>1?'AMBIGUOUS_REFERENCE':'EXPLICIT_TARGET';
    if(targets.length===1&&p){
      const t=targets[0],a=coords.get(b.id+'|'+p),z=coords.get(t.branchId+'|'+p);
      const allowed=!t.recordId||byRecord.get(t.recordId)?.entityIds.some(id=>id===z||[bySegment.get(id)?.startNode,bySegment.get(id)?.endNode].includes(z));
      row.evidenceClass=!a?'SOURCE_PORT_NOT_FOUND':!z?'TARGET_COORDINATE_NOT_FOUND':!allowed?'REFERENCED_RECORD_PORT_MISMATCH':'EXACT_SHARED_PORT';
      if(a&&z&&allowed){const ra=find(a),rz=find(z);if(ra!==rz)parent.set(rz,ra);Object.assign(row,{status:'exact',sourceNode:a,targetNode:z,targetBranchId:t.branchId});}
      else {row.status='coordinate-or-port-mismatch';Object.assign(row,{targetBranchId:t.branchId,targetRecordId:t.recordId??null,sourcePortCoordinate:p.split('|').map(Number),sourceNode:a??null,targetNode:z??null,explicitTargetPortMatches:!!allowed});const source=row.sourcePortCoordinate;row.nearestReferencedPorts=referencedPorts(t).map(id=>({id,pos:nodes[id].pos,distanceMm:Math.hypot(...nodes[id].pos.map((v,i)=>v-source[i]))})).sort((a,b)=>a.distanceMm-b.distanceMm||a.id.localeCompare(b.id)).slice(0,3);}
    }else if(targets.length>1){row.status='ambiguous';row.candidateTargets=targets.map(({branchId,recordId})=>({branchId,recordId:recordId??null}));}
    links.push(row);
  }
  for(const [id,n] of Object.entries(nodes)){const root=find(id);if(root===id)continue;const target=nodes[root];
    target.meta={...target.meta,sourceBranchIds:[...new Set([...(target.meta.sourceBranchIds||[target.meta.sourceBranchId]),...(n.meta.sourceBranchIds||[n.meta.sourceBranchId])])],sourceSupportRecords:[...new Set([...(target.meta.sourceSupportRecords||[]),...(n.meta.sourceSupportRecords||[])])]};
    delete nodes[id];
  }
  for(const s of segments){s.startNode=find(s.startNode);s.endNode=find(s.endNode);}
  for(const r of records)r.entityIds=[...new Set(r.entityIds.map(id=>find(id)))];
  // Original endpoint IDs remain provenance; canonical IDs refer to the live graph.
  for(const link of links){if(link.sourceNode)link.canonicalSourceNode=find(link.sourceNode);if(link.targetNode)link.canonicalTargetNode=find(link.targetNode);if(link.nearestReferencedPorts)for(const port of link.nearestReferencedPorts)port.canonicalId=find(port.id);}
  return links;
}
