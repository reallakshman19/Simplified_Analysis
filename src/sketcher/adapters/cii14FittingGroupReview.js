// Atomic explicit review of original adjacent 90-degree point elbows.
// Existing tangent nodes can be reused only when identical source coordinates;
// a fully consumed straight source leg is accounted for in the review receipt.
// Supports at native bend corners may be explicitly moved to the physical far
// tangent only when the original converter identifies that exact source station.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {deriveSourceElbow90} from './sourcePhysicalEvidence.js';
import {cii14FittingRows} from './cii14FittingReview.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {liveSupportCustody} from '../commands/liveSupportCustody.js';
import {validateSketchTopology} from '../topology/validateSketchTopology.js';
import {appendHistory} from '../commands/historyRetention.js';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),sub=(a,b)=>a.map((v,i)=>v-b[i]),mag=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0),close=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&mag(sub(a,b))<=1e-6;
const refuse=reason=>({ok:false,reason}),owner=m=>m.properties?.sourceRecordId??m.properties?.sourceComponentUid;
function permittedFarSupport(s,row,rawRecord){
 const n=s.nodes[row.nodeId],station=String(rawRecord.raw.rawAttributes?.['CII-TO-NODE']??'');
 return n?.type==='free'&&n.meta?.uxmlSupportRecords?.length&&!n.support&&!n.manualLock&&!n.meta?.manualLock&&!n.meta?.authoredSupport&&!Object.values(n.restraint??{}).some(Boolean)&&station&&n.meta.uxmlSupportRecords.every(r=>String(r.attributes?.['CII-NODE'])===station)&&s.sourceModel.cii14GeometryReview.sourceIssues?.some(x=>{const match=String(x.message??'').match(/bend(?:s)? (?:ends|end) at:\s*([0-9,\s]+)/i);return x.code==='CII_UXML_RESTRAINT_AT_BEND_CORNER'&&match?.[1].split(/[,\s]+/).includes(station);});
}
export function previewCii14FittingGroup(s,selected,{relocateFarSupports=false}={}){
 const src=s.sourceModel;if(s.interactionMode!=='edit'||!src?.cii14GeometryReview||!Array.isArray(selected)||!selected.length||new Set(selected).size!==selected.length)return refuse('Choose unique original elbow records in Edit mode.');
 let orig;try{orig=prepareSourceImport('uxml',src.rawText,{verticalAxis:src.appliedOrientation?.projectUpAxis??'Z',orientation:src.appliedOrientation??null});}catch{return refuse('Original source verification failed.');}
 if(!same(s.nodes,orig.nodes)||!same(s.segments,orig.segments))return refuse('Atomic group preview requires unchanged original geometry; Undo earlier geometry edits first.');
 const rows=cii14FittingRows(s).filter(r=>selected.includes(r.recordId));if(rows.length!==selected.length||rows.some(r=>r.receipt||!['ELBOW','BEND'].includes(r.type)))return refuse('Only original unreviewed elbow records may be grouped.');
 const idx=connectionIndex(s.segments),records=new Map(src.records.map(r=>[r.id,r])),sourceNodes=s.nodes,nextNodes={...sourceNodes},cuts=new Map(),plans=[],selectedCorners=new Set(rows.map(r=>r.nodeId)),moved=[];
 for(const row of rows){
  const rec=records.get(row.recordId),attrs=rec?.raw?.rawAttributes,station=String(attrs?.['CII-TO-NODE']??'');
  if(!rec||row.angle!==90||!row.nodeId||!row.corner||!row.ports[0]||!row.ports[1]||!(row.radiusMm>0)||!close(row.corner,sourceNodes[row.nodeId]?.pos))return refuse('Exact original 90-degree geometry required: '+row.recordId);
  const od=rec.raw.derived?.engineeringGeometry?.odMm,wall=rec.raw.derived?.engineeringGeometry?.wallThicknessMm,arc=deriveSourceElbow90(...row.ports.slice(0,2),row.corner,'90degree',od);
  if(!arc||!(wall>0&&od>2*wall)||Math.abs(arc.radius-row.radiusMm)>1e-6)return refuse('Source tangent/section conflict: '+row.recordId);
  if(row.protected&&(!relocateFarSupports||!permittedFarSupport(s,row,rec)))return refuse('Protected bend support requires explicit source-backed far tangent review: '+row.recordId);
  const legs=idx.byNode.get(row.nodeId)??[],sourceRows=legs.map(m=>records.get(owner(m)));
  if(legs.length!==2||legs.some(m=>m.properties?.type!=='PIPE'||m.manualLock||m.properties?.manualLock||m.properties.od_mm!==od||m.properties.wall_mm!==wall))return refuse('Two original matching pipe legs required: '+row.recordId);
  const before=sourceRows.findIndex(x=>String(x?.raw?.rawAttributes?.['CII-ELEMENT'])===String(attrs['CII-ELEMENT'])&&String(x?.raw?.rawAttributes?.['CII-TO-NODE'])===station);
  const after=sourceRows.findIndex(x=>String(x?.raw?.rawAttributes?.['CII-FROM-NODE'])===station&&String(x?.raw?.rawAttributes?.['CII-ELEMENT'])!==String(attrs['CII-ELEMENT']));
  if(before<0||after<0||before===after)return refuse('Ambiguous original before/after elbow carriers: '+row.recordId);
  const ids=[],match=[before,after];
  for(let i=0;i<2;i++){
   const m=legs[match[i]],far=m.startNode===row.nodeId?m.endNode:m.startNode,p=sourceNodes[far]?.pos,q=row.ports[i],v=sub(p,row.corner),d=sub(q,row.corner),L=mag(v);
   if(L<mag(d)-1e-6||dot(v,d)/(L*mag(d))<1-1e-10)return refuse('Tangent does not fit original carrier: '+row.recordId);
   const reuse=close(p,q);
   if(reuse&&selectedCorners.has(far))return refuse('Tangent at another selected corner requires separate physical fitting review.');
   const occupants=Object.entries(sourceNodes).filter(([nid,n])=>close(n.pos,q));
   if(occupants.some(([nid])=>nid!==far))return refuse('Another original station occupies tangent: '+row.recordId);
   let nid=reuse?far:row.nodeId+':review-EP'+(i+1);
   if(row.protected&&i===1){if(reuse)return refuse('Far tangent is already an existing station; protected support cannot merge.');nid=row.nodeId;nextNodes[nid]={...sourceNodes[nid],pos:q,meta:{...sourceNodes[nid].meta,ciiReviewedFarTangent:{recordId:row.recordId,originalCorner:row.corner}}};moved.push({nodeId:nid,station,originalCorner:row.corner,farTangent:q});}
   else if(!reuse){if(nextNodes[nid])return refuse('Proposed tangent ID occupied.');nextNodes[nid]={pos:q,type:'free',meta:{ciiFittingReviewOwner:row.recordId,sourceAnchorId:rec.ports.find(x=>x.role==='EP'+(i+1)).id}};}
   ids.push(nid);const x=cuts.get(m.id)??new Map();if(x.has(row.nodeId))return refuse('Duplicate source cutback.');x.set(row.nodeId,nid);cuts.set(m.id,x);
  }
  if(!row.protected)delete nextNodes[row.nodeId];
  plans.push({row,rec,arc:{...arc,sweep:Math.PI/2},ids,legs,od,wall});
 }
 const nextSegments=[],memberChanges=new Map();
 for(const m of s.segments){
  const c=cuts.get(m.id);if(!c){nextSegments.push(m);continue;}
  const a=c.get(m.startNode)??m.startNode,b=c.get(m.endNode)??m.endNode;
  const oldLengthMm=mag(sub(sourceNodes[m.startNode].pos,sourceNodes[m.endNode].pos)),newLengthMm=mag(sub(nextNodes[a].pos,nextNodes[b].pos));
  const consumed=a===b&&newLengthMm===0;
  if(!consumed&&newLengthMm<=1e-6)return refuse('Distinct tangent nodes would create a zero-length physical straight leg.');
  memberChanges.set(m.id,{id:m.id,oldLengthMm,newLengthMm,consumed});
  if(!consumed)nextSegments.push({...m,startNode:a,endNode:b,properties:{...m.properties,ciiFittingGroupReviewed:true}});
 }
 const receipts=[];
 for(const p of plans){const {row,rec,arc,ids,legs,od,wall}=p,edge=row.recordId+':review-arc';if(idx.byId.has(edge))return refuse('Proposed arc ID occupied.');
  nextSegments.push({id:edge,startNode:ids[0],endNode:ids[1],properties:{type:'ELBOW',sourceComponentUid:row.recordId,sourceRecordId:row.recordId,sourceElbowArc:arc,od_mm:od,wall_mm:wall,material:rec.raw.rawAttributes.MATERIAL??legs[0].properties.material,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED',sourceProjectionBasis:'EXPLICIT_CII14_GROUP_REVIEW'}});
  const members=legs.map(m=>memberChanges.get(m.id));receipts.push({recordId:row.recordId,originalCornerNode:row.nodeId,corner:row.corner,tangentPorts:row.ports.slice(0,2),radiusMm:row.radiusMm,arcLengthMm:row.radiusMm*Math.PI/2,memberIds:[...members.filter(m=>!m.consumed).map(m=>m.id),edge],members,relocatedSupport:moved.find(m=>m.nodeId===row.nodeId)??null,analysisRelease:'BLOCKED'});
 }
 const old=validateSketchTopology(s.nodes,s.segments),next=validateSketchTopology(nextNodes,nextSegments);if(!next.ok||old.summary.groupCount!==next.summary.groupCount)return refuse('Candidate topology invalid or component count changed.');
 const custody=x=>liveSupportCustody(x.nodes,x.segments,src).map(r=>({recordId:r.recordId,status:r.status,owners:r.owners.map(x=>x.id).sort()}));
 if(!same(custody(s),custody({nodes:nextNodes,segments:nextSegments})))return refuse('Original support identities or custody changed.');
 return {ok:true,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch,nodes:nextNodes,segments:nextSegments,receipts,moved,changes:[...memberChanges.values()],analysisRelease:'BLOCKED'};
}
export function commitCii14FittingGroup(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit')return null;
 const q=previewCii14FittingGroup(s,p.receipts.map(r=>r.recordId),{relocateFarSupports:p.moved.length>0});if(!q.ok||!same(q.receipts,p.receipts))return null;const src=s.sourceModel;
 return {nodes:q.nodes,segments:q.segments,sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,fittingReviews:[...(src.cii14GeometryReview.fittingReviews??[]),...q.receipts]}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},repairPreview:null,transformPreview:null};
}
