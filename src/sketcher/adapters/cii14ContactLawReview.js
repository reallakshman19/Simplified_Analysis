import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {appendHistory} from '../commands/historyRetention.js';
const fail=reason=>({ok:false,reason}),unit=v=>{const l=Math.hypot(...v);return l>0?v.map(x=>x/l):null;},map=v=>[v[0],-v[2]||0,v[1]],canonical=v=>v.find(x=>Math.abs(x)>1e-12)<0?v.map(x=>-x||0):v.map(x=>x||0);
export function nativeContactLawEvidence(native,owners){
 if(native.status!=='VERIFIED_ORIGINAL_BYTES'||native.upAxis!=='Y'||!native.stiffnessUnits?.toNPerMm)return fail('Verified original Y-up law and stiffness units required.');
 const rows=[],unresolved=[];
 for(const r of native.rows){
  if(![8,9,14].includes(r.type)){unresolved.push({line:r.line,station:r.node,type:r.type,cnode:r.cnode,reason:r.bilinear?'BILINEAR_HISTORY_REVIEW_REQUIRED':r.cnode?'CONNECTED_RELATIVE_RESTRAINT_REQUIRED':'OTHER_NATIVE_RESTRAINT_REVIEW_REQUIRED'});continue;}
  const o=owners.filter(x=>x.station===r.node),owner=o[0],law=owner?.laws.filter(x=>x.ciiRestraintCode===r.type),e=native.geometry.elements.find(x=>x.element===owner?.element),expected={8:['GUIDE','PIPE','LATERAL'],9:['LINESTOP','PIPE','AXIAL'],14:['REST','GLOBAL','Z']}[r.type];
  if(o.length!==1||law.length!==1||!e||![e.from,e.to].includes(r.node)||r.cnode||r.field3<=0||r.field4<0||r.field5<0||r.field5>1)return fail('Original native support owner or fields not unique at station '+r.node+' code '+r.type);
  const l=law[0],rigidSentinels=[1751200000000,1751270000000],sentinelMismatch=rigidSentinels.includes(r.field3)&&rigidSentinels.includes(l.ciiRigidStiffnessNPerCm);if([l.kind,l.frame,l.direction].join('/')!==expected.join('/')||(l.gap??0)!==r.field4||(l.frictionCoefficient??0)!==r.field5||l.ciiRigidStiffnessNPerCm!==r.field3&&!sentinelMismatch||!!l.unilateral!==(r.type===14))return fail('Native local role, clearance, friction or stiffness differs at station '+r.node+' code '+r.type);
  const tangent=unit(map(e.deltaMm)),n=r.type===14?unit(map(r.cosines)):r.type===9?tangent:unit([-tangent[1],tangent[0],0]);
  if(!n||r.type===14&&Math.hypot(n[0],n[1],n[2]-1)>1e-9)return fail('Original support direction unresolved at '+r.node);
  rows.push({line:r.line,station:r.node,type:r.type,sourceRecordId:owner.id,carrierElement:e.element,role:l.kind,basis:r.type===14?'NATIVE_SIGNED_GLOBAL_VERTICAL':r.type===8?'EXACT_SOURCE_CARRIER_HORIZONTAL_LATERAL':'EXACT_SOURCE_CARRIER_AXIAL',axis:r.type===14?n:canonical(n),nativeCosines:r.cosines,carrierDirection:tangent,oneWay:r.type===14,gapMm:r.field4,frictionCoefficient:r.field5,normalStiffnessNPerMm:r.field3*native.stiffnessUnits.toNPerMm,sourceRawStiffness:r.field3,converterRawStiffness:l.ciiRigidStiffnessNPerCm,stiffnessBasis:sentinelMismatch?'EXPLICIT_NATIVE_RIGID_SENTINEL_COMPARE':'EXACT_NATIVE_STIFFNESS',authority:'ORIGINAL_NATIVE_CONTACT_LAW_EVIDENCE_ONLY'});
 }
 return {ok:true,receipt:{schema:'cii14-native-contact-law-review/v1',sourceSha256:native.sourceSha256,rows,unresolved,totals:{rows:rows.length,positiveFriction:rows.filter(r=>r.frictionCoefficient>0).length,guides:rows.filter(r=>r.type===8).length,lineStops:rows.filter(r=>r.type===9).length,positiveRests:rows.filter(r=>r.type===14).length,unresolved:unresolved.length},analysisRelease:'BLOCKED'}};
}
export function contactOwnersFromSketch(source){
 const map=new Map(source.sourceSupports.map(r=>[r.componentId,r]));
 return source.records.filter(r=>r.type==='SUPPORT').map(r=>{const a=r.raw.rawAttributes,l=map.get(r.id)?.restraint;return {id:r.id,station:Number(a['CII-NODE']),element:Number(a['CII-ELEMENT']),laws:l?[l,...l.additionalRestraints??[]]:[]};});
}
export async function previewCii14ContactLawReview(s,confirmed){
 const src=s.sourceModel;if(!confirmed||s.interactionMode!=='edit'||!src?.cii14GeometryReview||src.cii14GeometryReview.contactLawReview)return fail('Confirm original contact-law evidence in Edit mode.');
 const native=await verifyCii14NativeReview(src.rawText),p=nativeContactLawEvidence(native,contactOwnersFromSketch(src));if(!p.ok)return p;
 return {...p,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitCii14ContactLawReview(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit'||p.receipt?.schema!=='cii14-native-contact-law-review/v1')return null;
 const src=s.sourceModel;return {sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,contactLawReview:p.receipt}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}
