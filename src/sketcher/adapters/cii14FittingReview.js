import {mapPoint} from '../../core/geometry/projectFrame.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {deriveSourceElbow90} from './sourcePhysicalEvidence.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {liveSupportCustody} from '../commands/liveSupportCustody.js';
import {validateSketchTopology} from '../topology/validateSketchTopology.js';
import {appendHistory} from '../commands/historyRetention.js';
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const point=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)?[p.x,p.y,p.z]:null;
const sub=(a,b)=>a.map((x,i)=>x-b[i]),mag=a=>Math.hypot(...a),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const close=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&mag(sub(a,b))<=1e-6;
const family=r=>['ELBOW','BEND','TEE','REDUCER','OLET','RIGID'].includes(r.type)||r.type==='UNKNOWN'&&r.raw?.rawAttributes?.['CII-ELEMENT-TYPE']==='RIGID';
const owner=m=>m.properties?.sourceRecordId??m.properties?.sourceComponentUid;
const port=(r,role,orientation)=>{const found=r.ports?.filter(p=>p.role===role)??[];const p=found.length===1?point(found[0].point):null;return p&&orientation?mapPoint(p,orientation):p;};
const section=r=>{const x=r.raw?.derived?.engineeringGeometry;return [x?.odMm,x?.wallThicknessMm];};
const protectedCorner=n=>n?.type!=='free'||n?.support||n?.supportType&&n.supportType!=='free'||Object.values(n?.restraint??{}).some(Boolean)||n?.meta?.uxmlSupportRecords?.length||n?.meta?.authoredSupport||n?.meta?.manualLock||n?.manualLock;
export function cii14FittingRows(s){
 const src=s.sourceModel;if(!src?.cii14GeometryReview)return [];
 const idx=connectionIndex(s.segments),applied=new Map((src.cii14GeometryReview.fittingReviews??[]).map(x=>[x.recordId,x]));
 return src.records.filter(family).map(r=>{
  const a=r.raw?.rawAttributes??{},orientation=src.appliedOrientation,corner=port(r,'CP',orientation),p=port(r,'EP1',orientation),q=port(r,'EP2',orientation),branch=port(r,'BP',orientation);
  const nodeId=r.entityIds.find(id=>s.nodes[id]?.meta?.ciiPointFittings?.some(x=>x.id===r.id))??null,legs=nodeId?(idx.byNode.get(nodeId)??[]):[];
  const receipt=applied.get(r.id),arc=receipt&&idx.byId.get(receipt.memberIds.at(-1));
  const reviewed=!!receipt&&arc?.properties?.sourceRecordId===r.id&&close(s.nodes[arc.startNode]?.pos,receipt.tangentPorts[0])&&close(s.nodes[arc.endNode]?.pos,receipt.tangentPorts[1])&&Math.abs((arc.properties.sourceElbowArc?.radius??NaN)-receipt.radiusMm)<=1e-6&&receipt.members.every(m=>{const x=idx.byId.get(m.id);if(m.consumed)return !x;return x&&s.nodes[x.startNode]&&s.nodes[x.endNode]&&Math.abs(mag(sub(s.nodes[x.startNode].pos,s.nodes[x.endNode].pos))-m.newLengthMm)<=1e-6;});
  return {recordId:r.id,type:r.type,nodeId,entityIds:r.entityIds,liveMembers:receipt?.memberIds??(nodeId?legs.map(m=>m.id):r.entityIds.filter(id=>idx.byId.has(id))),corner,ports:[p,q,branch],angle:Number.isFinite(a.ANGLE)?a.ANGLE:null,radiusMm:Number.isFinite(a['BEND-RADIUS-MM'])?a['BEND-RADIUS-MM']:null,tangentLengths:corner&&p&&q?[mag(sub(p,corner)),mag(sub(q,corner))]:null,protected:!!(nodeId&&protectedCorner(s.nodes[nodeId])),reviewed,receipt};
 });
}
const refuse=reason=>({ok:false,reason});
export function previewCii14Fitting(s,id){
 const src=s.sourceModel;
 if(s.interactionMode!=='edit'||!src?.cii14GeometryReview||typeof src.rawText!=='string')return refuse('Open original CII14 geometry review in Edit mode.');
 const row=cii14FittingRows(s).find(r=>r.recordId===id);
 if(!row||row.receipt||row.type!=='ELBOW'&&row.type!=='BEND')return refuse('Only an unreviewed point elbow with explicit source tangent evidence is supported; other components require source review.');
 if(row.protected)return refuse('Corner carries a protected support or boundary. Review support custody; no cutback permitted.');
 if(row.angle!==90||!(row.radiusMm>0)||!row.corner||!row.ports[0]||!row.ports[1]||!row.nodeId)return refuse('Exact 90° radius, corner and both tangent ports are required.');
 let original;try{original=prepareSourceImport('uxml',src.rawText,{verticalAxis:src.appliedOrientation?.projectUpAxis??'Z',orientation:src.appliedOrientation??null});}catch{return refuse('Retained source cannot be verified.');}
 const r=src.records.find(x=>x.id===id),raw=original.sourceModel.records.find(x=>x.id===id);
 if(!original.sourceModel.cii14GeometryReview||!raw||!exact(raw,r)||!exact(original.nodes[row.nodeId],s.nodes[row.nodeId])||!close(row.corner,s.nodes[row.nodeId]?.pos))return refuse('Source record or working corner differs from original evidence.');
 const [od,wall]=section(r),arc=deriveSourceElbow90(...row.ports.slice(0,2),row.corner,'90degree',od);
 if(!arc||!(wall>0&&od>2*wall)||Math.abs(arc.radius-row.radiusMm)>1e-6)return refuse('Declared radius/section conflicts with the actual source tangents.');
 const idx=connectionIndex(s.segments),legs=idx.byNode.get(row.nodeId)??[],records=new Map(src.records.map(x=>[x.id,x])),rawMembers=new Map(original.segments.map(x=>[x.id,x]));
 if(legs.length!==2||legs.some(m=>m.properties?.type!=='PIPE'||m.manualLock||m.properties?.manualLock||!exact(rawMembers.get(m.id),m)))return refuse('Two unchanged original straight source pipes are required.');
 const attrs=r.raw.rawAttributes,station=String(attrs['CII-TO-NODE']??''),sources=legs.map(m=>records.get(owner(m)));
 if(!station||sources.some(x=>!x||!exact(x,original.sourceModel.records.find(t=>t.id===x.id))))return refuse('Original adjacent source pipe ownership cannot be established.');
 const before=sources.filter(x=>String(x.raw.rawAttributes?.['CII-ELEMENT'])===String(attrs['CII-ELEMENT'])&&String(x.raw.rawAttributes?.['CII-TO-NODE'])===station);
 const after=sources.filter(x=>String(x.raw.rawAttributes?.['CII-FROM-NODE'])===station&&String(x.raw.rawAttributes?.['CII-ELEMENT'])!==String(attrs['CII-ELEMENT']));
 if(before.length!==1||after.length!==1)return refuse('Adjacent CII element and station identities are ambiguous.');
 const directions=row.ports.slice(0,2).map(p=>sub(p,row.corner)),matches=legs.map(m=>{const far=s.nodes[m.startNode===row.nodeId?m.endNode:m.startNode]?.pos;if(!far)return -1;const v=sub(far,row.corner),l=mag(v);return directions.findIndex(d=>l>mag(d)+1e-6&&dot(v,d)/(l*mag(d))>1-1e-10);});
 if(new Set(matches).size!==2||matches.includes(-1)||row.ports.slice(0,2).some(p=>Object.values(s.nodes).some(n=>close(n.pos,p))))return refuse('Tangent does not lie strictly within both unmodified pipes, or an existing station occupies the tangent.');
 if(legs.some(m=>m.properties.od_mm!==od||m.properties.wall_mm!==wall))return refuse('Pipe and bend section are not identical; review source dimensions.');
 const ids=[row.nodeId+':review-EP1',row.nodeId+':review-EP2'],edge=id+':review-arc';
 if(ids.some(x=>s.nodes[x])||idx.byId.has(edge))return refuse('Proposed fitting IDs are occupied.');
 const nextNodes={...s.nodes};delete nextNodes[row.nodeId];ids.forEach((nid,i)=>nextNodes[nid]={pos:row.ports[i],type:'free',meta:{ciiFittingReviewOwner:id,sourceAnchorId:r.ports.find(x=>x.role==='EP'+(i+1)).id}});
 const nextSegments=s.segments.map(m=>{const j=legs.indexOf(m);if(j<0)return m;const nid=ids[matches[j]];return {...m,startNode:m.startNode===row.nodeId?nid:m.startNode,endNode:m.endNode===row.nodeId?nid:m.endNode,properties:{...m.properties,ciiFittingReviewOwner:id}};});
 const material=attrs.MATERIAL??legs[0].properties.material;
 nextSegments.push({id:edge,startNode:ids[0],endNode:ids[1],properties:{type:'ELBOW',sourceComponentUid:id,sourceRecordId:id,sourceElbowArc:{...arc,sweep:Math.PI/2},od_mm:od,wall_mm:wall,material,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED',sourceProjectionBasis:'EXPLICIT_CII14_USER_REVIEW'}});
 const old=validateSketchTopology(s.nodes,s.segments),next=validateSketchTopology(nextNodes,nextSegments);
 if(!next.ok||old.summary.groupCount!==next.summary.groupCount||!exact(liveSupportCustody(s.nodes,s.segments,src),liveSupportCustody(nextNodes,nextSegments,src)))return refuse('Candidate changes group topology or support custody.');
 const members=legs.map((m,i)=>{const other=s.nodes[m.startNode===row.nodeId?m.endNode:m.startNode].pos;return {id:m.id,oldLengthMm:mag(sub(other,row.corner)),newLengthMm:mag(sub(other,row.ports[matches[i]]))};});
 const receipt={recordId:id,originalCornerNode:row.nodeId,corner:row.corner,tangentPorts:row.ports.slice(0,2),radiusMm:row.radiusMm,arcLengthMm:row.radiusMm*Math.PI/2,memberIds:[...legs.map(m=>m.id),edge],members,analysisRelease:'BLOCKED'};
 return {ok:true,baseNodes:s.nodes,baseSegments:s.segments,baseSource:src,revision:s.modelRevision,epoch:s.interactionEpoch,nodes:nextNodes,segments:nextSegments,receipt};
}
export function commitCii14Fitting(s,p){
 if(!p?.ok||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.baseSource!==s.sourceModel||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch)return null;
 const next=previewCii14Fitting(s,p.receipt.recordId);if(!next.ok||!exact(next.receipt,p.receipt))return null;
 const src=s.sourceModel;return {nodes:next.nodes,segments:next.segments,sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,fittingReviews:[...(src.cii14GeometryReview.fittingReviews??[]),next.receipt]}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},snapNodeId:null,repairPreview:null,transformPreview:null};
}
