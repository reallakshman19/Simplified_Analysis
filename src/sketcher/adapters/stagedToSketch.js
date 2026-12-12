import {integrateSourceSupportTopology} from './sourceSupportTopology.js';
import {deriveSourceElbow,supportEvidence} from './sourcePhysicalEvidence.js';
// Managed-stage source adapter. Exact coordinates are joined only within a branch.
// Branch cross-links and component-specific physical geometry remain explicit diagnostics.
import {recoverSourceJunctions} from './sourceJunctionTopology.js';
import {reconcileStagedLinks} from './stagedBranchLinks.js';
const point=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)?[p.x,p.y,p.z]:null;
const numeric=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
export function stagedToSketch(data){
  if(data?.schema!=='inputxml-managed-stage/v1'||!Array.isArray(data.objects))throw Error('Expected inputxml-managed-stage/v1 with objects');
  const nodes={},segments=[],branches=[],diagnostics=[],records=[];
  for(const [bi,branch] of data.objects.entries()){
    if(!Array.isArray(branch.children))throw Error('Invalid branch children at '+bi);
    const branchId='B'+bi,byPoint=new Map();
    branches.push({id:branchId,name:branch.name,attributes:branch.attributes});
    const nodeAt=p=>{const key=p.join('|');if(byPoint.has(key))return byPoint.get(key);const id=branchId+'-N'+byPoint.size;byPoint.set(key,id);nodes[id]={pos:p,type:'free',meta:{sourceBranchId:branchId}};return id;};
    for(const [ci,c] of branch.children.entries()){
      const id=branchId+'-C'+ci,a=c.attributes||{},e=c.enrichedAttributes||{},p=point(a.APOS),q=point(a.LPOS),at=point(a.POS),bp=point(a.BPOS);
      const sourceUid=e.nodeId||e.sourceBranchPath||a.REF||c.name||id;
      const row={id,branchId,sourceUid,type:c.type,name:c.name,raw:c,entityIds:[]};records.push(row);
      const props={type:c.type,sourceComponentUid:sourceUid,sourceRecordId:id,sourceBranchId:branchId,
        bore:numeric(e.nominalBoreMm),od_mm:numeric(e.pipeOdMm),wall_mm:numeric(e.wallThicknessMm),
        schedule:e.schedule??null,material:e.material??null,ratingClass:numeric(e.pressureRating),sourceAttributes:e};
      if(c.type==='ELBO'){const arc=deriveSourceElbow(p,q,at,a.ANGL,props.od_mm);if(arc)props.sourceElbowArc=arc;}
      if(props.od_mm>0&&props.wall_mm>=props.od_mm/2)diagnostics.push({severity:'warn',code:'SOURCE_WALL_INCONSISTENT',recordId:id,message:id+' wall thickness inconsistent with OD; source preserved'});
      const add=(a,b,suffix='')=>{if(!a||!b||a.every((v,i)=>v===b[i]))return false;const sid=id+suffix;segments.push({id:sid,startNode:nodeAt(a),endNode:nodeAt(b),sourceComponentUid:sourceUid,properties:{...props}});row.entityIds.push(sid);return true;};
      if(c.type==='SUPPORT'){
        const pos=at||p||q;if(pos){const nid=nodeAt(pos),n=nodes[nid];n.meta={...n.meta,sourceSupportRecords:[...(n.meta.sourceSupportRecords||[]),id]};row.entityIds.push(nid);}
        diagnostics.push({severity:'warn',code:'SOURCE_SUPPORT_RESTRAINT_UNRESOLVED',recordId:id,message:id+' support location retained; restraint requires interpretation'});
      }else{
        add(p,q);if(bp&&at)add(at,bp,'-branch');
        if(!row.entityIds.length&&(at||p||q))row.entityIds.push(nodeAt(at||p||q));
      }
      if(!row.entityIds.length)diagnostics.push({severity:'warn',code:'SOURCE_RECORD_NO_GEOMETRY',recordId:id,message:id+' retained without usable coordinates'});
    }
  }
  const recordsById=new Map(records.map(r=>[r.id,r]));
  const links=reconcileStagedLinks(nodes,segments,branches,records);
  const junctions=recoverSourceJunctions(nodes,segments,branches,records,links);
  if(junctions.receipts.length)diagnostics.push({severity:'info',code:'SOURCE_JUNCTION_RECONSTRUCTION',message:junctions.receipts.length+' reciprocal source junctions reconstructed as centerline idealizations'});
  for(const j of junctions.receipts)if(j.declaredPortResidualMm!=null)diagnostics.push({severity:'warn',code:'SOURCE_BRANCH_TERMINAL_COORDINATE_MISMATCH',recordId:j.terminalRecordId,message:j.branchId+' declared endpoint differs from raw terminal component by '+j.declaredPortResidualMm.toFixed(3)+' mm; component coordinates retained',evidence:j});
  for(const l of links)if(l.status!=='exact')diagnostics.push({severity:'warn',code:'BRANCH_LINK_UNRESOLVED',message:l.branchId+' '+l.field+' '+l.status,link:l});
  for(const n of Object.values(nodes)){const ids=n.meta.sourceSupportRecords||[];if(!ids.length)continue;const types=[...new Set(ids.map(id=>recordsById.get(id)?.raw?.attributes?.SUPPORT_TYPE).filter(Boolean))];n.meta.sourceSupportTypes=types;n.meta.sourceSupportEvidence=ids.map(id=>supportEvidence(recordsById.get(id)));}
  diagnostics.push({severity:'warn',code:'BRANCH_LINKS_NOT_INFERRED',message:'Only explicit references with exact matching connected ports were joined; unresolved links are retained.'});
  const supportTopology=integrateSourceSupportTopology(nodes,junctions.segments,records);
  diagnostics.push({severity:'info',code:'SOURCE_SUPPORT_TOPOLOGY',message:supportTopology.counts.attachedInterior+' source support records attached at exact pipe interiors; '+supportTopology.counts.offPipe+' off-pipe and '+supportTopology.counts.ambiguous+' ambiguous records remain unattached; no restraint inferred.'});
  const supportRecords=records.filter(r=>r.type==='SUPPORT');
  const supportTypes={};for(const r of supportRecords){const type=r.raw.attributes?.SUPPORT_TYPE||'(unclassified)';supportTypes[type]=(supportTypes[type]||0)+1;}
  const linkStatuses={};for(const l of links)linkStatuses[l.status]=(linkStatuses[l.status]||0)+1;
  return {nodes,segments:supportTopology.segments,sourceModel:{schema:data.schema,branches,records,links,junctionReceipts:junctions.receipts,supportTopology:supportTopology.counts},diagnostics,summary:{reconstructedJunctions:junctions.receipts.length,supportTopology:supportTopology.counts,supportRecords:supportRecords.length,supportTypeCounts:supportTypes,supportRecordsWithGeometry:supportRecords.filter(r=>r.entityIds.length).length,linkStatuses,branches:branches.length,records:records.length,represented:records.filter(r=>r.entityIds.length).length,unrepresented:records.filter(r=>!r.entityIds.length).length,exactLinks:links.filter(l=>l.status==='exact').length,unresolvedLinks:links.filter(l=>l.status!=='exact').length}};
}
