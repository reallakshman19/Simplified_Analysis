import { isoBulkTopologyItems } from './isoBulkTopology.js';
import { isoCornerStatus } from './isoCornerReview.js';
import { isoLineNo } from './isoDesignations.js';
import { buildIsoAdjacency, classifyTeeMainBranch } from './isoTopology.js';
import { isoNodeFittingContext } from './isoNodeFittingPlan.js';
import { describeIsoOutletAttachment } from './isoOutletFitting.js';
import { describeIsoBranchReview,readIsoBranchReviews } from './isoBranchReview.js';

const fmt = value => Number.isFinite(value)?Number(value.toFixed(3)):null;
const size = piece => piece?.diameter>0 ? [fmt(piece.diameter),piece.thickness>0?fmt(piece.thickness):null]
  .map(value=>value??'—').join(' × ') : '';
const family = type => /TEE/.test(type)?'TEE':/OLET|OUTLET/.test(type)?'OLET':type;
const fittingTypes = new Set(['ELBOW','BEND','TEE','OLET','REDUCER','FLANGE','VALVE','GASKET','CAP','RIGID']);

export function isoFittingRows(doc) {
  const audit=isoBulkTopologyItems(doc), nodes=new Map(doc.nodes.map(node=>[node.id,node]));
  const parts=new Map(doc.segments.map(seg=>[seg.id,seg])), adjacency=buildIsoAdjacency(doc.segments);
  const rows=[], claimedPieces=new Set(), claimedNodes=new Set();
  const sourceParts=new Map((doc.sourceMap?.graph.components??[]).map(c=>[c.id,c]));
  const branchReviews=readIsoBranchReviews(doc.branchReviews);
  const add=(row,pieces=[])=>{
    const lines=[...new Set(pieces.map(isoLineNo).filter(Boolean))];
    const reviewed=describeIsoBranchReview(row,pieces,nodes,sourceParts.get(row.sourceId),branchReviews);
    rows.push({...reviewed,lines,line:lines.join(' / '),pieceIds:row.pieceIds??pieces.map(piece=>piece.id),
      location:row.node?.id??row.seg?.id??'Unbound',run:row.run??size(pieces[0])});
  };
  for (const row of audit.sourceRows) {
    const node=nodes.get(row.nodeId), pieces=adjacency.get(row.nodeId)??[];
    claimedNodes.add(row.nodeId);
    add({id:row.id,node,sourceId:row.id,type:'ELBOW',basis:'Source tangent ports',detail:row.message,
      status:row.kept?'Kept as drawn':'Needs review',action:row.kept?'reopen':'source',reviewable:row.reviewable,
      ...(row.kept?{detail:['Local fitting stress unassessed',row.kept.note,row.message].filter(Boolean).join(' · ')}:{})},pieces);
  }
  for (const row of [...audit.corners,...audit.keptCorners]) {
    const node=nodes.get(row.nodeId), pieces=adjacency.get(row.nodeId)??[];
    if (claimedNodes.has(row.nodeId)) continue;
    const review=isoCornerStatus(node,pieces,nodes);
    const detail=review==='kept'?[row.note,'Local fitting stress unassessed'].filter(Boolean).join(' · '):row.message;
    add({id:row.nodeId,node,type:'ELBOW',angle:row.angle,basis:row.angle+'° pipe corner',detail,pieceIds:[],
      status:review==='kept'?'Kept as drawn':review==='changed'?'Changed since review':'Needs review',
      action:review==='kept'?'reopen':'corner'},pieces);
  }
  for (const node of doc.nodes) {
    const incident=adjacency.get(node.id)??[], kind=node.meta?.fittingKind;
    if (claimedNodes.has(node.id) || kind==='TEE_PORT' || kind==='ELBOW_PORT') continue;
    const fitting=node.meta?.branchFitting, tee=fitting?.kind?.includes('TEE') || /TEE/.test(kind??'');
    const outlet=family(kind??'')==='OLET' || /OLET/.test(fitting?.kind??'');
    const pending=incident.length===3 && incident.every(seg=>seg.type==='PIPE');
    const branchAxes=!doc.sourceMap && incident.length===2?isoNodeFittingContext(doc,node).branchAxes:[];
    if (!tee && !outlet && !pending && !branchAxes.length) continue;
    const ports=classifyTeeMainBranch({nodes:doc.nodes,segments:incident},node.id);
    const sourceId=fitting?.sourceComponentId??node.meta?.teeComponentId??node.meta?.outletSourceComponentId;
    const members=tee?incident.filter(seg=>seg.type==='TEE'):outlet?incident.filter(seg=>seg.type==='OLET'):[];
    members.forEach(seg=>claimedPieces.add(seg.id));
    const branch=ports.branch??parts.get(fitting?.branchSegmentId);
    const ownedTee=tee && members.length===3 && ports.ok && incident.every(seg=>seg.meta?.massOwnerId===members[0].meta?.massOwnerId)
      && Boolean(members[0].meta?.massOwnerId) && branch?.meta?.teeSectionVerified===true;
    const ownedOutlet=outlet && Boolean(describeIsoOutletAttachment(doc,node));
    const subtype=fitting?.subtype??members[0]?.meta?.subtype??fitting?.kind??'';
    const owns=ownedTee||ownedOutlet, type=outlet?'OLET':tee?'TEE':'BRANCH';
    const canFit=!doc.sourceMap && !owns && (pending && ports.ok || branchAxes.length>0);
    const status=owns?(sourceId?'Imported':'Fitted'):branchAxes.length?'Branch location':ports.ok?'Needs review':'Ambiguous ports';
    const basis=(ownedOutlet?'Host '+fitting.hostSegmentId+' @ '+fmt(fitting.hostStationMm)+' mm':ownedTee?'Explicit run-in, run-out and branch':'Junction geometry')+
      (node.meta?.sourceBranchCatalog?' · PipeSpec '+node.meta.sourceBranchCatalog.rowId:'');
    const details=ownedOutlet?`${fitting.connection} · ${fitting.schedule||fitting.rating} · body ${fitting.heightMm} mm ·
      branch ${branch.id} · axis ${fitting.axis.map(fmt).join(', ')}`:
      ownedTee?members.map(s=>s.meta.teePortRole+' '+s.id+' · C2E '+fmt(s.meta.c2eMm)+' mm').join(' / '):null;
    const detail=details??(ports.ok?[...ports.main.map(s=>s.id),branch?.id].filter(Boolean).join(' / '):
      branchAxes.length?'Choose a tee, branch direction and reach.':ports.error);
    add({id:sourceId??node.id,node,sourceId,type,subtype,status,basis,detail,
      branch:size(branch),branchAxes,hostIds:ports.ok?ports.main.map(s=>s.id):[],
      pieceIds:members.map(seg=>seg.id),action:canFit?'branch':owns && sourceId?'bindBranch':null},
      ports.ok?[...ports.main,ports.branch]:incident);
  }
  const grouped=new Map();
  for (const seg of doc.segments) {
    const type=family(seg.type), sourceId=seg.meta?.sourceComponentId;
    if (!fittingTypes.has(type) || claimedPieces.has(seg.id)) continue;
    const id=sourceId??seg.id, group=grouped.get(id)??[];
    group.push(seg);
    grouped.set(id,group);
  }
  for (const [id,pieces] of grouped) {
    const seg=pieces[0], type=family(seg.type), m=seg.meta??{};
    add({id,seg,sourceId:m.sourceComponentId,type,subtype:m.subtype??m.component?.subtype,
      basis:m.arc?'R '+fmt(m.bendRadiusMm)+' mm':m.catalogRowId?'PipeSpec':'Installed geometry',
      status:['OLET','TEE'].includes(type)?'Needs review':m.sourceComponentId?'Imported':'Fitted'},pieces);
  }
  const represented=new Set(rows.map(row=>row.sourceId));
  for (const component of doc.sourceMap?.graph.components??[]) {
    const type=family(String(component.type??component.normalizedType??'').toUpperCase());
    const branch=(component.branchBore??component.derived?.branchBore)>0;
    if (represented.has(component.id) || !branch && !['TEE','OLET'].includes(type)) continue;
    const node=(component.anchorIds??[]).map(id=>nodes.get(doc.sourceMap.anchors[id])).find(Boolean);
    add({id:component.id,node,sourceId:component.id,type,subtype:component.normalized?.subtype??component.type,
      basis:'Source record retained',status:'Needs review',detail:'Verify source ports or host before editing.',pieceIds:[]});
  }
  return rows;
}

export const isIsoFittingSelected = (row,selection) => Boolean(selection &&
  (row.id===selection || row.node?.id===selection || row.seg?.id===selection || row.pieceIds?.includes(selection)));
