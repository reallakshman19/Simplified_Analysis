import {stableJson} from './ciiReviewCustody.js';
import {pushIsoHistory} from '../isoRouteModel.js';
const fail=error=>({ok:false,error});
const tol=(w)=>w===0?0:.5000001*10**(Math.floor(Math.log10(w))-5);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
/** Only declared fallback rigid-axis owners, never an unrelated working pipe. */
export function nativeRigidFallbackIds(doc){
 const graph=doc.sourceMap?.graph,components=new Map((graph?.components??[]).map(c=>[c.id,c])),spans=new Map((graph?.segments??[]).map(s=>[s.id,s]));
 return [...new Set(doc.segments.filter(s=>s.type==='PIPE'&&s.meta?.sourceRigidReview&&spans.get(s.meta.sourceSegmentId)?.type==='RIGID_AXIS'&&spans.get(s.meta.sourceSegmentId)?.componentId===s.meta.sourceComponentId).map(s=>components.get(s.meta.sourceComponentId)?.rawAttributes).filter(a=>a?.SOURCE==='cii-to-uxml'&&a['CII-ELEMENT-TYPE']==='RIGID'&&Number.isInteger(Number(a['CII-ELEMENT']))&&Number(a['CII-ELEMENT'])>0).map(a=>String(a['CII-ELEMENT'])))];
}
// The native records are verified before the preview. No converter type
// fallback or catalogue mass is used to define these explicit rigid bodies.
export function planCii14RigidReview(doc,native,selectedIds=null){
 if(!doc.cii14SourceReview||native?.status!=='VERIFIED_ORIGINAL_BYTES'||native.rigids?.status!=='NATIVE_FIELDS_REVIEWED')return fail('Verify original CII14 bytes and rigid record pointers first.');
 const graph=doc.sourceMap?.graph;
 if(!graph)return fail('Original source graph required.');
 const originalBaseline=doc.sourceTopologyBaseline??doc.sourceMap;
 if(stableJson(originalBaseline.nodes)!==stableJson(doc.nodes)||stableJson(originalBaseline.segments)!==stableJson(doc.segments))return fail('Working edits differ from reviewed source baseline; explicitly resolve or undo before source property/port review.');
 const components=new Map(),nodeMap=new Map(doc.nodes.map(n=>[n.id,n])),selected=selectedIds&&new Set(selectedIds),results=[],changes=new Map(),reviewed=new Set((doc.cii14SourceReview.rigidReviews??[]).map(x=>x.element));
 for(const c of graph.components){const a=c.rawAttributes;if(a?.SOURCE!=='cii-to-uxml'||a['CII-ELEMENT-TYPE']!=='RIGID')continue;const e=Number(a['CII-ELEMENT']),rows=components.get(e)??[];rows.push(c);components.set(e,rows);}
 for(const r of native.rigids.rows){
  if(reviewed.has(r.element)||selected&&!selected.has(String(r.element)))continue;
  const candidates=components.get(r.element)??[],c=candidates[0],raw=c?.rawAttributes??{};
  const result={id:String(r.element),element:r.element};let error=null;
  const owners=doc.segments.filter(s=>s.meta?.sourceComponentId===c?.id),source=graph.segments.filter(s=>s.componentId===c?.id);
  const weight=raw['CII-RIGID-WEIGHT-N'];
  if(candidates.length!==1||owners.length!==1||source.length!==1||!['RIGID_AXIS','FLANGE_AXIS','VALVE_AXIS'].includes(source[0]?.type)||source[0].id!==owners[0]?.meta?.sourceSegmentId)error='Rigid owner or physical source segment is not unique.';
  else if(Number(raw['CII-RIGID-TYPE'])!==r.typeCode||!Number.isFinite(weight)||Math.abs(weight-r.weightN)>tol(r.weightN)||Number(raw['CII-FROM-NODE'])!==r.from||Number(raw['CII-TO-NODE'])!==r.to)error='Original native weight/type/station disagrees with rounded converter evidence.';
  const s=owners[0],a=nodeMap.get(s?.startNodeId),b=nodeMap.get(s?.endNodeId);
  if(!error&&(!a||!b||Number(a.meta?.ciiStationId)!==r.from||Number(b.meta?.ciiStationId)!==r.to||Math.abs(distance(a,b)-r.lengthMm)>.02))error='Original rigid span or length is not corroborated.';
  if(!error&&!['PIPE','RIGID','FLANGE','VALVE'].includes(s.type))error='Current component type requires separate review.';
  if(error){results.push({...result,error});continue;}
  const target=['FLANGE','VALVE'].includes(s.type)?s.type:'RIGID',meta={...s.meta,rigid:true,massKg:r.dryBodyMassKg,massScope:'OWNER',massBasis:'CII_RIGID_WEIGHT_N',massSource:'source',massSourceRow:c.id,ciiNativeDryWeightN:r.weightN,ciiNativeRigidType:r.typeCode,ciiDryWeightReviewOnly:true};
  delete meta.sourceRigidReview;delete meta.massKgPerM;
  if(target==='RIGID'&&raw['CII-RIGID-TYPE-NAME'])meta.customRigidName=raw['CII-RIGID-TYPE-NAME'];
  const receipt={element:r.element,record:r.record,sourceSha256:native.sourceSha256,sourceRecordId:c.id,memberId:s.id,from:r.from,to:r.to,typeCode:r.typeCode,rawWeightN:r.weightN,dryMassKg:r.dryBodyMassKg,oldType:s.type,newType:target,authority:'EXPLICIT_NATIVE_DRY_BODY_WEIGHT_ONLY'};
  results.push({...result,receipt,detail:s.id+' · '+s.type+' → '+target+' · '+r.weightN+' N exact native dry body weight'});
  changes.set(s.id,{...s,type:target,meta});
 }
 if(!changes.size)return {...fail('No selected unreviewed rigid owner can be accepted.'),results};
 if(results.some(x=>x.error))return {...fail('Selected rigid group contains a geometry or source discrepancy. Review rows before applying.'),results};
 const replace=segments=>segments.map(s=>changes.get(s.id)??s);
 const baseline=doc.sourceTopologyBaseline??doc.sourceMap;
 return {ok:true,results,doc:{...doc,segments:replace(doc.segments),history:pushIsoHistory(doc).history,sourceTopologyBaseline:{...baseline,segments:replace(baseline.segments)},cii14SourceReview:{...doc.cii14SourceReview,rigidReviews:[...(doc.cii14SourceReview.rigidReviews??[]),...results.map(r=>r.receipt)]}}};
}
