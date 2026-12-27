// ISO05E1: exact source SHOE anchor at a declared 90-degree elbow intersection.
// Keep the original support station ID/row; explicit massless arm, no numerical
// mechanics authorization. No nearest neighbor or guessed bend radius.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {deriveSourceElbow90} from '../adapters/sourcePhysicalEvidence.js';
import {connectionIndex} from './connectionIndex.js';
import {appendHistory} from './historyRetention.js';
import {validateSketchTopology} from '../topology/validateSketchTopology.js';
import {mapPoint} from '../../core/geometry/projectFrame.js';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i])),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),sub=(a,b)=>a.map((x,i)=>x-b[i]),norm=a=>Math.hypot(...a),unit=a=>a.map(x=>x/norm(a)),xyz=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite),close=(a,b)=>xyz(a)&&xyz(b)&&dist(a,b)<1e-5;
const owner=e=>e.properties?.sourceComponentUid,type=e=>e.properties?.type;
const fields=['x','y','z','rx','ry','rz'];
const mark=(p)=>({...p,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'});
const locks=e=>e.manualLock||e.properties?.manualLock||e.properties?.locked||e.properties?.componentMechanicsReview||e.properties?.massKg!=null||e.properties?.componentWeight_kg!=null||e.properties?.massOwnerId||e.properties?.sourceInterval||e.properties?.rigidEndOffsetsMm||e.properties?.massCenter||e.properties?.massCenterOffsetMm||e.properties?.inertiaKgMm2;
function build(s,id,attachment){
 const m=s.sourceModel;if(s.interactionMode!=='edit'||m?.format!=='uxml'||typeof m.rawText!=='string'||m.rawText.length>2e6||!['inlet','midpoint','outlet'].includes(attachment))return null;
 let raw;try{raw=prepareSourceImport('uxml',m.rawText,{verticalAxis:m.appliedOrientation?.projectUpAxis??m.legacyRestraintAxis??'Z',orientation:m.appliedOrientation??null});}catch{return null;}
 const record=m.records.find(x=>x.id===id),original=raw.sourceModel.records.find(x=>x.id===id),support=m.sourceSupports?.filter(x=>x.componentId===id&&x.supportKind==='SHOE'),rawSupport=raw.sourceModel.sourceSupports?.filter(x=>x.componentId===id&&x.supportKind==='SHOE');
 if(!record||!original||!eq(record.raw,original.raw)||!eq(record.ports,original.ports)||!eq(support,rawSupport)||support.length!==1||Object.keys(support[0].restraint??{}).length||record.entityIds.length!==1)return null;
 const attrs=original.raw.rawAttributes??{},kinds=[...new Set([attrs.TYPE,attrs.KIND,attrs.supportType].filter(Boolean).map(v=>String(v).trim().toUpperCase()))];
 if(kinds.length!==1||kinds[0]!=='ANCHOR'||record.restraintEvidence?.rows?.length||record.restraintEvidence?.invalid)return null;
 const cid=record.entityIds[0],n=s.nodes[cid],rn=raw.nodes[cid];
 if(!n||!rn||!eq(n.pos,rn.pos)||!eq(n.meta?.uxmlSupportRecords,rn.meta?.uxmlSupportRecords)||n.meta?.uxmlSupportRecords?.length!==1||n.meta.uxmlSupportRecords[0].componentId!==id||n.type!=='free'||n.supportType&&n.supportType!=='free'||n.support||Object.values(n.restraint??{}).some(Boolean)||n.manualLock||n.locked||n.meta?.manualLock||n.meta?.authoredSupport)return null;
 const ports=original.ports.filter(x=>x.id===support[0].supportAnchorId);if(ports.length!==1)return null;const toPoint=x=>{const v=[x.point?.x,x.point?.y,x.point?.z];return xyz(v)?m.appliedOrientation?mapPoint(v,m.appliedOrientation):v:null;};if(!close(toPoint(ports[0]),n.pos))return null;
 const w=n.meta?.uxmlElbows?.[0];if(n.meta?.uxmlElbows?.length!==1||!eq(n.meta.uxmlElbows,rn.meta?.uxmlElbows)||!w||!close(w.corner,n.pos))return null;
 const elbow=m.records.find(x=>x.id===w.sourceId),origElbow=raw.sourceModel.records.find(x=>x.id===w.sourceId);
 if(!elbow||!origElbow||elbow.type!=='ELBOW'||elbow.entityIds.length||!eq(elbow.raw,origElbow.raw)||!eq(elbow.ports,origElbow.ports))return null;
 const a=origElbow.raw.rawAttributes??{},port=role=>{const hit=origElbow.ports.filter(x=>x.role===role);return hit.length===1?toPoint(hit[0]):null;},p=port('EP1'),q=port('EP2'),corner=port('CP');
 if(!close(corner,n.pos)||!close(p,w.tangents[0])||!close(q,w.tangents[1])||Number(a.ANGLE)!==90)return null;
 const arc=deriveSourceElbow90(p,q,corner,'90degree',w.pipe?.od_mm);if(!arc||Math.abs(arc.radius-Number(a['BEND-RADIUS-MM']))>1e-6||w.process?.dryMass_kg!=null)return null;
 const incident=connectionIndex(s.segments).byNode.get(cid)??[],declared=[a.PREV_SEGMENT_ID,a.NEXT_SEGMENT_ID].map(x=>'route:'+a.ROUTE_ID+':seg:'+x);
 if(incident.length!==2||incident.some(e=>type(e)!=='PIPE'||locks(e))||!declared.every(x=>incident.some(e=>owner(e)===x)))return null;
 const dirs=[p,q].map(t=>sub(t,corner)),far=e=>s.nodes[e.startNode===cid?e.endNode:e.startNode]?.pos;
 const assignment=incident.map(e=>{const f=far(e);if(!xyz(f))return -1;const d=sub(f,corner),L=norm(d);return dirs.findIndex(v=>L>arc.radius+1e-6&&dot(d,v)/(L*norm(v))>1-1e-10);});
 if(new Set(assignment).size!==2||assignment.includes(-1))return null;
 const nodes={...s.nodes},edges=new Map(s.segments.map(e=>[e.id,e])),records=m.records.slice(),mid=arc.center.map((x,i)=>x+arc.radius*unit(arc.start.map((v,j)=>v+arc.end[j]))[i]);
 const pair=[cid+'-SHOE-A',cid+'-SHOE-B'],midId=cid+'-SHOE-M',armId=id+'-SHOE-OFFSET',arcIds=attachment==='midpoint'?[elbow.id+'-SHOE-ARC-A',elbow.id+'-SHOE-ARC-B']:[elbow.id+'-SHOE-ARC'];
 for(const [k,v] of [[pair[0],p],[pair[1],q],...(attachment==='midpoint'?[[midId,mid]]:[])]){
  if(nodes[k]||Object.values(nodes).some(x=>close(x.pos,v)))return null;nodes[k]={pos:[...v],type:'free',meta:{sourcePhysicalProjection:elbow.id}};
 }
 if([armId,...arcIds].some(k=>edges.has(k)))return null;
 for(let j=0;j<incident.length;j++){const e=incident[j],newId=pair[assignment[j]];edges.set(e.id,{...e,startNode:e.startNode===cid?newId:e.startNode,endNode:e.endNode===cid?newId:e.endNode});}
 const base=mark({type:'ELBOW',sourceComponentUid:elbow.id,sourceRecordId:elbow.id,pipelineRef:elbow.raw.pipelineRef,pipe:w.pipe,od_mm:w.pipe.od_mm,wall_mm:w.pipe.wall_mm,material:w.pipe.material,bore:elbow.raw.bore,sourceProcess:w.process});
 const middleUnit=unit(sub(mid,arc.center));
 if(attachment==='midpoint'){
  edges.set(arcIds[0],{id:arcIds[0],startNode:pair[0],endNode:midId,properties:{...base,sourceElbowArc:{...arc,departure:mid,end:middleUnit,sweep:Math.PI/4}}});
  edges.set(arcIds[1],{id:arcIds[1],startNode:midId,endNode:pair[1],properties:{...base,sourceElbowArc:{...arc,arrival:mid,start:middleUnit,sweep:Math.PI/4}}});
 }else edges.set(arcIds[0],{id:arcIds[0],startNode:pair[0],endNode:pair[1],properties:{...base,sourceElbowArc:{...arc,sweep:Math.PI/2}}});
 const targetId=attachment==='midpoint'?midId:pair[attachment==='inlet'?0:1],target=nodes[targetId].pos;
 const receipt={basis:'SOURCE_SHOE_EXACT_CORNER_GEOMETRY_ONLY',supportRecordId:id,anchorNodeId:cid,anchorPosition:n.pos,elbowRecordId:elbow.id,attachment,targetId,targetPosition:target,armId,armLengthMm:dist(corner,target),arcIds,radiusMm:arc.radius,originalPipeIds:incident.map(e=>e.id)};
 const meta={...n.meta};delete meta.uxmlElbows;nodes[cid]={...n,type:'anchor',supportType:'anchor',restraint:Object.fromEntries(fields.map(k=>[k,true])),meta:{...meta,reviewedShoeCorner:receipt}};
 edges.set(armId,{id:armId,startNode:cid,endNode:targetId,properties:mark({type:'RIGID',calc3dRigid:true,component:{weightIncludesBody:true,componentWeight_kg:0},componentWeight_kg:0,weight_kg:0,fluidDensity_kg_m3:0,insulationThickness_mm:0,insulationDensity_kg_m3:0,od_mm:w.pipe.od_mm,wall_mm:w.pipe.wall_mm,material:w.pipe.material,massBasis:'KINEMATIC_OFFSET_ONLY',reviewedShoeCorner:receipt})});
 records[records.indexOf(elbow)]={...elbow,entityIds:arcIds};
 const spans=[...edges.values()],topo=validateSketchTopology(nodes,spans),before=validateSketchTopology(s.nodes,s.segments);
 if(!topo.ok||topo.summary.groupCount!==before.summary.groupCount)return null;
 return {nodes,segments:spans,sourceModel:{...m,records,shoeCornerReviews:[...(m.shoeCornerReviews??[]),receipt]},receipt};
}
export function previewSourceShoeCorner(s,id,attachment){const r=build(s,id,attachment);return r?{id,attachment,receipt:r.receipt,baseNodes:s.nodes,baseSegments:s.segments,baseSource:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch}:null;}
export function commitSourceShoeCorner(s,p){
 if(!p||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.baseSource!==s.sourceModel||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch)return null;
 const r=build(s,p.id,p.attachment);if(!r||!eq(p.receipt,r.receipt))return null;
 return {nodes:r.nodes,segments:r.segments,sourceModel:r.sourceModel,history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel},s.historyLimit),future:[]},selectedNodeId:r.receipt.anchorNodeId,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},transformPreview:null,repairPreview:null};
}
