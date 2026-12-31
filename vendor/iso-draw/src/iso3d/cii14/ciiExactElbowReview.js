import {exactCiiCircularTangent} from './ciiExactCircularTangent.js';
import {stableJson} from './ciiReviewCustody.js';
import {pushIsoHistory} from '../isoRouteModel.js';
const sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=v=>v.map(x=>x/norm(v));
const point=p=>Array.isArray(p)?p:[p?.x,p?.y,p?.z],xyz=n=>[n.x,n.y,n.z],distance=(a,b)=>norm(sub(a,b)),fail=error=>({ok:false,error});
const DISPLAY_ROUNDING_MM=.002;
export function planCii14ExactElbows(doc,native,selectedIds=null){
 const graph=doc.sourceMap?.graph;
 if(!doc.cii14SourceReview||native?.status!=='VERIFIED_ORIGINAL_BYTES'||native.bends?.status!=='NATIVE_FIELDS_REVIEWED'||!graph)return fail('Verified original native CII14 bend radius and port evidence required.');
 const originalBaseline=doc.sourceTopologyBaseline??doc.sourceMap;
 if(stableJson(originalBaseline.nodes)!==stableJson(doc.nodes)||stableJson(originalBaseline.segments)!==stableJson(doc.segments))return fail('Working edits differ from reviewed source baseline; explicitly resolve or undo before source property/port review.');
 const selected=selectedIds&&new Set(selectedIds),already=new Set((doc.cii14SourceReview.exactElbowReviews??[]).map(x=>x.recordId)),nodes=new Map(doc.nodes.map(n=>[n.id,n])),anchors=new Map(graph.anchors.map(a=>[a.id,a])),updates=new Map(),changes=new Map(),results=[];
 for(const c of graph.components.filter(c=>c.rawAttributes?.['CII-ELEMENT-TYPE']==='BEND')){
  if(already.has(c.id)||selected&&!selected.has(c.id))continue;
  const a=c.rawAttributes,element=Number(a['CII-ELEMENT']),raw=native.bends.rows.find(x=>x.element===element),ports=Object.fromEntries(c.anchorIds.map(id=>[anchors.get(id)?.role,point(anchors.get(id)?.point)])),fits=doc.segments.filter(s=>s.type==='ELBOW'&&s.meta?.sourceComponentId===c.id);
  const result={id:c.id,element};const reject=error=>results.push({...result,error});
  if(!raw||fits.length!==1||![ports.EP1,ports.EP2,ports.CP].every(p=>p?.length===3&&p.every(Number.isFinite))){reject('Original circular elbow is not uniquely reconstructed.');continue;}
  const s=fits[0],v=sub(ports.EP1,ports.CP),w=sub(ports.EP2,ports.CP),oldRadius=norm(v),rb=norm(w),u=unit(v),z=unit(w);
  const legacy=oldRadius>s.diameter/2&&Math.abs(oldRadius-raw.radiusMm)<=1e-6&&Math.abs(oldRadius-rb)<=1e-6*Math.max(1,oldRadius)&&Math.abs(dot(u,z))<=1e-6&&a.ANGLE===90;
  const arc=legacy?{arrival:ports.EP1,departure:ports.EP2,center:ports.CP.map((x,i)=>x+oldRadius*(u[i]+z[i])),radius:oldRadius,sweep:Math.PI/2,takeoutMm:oldRadius}:exactCiiCircularTangent(ports.EP1,ports.EP2,ports.CP,Number(a.ANGLE),raw.radiusMm,s.diameter);
  if(!arc){reject('Original native radius or exact general tangent geometry conflicts.');continue;}
  const radius=arc.radius,desiredPorts=[arc.arrival,arc.departure];
  const b=nodes.get(s.startNodeId),e=nodes.get(s.endNodeId);if(!b||!e){reject('Physical arc endpoints missing.');continue;}
  const direct=distance(xyz(b),desiredPorts[0])<=DISPLAY_ROUNDING_MM&&distance(xyz(e),desiredPorts[1])<=DISPLAY_ROUNDING_MM,reverse=distance(xyz(b),desiredPorts[1])<=DISPLAY_ROUNDING_MM&&distance(xyz(e),desiredPorts[0])<=DISPLAY_ROUNDING_MM;
  if(direct===reverse){reject('Current points differ beyond source display-rounding envelope; exact native geometry review required.');continue;}
  const desired=direct?desiredPorts:[desiredPorts[1],desiredPorts[0]],pairs=[[b,desired[0]],[e,desired[1]]];
  let conflict=false;
  for(const [n,p] of pairs){
   const protectedNode=n.restraint&&n.restraint!=='FREE'||n.meta?.contacts?.length||n.meta?.springs||n.meta?.loads||n.meta?.equipmentLoads?.length;
   if(protectedNode&&distance(xyz(n),p)>1e-9&&!n.meta?.ciiReviewedFarTangent||updates.has(n.id)&&distance(updates.get(n.id),p)>1e-9||doc.nodes.some(o=>o.id!==n.id&&distance(xyz(o),p)<=1e-8)){conflict=true;break;}
  }
  if(conflict){reject('Exact tangent correction would move an unrelated protected station or merge distinct nodes.');continue;}
  const center=arc.center,normal=unit(cross(sub(desired[0],center),sub(desired[1],center)));
  for(const [n,p] of pairs)updates.set(n.id,p);
  changes.set(s.id,{...s,meta:{...s.meta,bendRadiusMm:radius,c2eMm:arc.takeoutMm,arc:{centerMm:center,normal,sweepRad:arc.sweep},ciiExactTangentReview:true}});
  const receipt={recordId:c.id,element,memberId:s.id,sourceSha256:native.sourceSha256,sourceRadiusMm:raw.radiusMm,oldRadiusMm:s.meta?.bendRadiusMm,exactRadiusMm:radius,...(!legacy?{sourceAngleDegrees:Number(a.ANGLE),exactSweepRad:arc.sweep,sourcePortCorrectionMm:arc.portCorrectionMm}:{}),points:pairs.map(([n,p])=>({nodeId:n.id,before:xyz(n),after:p,correctionMm:distance(xyz(n),p)})),authority:'EXPLICIT_SOURCE_TANGENT_ROUNDING_REVIEW'};
  results.push({...result,receipt,detail:'E'+element+' · exact source R '+raw.radiusMm+' mm · max coordinate correction '+Math.max(...receipt.points.map(x=>x.correctionMm)).toFixed(6)+' mm'});
 }
 if(!changes.size)return {...fail('No selected original elbow has unambiguous exact ports.'),results};
 if(results.some(x=>x.error))return {...fail('Selected elbows contain unresolved native geometry; preview eligible rows separately.'),results};
 const nextNodes=doc.nodes.map(n=>updates.has(n.id)?{...n,x:updates.get(n.id)[0],y:updates.get(n.id)[1],z:updates.get(n.id)[2]}:n),nextSegments=doc.segments.map(m=>changes.get(m.id)??m);
 const byId=new Map(nextNodes.map(n=>[n.id,n]));
 if(nextSegments.some(m=>distance(xyz(byId.get(m.startNodeId)),xyz(byId.get(m.endNodeId)))<=1e-6))return {...fail('Exact tangent review creates a zero physical span.'),results};
 const baseline=doc.sourceTopologyBaseline??doc.sourceMap;
 return {ok:true,results,doc:{...doc,nodes:nextNodes,segments:nextSegments,history:pushIsoHistory(doc).history,sourceTopologyBaseline:{...baseline,nodes:nextNodes,segments:nextSegments},cii14SourceReview:{...doc.cii14SourceReview,exactElbowReviews:[...(doc.cii14SourceReview.exactElbowReviews??[]),...results.map(x=>x.receipt)]}}};
}
